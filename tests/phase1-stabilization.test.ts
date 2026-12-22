import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import * as schema from "../src/lib/db/schema";
import { requestOxaPayPayment } from "../src/billing/oxapay";
import {
  clearFxRateCache,
  computeLockedUsdtForInvoice,
  DEFAULT_MARKET_USD_TO_TOMAN,
  resolveAuthoritativeFxRate,
} from "../src/lib/billing/exchange-rate";
import {
  consumeFreeTrialProductAtomic,
  getFreeTrialStatus,
  refundFreeTrialOnInfraError,
} from "../src/lib/billing/free-trial";
import { buildLocalApkChildEnv, classifyBuildError } from "../src/lib/local-apk-builder";
import { CAPACITOR_BUILD_SCRIPT } from "../src/lib/templates/capacitor";
import { EXPO_BUILD_SCRIPT } from "../src/lib/templates/expo";

const h = vi.hoisted(() => ({ database: null as unknown }));
vi.mock("../src/lib/db", async () => {
  const actualSchema = await import("../src/lib/db/schema");
  return {
    db: () => h.database,
    schema: actualSchema,
    withTransaction: async <T>(fn: (tx: unknown) => Promise<T>) => {
      const database = h.database as { transaction: <R>(cb: (tx: unknown) => Promise<R>) => Promise<R> };
      return database.transaction((tx) => fn(tx));
    },
    executeRows: async <T>(executor: { execute: (q: unknown) => Promise<unknown> }, query: unknown): Promise<T[]> => {
      const result = await executor.execute(query);
      return (Array.isArray(result) ? result : (result as { rows?: unknown[] }).rows ?? []) as T[];
    },
  };
});

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let userId: string;
let workspaceId: string;

beforeAll(async () => {
  client = new PGlite();
  for (const file of readdirSync("drizzle")
    .filter((f) => /^\d.*\.sql$/.test(f))
    .sort()) {
    await client.exec(readFileSync(`drizzle/${file}`, "utf8"));
  }
  database = drizzle(client, { schema });
  h.database = database;
}, 60_000);

afterAll(async () => {
  await client.close();
});

beforeEach(async () => {
  clearFxRateCache();
  await client.exec(`
    TRUNCATE TABLE
      payment_invoices,
      workspaces,
      platform_settings,
      users
    RESTART IDENTITY CASCADE;
  `);
  const [user] = await database.insert(schema.users).values({ email: "trial@idea2app.ir" }).returning();
  userId = user!.id;
  const [ws] = await database
    .insert(schema.workspaces)
    .values({ ownerUserId: userId, name: "فضای رایگان", planCode: "free" })
    .returning();
  workspaceId = ws!.id;
});

describe("Phase 1 Stabilization: Free Trial (1 Product OR 7 Days) Atomic Lock", () => {
  it("consumes exactly 1 free product atomically, survives project deletion, blocks 2nd consumption & expired 7-day trials", async () => {
    const start = new Date("2026-12-01T00:00:00Z");
    const first = await consumeFreeTrialProductAtomic(userId, { now: start });
    expect(first.consumedProducts).toBe(1);
    expect(first.isExhausted).toBe(true);
    expect(first.eligible).toBe(false);
    expect(first.expiresAt).toBe(new Date("2026-12-08T00:00:00Z").toISOString());

    // Second attempt MUST fail with 402 even if no projects exist in DB
    await expect(consumeFreeTrialProductAtomic(userId, { now: start })).rejects.toMatchObject({ status: 402 });

    // Infra error refunds quota, while code_error does NOT
    const noRefund = await refundFreeTrialOnInfraError(userId, "src/App.tsx:12 - error TS2304: Cannot find name 'Foo'");
    expect(noRefund.refunded).toBe(false);
    expect(noRefund.status.consumedProducts).toBe(1);

    const infraRefund = await refundFreeTrialOnInfraError(
      userId,
      "Caused by: com.android.builder.errors.EvalIssueException: The SDK directory is not writable (/opt/android-sdk)",
    );
    expect(infraRefund.refunded).toBe(true);
    expect(infraRefund.status.consumedProducts).toBe(0);

    // After 7 days expire, even with 0 consumed products, user is blocked with 402
    const afterExpiry = new Date("2026-12-09T00:00:00Z");
    await expect(consumeFreeTrialProductAtomic(userId, { now: afterExpiry })).rejects.toMatchObject({ status: 402 });

    const finalStatus = await getFreeTrialStatus(userId);
    expect(finalStatus.consumedProducts).toBe(0);
  });
});

