import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";
import { formatDisplayMoney, formatPerMillionRate, resolveDisplayCurrency } from "../src/lib/billing/currency";
import { listPublicModelPrices } from "../src/lib/billing/model-pricing";
import { grantWalletToman, listWalletLedger, walletBalanceToman } from "../src/lib/billing/wallet";
import { releaseUsage, settleUsage } from "../src/lib/workflows/budgets";

const h = vi.hoisted(() => ({
  database: null as unknown,
}));

vi.mock("../src/lib/db", async () => ({
  db: () => h.database,
  schema: await import("../src/lib/db/schema"),
}));

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let user: schema.User;
let project: schema.Project;

const MONEY_LIMITS = JSON.stringify({
  platform_day: 50_000_000,
  platform_month: 500_000_000,
  user_day: 10_000_000,
  user_month: 100_000_000,
  project_day: 10_000_000,
  project_month: 100_000_000,
  run: 10_000_000,
});

beforeAll(async () => {
  client = new PGlite();
  for (const file of readdirSync("drizzle")
    .filter((f) => /^\d.*\.sql$/.test(f))
    .sort()) {
    await client.exec(readFileSync(`drizzle/${file}`, "utf8"));
  }
  database = drizzle(client, { schema });
  h.database = database;
}, 60000);

afterAll(async () => {
  await client.close();
});

beforeEach(async () => {
  vi.unstubAllEnvs();
  await client.exec("DELETE FROM users;");
  [user] = await database.insert(schema.users).values({ email: "payg@example.com" }).returning();
  [project] = await database
    .insert(schema.projects)
    .values({
      userId: user!.id,
      name: "پروژه مصرفی",
      slug: "payg-demo",
      idea: "یک اپلیکیشن تست",
      aiProvider: "openai",
      kind: "website",
      template: "web",
    })
    .returning();
});

describe("P5-3 display currency (Toman/USDT), public model pricing & atomic wallet deduction", () => {
  it("resolves and formats Toman vs USDT display currency cleanly", () => {
    expect(resolveDisplayCurrency(null, "fa")).toBe("IRT");
    expect(resolveDisplayCurrency(null, "en")).toBe("USDT");
    expect(resolveDisplayCurrency("USDT", "fa")).toBe("USDT");
    expect(resolveDisplayCurrency("IRT", "en")).toBe("IRT");

    expect(formatDisplayMoney(130_000, "IRT", 65_000, "fa")).toContain("تومان");
    expect(formatDisplayMoney(130_000, "USDT", 65_000, "fa")).toContain("تتر");
    expect(formatPerMillionRate(195_000, "USDT", 65_000, "en")).toContain("$3.00 USDT");
  });

  it("builds public per-model pricing table with margin and excludes retired auto routes", () => {
    vi.stubEnv("PAYG_MARGIN_PERCENT", "25");
    const rows = listPublicModelPrices(65_000);
    expect(rows.length).toBeGreaterThanOrEqual(4);
    expect(rows.some((r) => r.model === "Gemini-2.5-Pro")).toBe(false);
    expect(rows.some((r) => r.model === "Kimi-K2.6")).toBe(true);
    for (const row of rows) {
      expect(row.inputTomanPerMillion).toBe(Math.round(row.baseInputTomanPerMillion * 1.25));
      expect(row.outputTomanPerMillion).toBe(Math.round(row.baseOutputTomanPerMillion * 1.25));
      expect(row.outputUsdtPerMillion).toBeGreaterThan(0);
    }
  });

  it("holds Toman from wallet_ledger when plan windows are exhausted, settles actual cost, and refunds cancelled calls", async () => {
    // Deposit 50,000 Toman into wallet
    await grantWalletToman({
      userId: user!.id,
      amountToman: 50_000,
      kind: "deposit",
      reference: "deposit:payg-1",
    });
    expect(await walletBalanceToman(user!.id)).toBe(50_000);

    // Exhaust the tiny 1,000-token plan window -> next 20,000-token call must be funded from wallet_ledger
    const res1 = randomUUID();
    const admitted1 = await database.execute(
      sql`select reserve_ai_money(${res1}::uuid, ${user!.id}::uuid, ${project!.id}::uuid, null::uuid, 20000, 1000::bigint, 1000::bigint, 12000::bigint, ${MONEY_LIMITS}::jsonb) as ok`,
    );
    expect((admitted1.rows[0] as { ok: boolean }).ok).toBe(true);
    expect(await walletBalanceToman(user!.id)).toBe(38_000);

    // Settle for 7,500 Toman actual cost -> 4,500 Toman unused hold returns to wallet!
    await settleUsage(res1, {
      projectId: project!.id,
      provider: "arvan",
      model: "Kimi-K2.6",
      purpose: "code",
      inputTokens: 4000,
      outputTokens: 6000,
      estimatedCostToman: 7_500,
    });
    expect(await walletBalanceToman(user!.id)).toBe(42_500);

    // Second call held for 10,000 Toman then cancelled -> full 10,000 Toman refunded!
    const res2 = randomUUID();
    const admitted2 = await database.execute(
      sql`select reserve_ai_money(${res2}::uuid, ${user!.id}::uuid, ${project!.id}::uuid, null::uuid, 20000, 1000::bigint, 1000::bigint, 10000::bigint, ${MONEY_LIMITS}::jsonb) as ok`,
    );
    expect((admitted2.rows[0] as { ok: boolean }).ok).toBe(true);
    expect(await walletBalanceToman(user!.id)).toBe(32_500);

    await releaseUsage(res2);
    expect(await walletBalanceToman(user!.id)).toBe(42_500);

    // Third call exceeding remaining wallet balance (50,000 > 42,500) must be rejected cleanly
    const res3 = randomUUID();
    const admitted3 = await database.execute(
      sql`select reserve_ai_money(${res3}::uuid, ${user!.id}::uuid, ${project!.id}::uuid, null::uuid, 20000, 1000::bigint, 1000::bigint, 50000::bigint, ${MONEY_LIMITS}::jsonb) as ok`,
    );
    expect((admitted3.rows[0] as { ok: boolean }).ok).toBe(false);
    expect(await walletBalanceToman(user!.id)).toBe(42_500);

    const ledger = await listWalletLedger(user!.id);
    expect(ledger.map((e) => e.kind)).toEqual(["refund", "hold", "settle", "hold", "deposit"]);
  });
});
