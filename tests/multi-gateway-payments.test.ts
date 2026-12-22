import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import * as schema from "../src/lib/db/schema";
import {
  computeOxaPayHmac,
  handleOxaPayWebhook,
  requestOxaPayPayment,
  tomanToUsdt,
  verifyOxaPayHmacSignature,
} from "../src/billing/oxapay";
import { ensureWorkspaceWallet, getWorkspaceWallet } from "../src/billing/wallet";
import { WORKSPACE_BILLING_CATALOG } from "../src/billing/zarinpal";
import { requestZibalPayment, tomanToRial, verifyZibalPayment } from "../src/billing/zibal";
import { attachReferralToUser, ensureUserReferralCode, getAffiliateDashboardSummary } from "../src/growth/affiliate";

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
let affiliateUserId: string;
let buyerUserId: string;
let buyerWorkspaceId: string;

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
  await client.exec(`
    TRUNCATE TABLE
      affiliate_commissions,
      credit_ledger,
      payment_invoices,
      credit_wallets,
      workspace_members,
      workspaces,
      platform_settings,
      users
    RESTART IDENTITY CASCADE;
  `);

  const [affiliate] = await database.insert(schema.users).values({ email: "aff@idea2app.ir" }).returning();
  const [buyer] = await database.insert(schema.users).values({ email: "buyer@idea2app.ir" }).returning();
  affiliateUserId = affiliate!.id;
  buyerUserId = buyer!.id;

  const refCode = await ensureUserReferralCode(affiliateUserId);
  await attachReferralToUser(buyerUserId, refCode);

  const [ws] = await database
    .insert(schema.workspaces)
    .values({
      ownerUserId: buyerUserId,
      name: "فضای خریدار",
      planCode: "free",
      referredByCode: refCode,
      referredAt: new Date(),
    })
    .returning();
  buyerWorkspaceId = ws!.id;
  await ensureWorkspaceWallet(buyerWorkspaceId);
  vi.clearAllMocks();
});

describe("Zibal Gateway (Shaparak): Toman->Rial conversion, Idempotency & Affiliate Hook", () => {
  it("converts Toman to Rial accurately (1 Toman = 10 Rials)", () => {
    expect(tomanToRial(1_800_000)).toBe(18_000_000);
    expect(tomanToRial(3_990_000)).toBe(39_900_000);
  });

  it("sends exact Rial amount, credits wallet atomically once, records 20% affiliate commission, and prevents double-credit", async () => {
    const sentPayloads: Array<Record<string, unknown>> = [];
    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.body) {
        sentPayloads.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      }
      if (url.endsWith("/v1/request")) {
        return new Response(JSON.stringify({ result: 100, trackId: 44556677 }));
      }
      if (url.endsWith("/v1/verify")) {
        return new Response(
          JSON.stringify({
            result: 100,
            amount: tomanToRial(WORKSPACE_BILLING_CATALOG.topup_100.amountToman),
            refNumber: 99887766,
          }),
        );
      }
      return new Response(JSON.stringify({ ok: true }));
    }) as unknown as typeof fetch;

    const req = await requestZibalPayment({
      workspaceId: buyerWorkspaceId,
      planOrPackCode: "topup_100",
      options: { merchantId: "zibal", sandbox: true, fetchImpl: mockFetch },
    });

    expect(req.amountToman).toBe(1_800_000);
    expect(req.amountRial).toBe(18_000_000);
    expect(req.paymentUrl).toBe("https://gateway.zibal.ir/start/44556677");
    expect(sentPayloads[0]?.amount).toBe(18_000_000);
    expect(sentPayloads[0]?.merchant).toBe("zibal");

    // First verify -> credits +100 topup credits & 20% affiliate commission (360,000 Toman)
    const firstVerify = await verifyZibalPayment({
      trackId: req.trackId,
      success: "1",
      options: { merchantId: "zibal", sandbox: true, fetchImpl: mockFetch },
    });
    expect(firstVerify.ok).toBe(true);
    expect(firstVerify.alreadyProcessed).toBe(false);
    expect(firstVerify.wallet?.topupCredits).toBe(100);

    // Duplicate callback with same trackId -> strictly idempotent (NO double-credit!)
    const secondVerify = await verifyZibalPayment({
      trackId: req.trackId,
      success: "1",
      options: { merchantId: "zibal", sandbox: true, fetchImpl: mockFetch },
    });
    expect(secondVerify.ok).toBe(true);
    expect(secondVerify.alreadyProcessed).toBe(true);

    const wallet = await getWorkspaceWallet(buyerWorkspaceId);
    expect(wallet?.topupCredits).toBe(100);

    const ledger = await database
      .select()
      .from(schema.creditLedger)
      .where(eq(schema.creditLedger.workspaceId, buyerWorkspaceId));
    expect(ledger).toHaveLength(1);

    const aff = await getAffiliateDashboardSummary(affiliateUserId);
    expect(aff.pendingCommissionToman).toBe(Math.floor(1_800_000 * 0.2));
  });
});