describe("Phase 1 Stabilization: Authoritative FX Rate & Invoice Locking", () => {
  it("defaults to realistic market rate (290,000 Toman) + safety margin and locks FX rate + USDT onto payment_invoices", async () => {
    delete process.env.USD_TO_TOMAN;
    delete process.env.FX_SAFETY_MARGIN_PERCENT;
    clearFxRateCache();

    const fx = await resolveAuthoritativeFxRate({ bypassCache: true });
    expect(fx.baseRateToman).toBe(DEFAULT_MARKET_USD_TO_TOMAN);
    expect(fx.marginPercent).toBe(3);
    expect(fx.effectiveRateToman).toBe(Math.round(290_000 * 1.03));

    const expectedUsdt = computeLockedUsdtForInvoice(1_800_000, fx);
    expect(expectedUsdt).toBeGreaterThan(6);
    expect(expectedUsdt).toBeLessThan(8); // ~6.39 USDT (NOT 27.69 USDT from legacy 65k rate!)

    const mockFetch = vi.fn(async () =>
      new Response(JSON.stringify({ result: 100, trackId: "FXLOCK1", payLink: "https://pay.oxapay.com/fx/1" })),
    ) as unknown as typeof fetch;

    const req = await requestOxaPayPayment({
      workspaceId,
      planOrPackCode: "topup_100",
      options: { merchantApiKey: "OXA_KEY_TEST", fetchImpl: mockFetch },
    });

    expect(req.lockedFxRateToman).toBe(290_000);
    expect(req.fxMarginPercent).toBe(3);
    expect(req.amountUsdt).toBe(expectedUsdt);

    const [row] = await database
      .select()
      .from(schema.paymentInvoices)
      .where(eq(schema.paymentInvoices.id, req.invoiceId));
    expect(row?.fxRateTomanPerUsd).toBe(290_000);
    expect(Number(row?.fxMarginPercent)).toBe(3);
    expect(Number(row?.amountUsdt)).toBeCloseTo(expectedUsdt, 2);
  });
});

describe("Phase 1 Stabilization: Local APK --include=dev & infra_error vs code_error", () => {
  it("injects npm_config_include=dev and npm_config_cache while preserving NODE_ENV=production", () => {
    expect(CAPACITOR_BUILD_SCRIPT).toContain("npm install --include=dev");
    expect(EXPO_BUILD_SCRIPT).toContain("npm install --include=dev");

    const envVars = buildLocalApkChildEnv({
      baseEnv: { NODE_ENV: "production", PATH: "/usr/bin" },
      sdkRoot: "/opt/android-sdk",
      javaHome: "/usr/lib/jvm/java-21-openjdk-amd64",
      gradleHome: "/opt/android-gradle-cache",
    });

    expect(envVars.NODE_ENV).toBe("production");
    expect(envVars.npm_config_include).toBe("dev");
    expect(envVars.npm_config_cache).toBeTruthy();
  });

  it("cleanly separates infra_error from code_error", () => {
    expect(classifyBuildError("sh: 1: vite: not found")).toBe("infra_error");
    expect(classifyBuildError("Could not create parent directory for lock file /opt/android-gradle-cache")).toBe(
      "infra_error",
    );
    expect(classifyBuildError("The SDK directory is not writable (/opt/android-sdk)")).toBe("infra_error");
    expect(classifyBuildError("CompletionTruncatedError: output reached ceiling")).toBe("infra_error");
    expect(classifyBuildError("src/App.tsx(14,5): error TS2322: Type 'string' is not assignable to type 'number'")).toBe(
      "code_error",
    );
  });
});
