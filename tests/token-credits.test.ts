import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { sql } from "drizzle-orm";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import * as schema from "../src/lib/db/schema";

const h = vi.hoisted(() => ({ database: null as unknown, user: null as unknown }));
vi.mock("../src/lib/db", async () => ({ db: () => h.database, schema: await import("../src/lib/db/schema") }));
vi.mock("../src/lib/session", () => ({ requireApiUser: async () => h.user }));

const configDir = mkdtempSync(path.join(tmpdir(), "ideaapp-credit-"));
process.env.PLATFORM_CONFIG_PATH = path.join(configDir, "platform-config.json");

const { PLANS } = await import("../src/lib/billing/plans");
const { effectiveTokenLimits, usageSummary } = await import("../src/lib/billing/subscription");
const { creditBalance, convertLegacyBonus, grantCreditTokens } = await import("../src/lib/billing/token-credits");
const { settleUsage, releaseUsage } = await import("../src/lib/workflows/budgets");
const { getPlatformConfig, savePlatformConfig } = await import("../src/lib/platform/config");
const { PUT: configPut } = await import("../src/app/api/platform/config/route");

let pg: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let user: schema.User;

async function reserve(tokens: number, window = 1_000, week = 5_000) {
  const id = randomUUID();
  const result = await database.execute<{ allowed: boolean }>(
    sql`select reserve_ai_usage(${id}::uuid,${user.id}::uuid,null,${tokens},true,${window}::bigint,${week}::bigint) as allowed`,
  );
  return { id, allowed: Boolean(result.rows[0]?.allowed) };
}

const settleDetails = (inputTokens: number, outputTokens: number) => ({
  provider: "openai", model: "test-model", purpose: "test", inputTokens, outputTokens,
});

beforeAll(async () => {
  pg = new PGlite();
  database = drizzle(pg, { schema });
  for (const migration of readdirSync("drizzle").filter((name) => /^\d.*\.sql$/.test(name)).sort()) {
    await pg.exec(readFileSync(`drizzle/${migration}`, "utf8"));
  }
  h.database = database;
}, 60_000);

afterAll(async () => {
  await pg.close();
  rmSync(configDir, { recursive: true, force: true });
});

beforeEach(async () => {
  await pg.exec("TRUNCATE users RESTART IDENTITY CASCADE;");
  [user] = (await database.insert(schema.users).values({ email: `credit-${randomUUID()}@example.invalid` }).returning()) as [schema.User];
  const cfg = structuredClone(getPlatformConfig());
  cfg.userQuotas = {};
  savePlatformConfig(cfg);
});