describe("OxaPay Gateway (USDT): HMAC-SHA512 Verification, Paid-only Credit & Idempotency", () => {
  const merchantKey = "OXA_TEST_SECRET_KEY_123456";

  it("verifies valid HMAC-SHA512 signatures and rejects tampered/missing signatures", () => {
    const rawBody = JSON.stringify({ trackId: "991122", status: "Paid", amount: 21.18, currency: "USDT" });
    const validHmac = computeOxaPayHmac(rawBody, merchantKey);

    expect(verifyOxaPayHmacSignature(rawBody, validHmac, merchantKey)).toBe(true);
    expect(verifyOxaPayHmacSignature(rawBody, validHmac.toUpperCase(), merchantKey)).toBe(true);
    expect(verifyOxaPayHmacSignature(rawBody, "0".repeat(128), merchantKey)).toBe(false);
    expect(verifyOxaPayHmacSignature(rawBody + " ", validHmac, merchantKey)).toBe(false);
    expect(verifyOxaPayHmacSignature(rawBody, null, merchantKey)).toBe(false);
    expect(tomanToUsdt(1_800_000, 90_000)).toBe(20);
  });

  it("rejects invalid HMAC webhooks with 401, ignores non-Paid states, credits atomically once on Paid, and records 20% affiliate commission", async () => {
    const mockFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          result: 100,
          trackId: "OXA9001",
          payLink: "https://pay.oxapay.com/12345/OXA9001",
        }),
      );
    }) as unknown as typeof fetch;

    const req = await requestOxaPayPayment({
      workspaceId: buyerWorkspaceId,
      planOrPackCode: "pro",
      options: { merchantApiKey: merchantKey, usdToTomanRate: 90_000, fetchImpl: mockFetch },
    });
    expect(req.amountToman).toBe(3_990_000);
    expect(req.amountUsdt).toBe(45.66); // 3,990,000 / 90,000 * 1.03 (3% FX safety margin)
    expect(req.paymentUrl).toBe("https://pay.oxapay.com/12345/OXA9001");

    // 1. Invalid HMAC MUST throw 401
    const paidBody = JSON.stringify({
      trackId: "OXA9001",
      status: "Paid",
      txID: "0xabc123",
      currency: "USDT",
    });
    await expect(
      handleOxaPayWebhook({
        rawBody: paidBody,
        hmacHeader: "deadbeef".repeat(16),
        options: { merchantApiKey: merchantKey },
      }),
    ).rejects.toMatchObject({ status: 401 });

    // 2. Valid HMAC with non-Paid status ("Confirming") MUST NOT credit wallet
    const confirmingBody = JSON.stringify({ trackId: "OXA9001", status: "Confirming" });
    const confirmingRes = await handleOxaPayWebhook({
      rawBody: confirmingBody,
      hmacHeader: computeOxaPayHmac(confirmingBody, merchantKey),
      options: { merchantApiKey: merchantKey },
    });
    expect(confirmingRes.ok).toBe(true);
    expect(confirmingRes.status).toBe("ignored");
    expect((await getWorkspaceWallet(buyerWorkspaceId))?.monthlyCredits).toBe(0);

    // 3. Valid HMAC with status "Paid" credits +320 monthly credits (Pro) & 20% affiliate commission
    const paidHmac = computeOxaPayHmac(paidBody, merchantKey);
    const firstPaid = await handleOxaPayWebhook({
      rawBody: paidBody,
      hmacHeader: paidHmac,
      options: { merchantApiKey: merchantKey },
    });
    expect(firstPaid.ok).toBe(true);
    expect(firstPaid.status).toBe("paid");
    expect(firstPaid.alreadyProcessed).toBe(false);
    expect(firstPaid.wallet?.monthlyCredits).toBe(320);

    // 4. Duplicate "Paid" webhook -> strictly idempotent (NO double-credit!)
    const duplicatePaid = await handleOxaPayWebhook({
      rawBody: paidBody,
      hmacHeader: paidHmac,
      options: { merchantApiKey: merchantKey },
    });
    expect(duplicatePaid.ok).toBe(true);
    expect(duplicatePaid.alreadyProcessed).toBe(true);
    expect((await getWorkspaceWallet(buyerWorkspaceId))?.monthlyCredits).toBe(320);

    const aff = await getAffiliateDashboardSummary(affiliateUserId);
    expect(aff.pendingCommissionToman).toBe(Math.floor(3_990_000 * 0.2));
  });
});