describe("token credit wallet (P5-1)", () => {
  it("never adds purchased or legacy bonus tokens to the rolling plan windows", () => {
    const cfg = structuredClone(getPlatformConfig());
    cfg.userQuotas[user.id] = { bonusTokens: 1_000_000 };
    savePlatformConfig(cfg);
    const limits = effectiveTokenLimits(user.id, PLANS.free, false);
    expect(limits.windowTokens).toBe(PLANS.free.windowTokens);
    expect(limits.weeklyTokens).toBe(PLANS.free.weeklyTokens);
  });

  it("rejects a call over the plan window when there is no credit", async () => {
    await reserve(900);
    expect((await reserve(200)).allowed).toBe(false);
    expect(await creditBalance(user.id)).toBe(0);
  });

  it("debits credit only for calls beyond the plan window, and settles to measured usage", async () => {
    await grantCreditTokens({ userId: user.id, tokens: 1_000, kind: "purchase", reference: "crypto:order-1" });
    const inPlan = await reserve(900);
    expect(inPlan.allowed).toBe(true);
    expect(await creditBalance(user.id)).toBe(1_000);

    const overflow = await reserve(400);
    expect(overflow.allowed).toBe(true);
    expect(await creditBalance(user.id)).toBe(600);

    await settleUsage(overflow.id, settleDetails(150, 100));
    expect(await creditBalance(user.id)).toBe(750);
    const [record] = await database.select().from(schema.usageRecords);
    expect(record?.creditFunded).toBe(true);

    // Settling twice must not change the ledger again.
    await settleUsage(overflow.id, settleDetails(150, 100));
    expect(await creditBalance(user.id)).toBe(750);
  });

  it("rejects a call larger than the remaining credit", async () => {
    await grantCreditTokens({ userId: user.id, tokens: 300, kind: "grant", reference: "grant:a" });
    await reserve(1_000);
    expect((await reserve(301)).allowed).toBe(false);
    expect((await reserve(300)).allowed).toBe(true);
    expect(await creditBalance(user.id)).toBe(0);
  });

  it("refunds the whole debit when a credit-funded reservation is released", async () => {
    await grantCreditTokens({ userId: user.id, tokens: 500, kind: "grant", reference: "grant:b" });
    await reserve(1_000);
    const overflow = await reserve(500);
    expect(await creditBalance(user.id)).toBe(0);
    await releaseUsage(overflow.id);
    await releaseUsage(overflow.id);
    expect(await creditBalance(user.id)).toBe(500);
  });

  it("keeps credit-funded usage out of the plan windows shown to the user", async () => {
    await grantCreditTokens({ userId: user.id, tokens: 50_000, kind: "purchase", reference: "crypto:order-2" });
    const inPlan = await reserve(1_000, PLANS.free.windowTokens, PLANS.free.weeklyTokens);
    await settleUsage(inPlan.id, settleDetails(600, 400));
    // Over a 1K test window: funded from credit (50K - 40K held, settled to 30K measured).
    const overflow = await reserve(40_000, 1_000, 5_000);
    expect(overflow.allowed).toBe(true);
    await settleUsage(overflow.id, settleDetails(20_000, 10_000));
    const usage = await usageSummary(user.id);
    expect(usage.window.used).toBe(1_000);
    expect(usage.creditTokens).toBe(20_000);
  });

  it("grants are idempotent per reference", async () => {
    expect(await grantCreditTokens({ userId: user.id, tokens: 100, kind: "purchase", reference: "crypto:same" })).toBe(true);
    expect(await grantCreditTokens({ userId: user.id, tokens: 100, kind: "purchase", reference: "crypto:same" })).toBe(false);
    expect(await creditBalance(user.id)).toBe(100);
    await expect(grantCreditTokens({ userId: user.id, tokens: 0, kind: "grant", reference: "grant:zero" })).rejects.toThrow();
  });

  it("converts a legacy per-window bonus into a one-time consumable balance", async () => {
    const cfg = structuredClone(getPlatformConfig());
    cfg.userQuotas[user.id] = { windowTokens: 200_000, bonusTokens: 700_000 };
    savePlatformConfig(cfg);
    await convertLegacyBonus(user.id);
    await convertLegacyBonus(user.id);
    expect(await creditBalance(user.id)).toBe(700_000);
    expect(getPlatformConfig().userQuotas[user.id]).toEqual({ windowTokens: 200_000, bonusTokens: 0 });
    // A later conversion attempt (e.g. a stale config write) can never grant it twice.
    const again = structuredClone(getPlatformConfig());
    again.userQuotas[user.id] = { bonusTokens: 700_000 };
    savePlatformConfig(again);
    await convertLegacyBonus(user.id);
    expect(await creditBalance(user.id)).toBe(700_000);
  });

  it("lets an administrator grant credit tokens exactly once per request id", async () => {
    const [admin] = (await database.insert(schema.users).values({ email: `admin-${randomUUID()}@example.invalid` }).returning()) as [schema.User];
    vi.stubEnv("PRICING_ADMIN_USER_IDS", admin.id);
    h.user = admin;
    try {
      const requestId = randomUUID();
      const send = () => configPut(new Request("http://example.test/api/platform/config", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "grant_credit_tokens", userId: user.id, tokens: 500_000, requestId }),
      }));
      expect((await send()).status).toBe(200);
      expect((await send()).status).toBe(200);
      expect(await creditBalance(user.id)).toBe(500_000);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
