import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import * as schema from "../src/lib/db/schema";
import {
  CreditWalletError,
  FREE_PLAN_DAILY_CREDIT_CAP,
  FREE_PLAN_MONTHLY_CREDIT_CAP,
  ensureWorkspaceWallet,
  getWorkspaceWallet,
  recordAiUsageLog,
  refundReservedCredits,
  reserveCredits,
  settleCredits,
} from "../src/billing/wallet";
import {
  WORKSPACE_BILLING_CATALOG,
  checkAndSendFxHedgingAlert,
  createZarinpalPaymentRequest,
  verifyZarinpalCallback,
  zarinpalBaseUrl,
} from "../src/billing/zarinpal";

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
  await client.exec(`
    TRUNCATE TABLE
      credit_ledger,
      payment_invoices,
      ai_usage_logs,
      credit_wallets,
      workspace_members,
      workspaces,
      platform_settings,
      users
    RESTART IDENTITY CASCADE;
  `);
  const [user] = await database.insert(schema.users).values({ email: "owner@idea2app.ir" }).returning();
  userId = user!.id;
  const [ws] = await database
    .insert(schema.workspaces)
    .values({ ownerUserId: userId, name: "استودیو ایده", planCode: "starter" })
    .returning();
  workspaceId = ws!.id;
  await ensureWorkspaceWallet(workspaceId);
  vi.clearAllMocks();
});

describe("Phase 2: Atomic Credit Wallet Engine", () => {
  it("drains monthly_credits before topup_credits and settles/releases unused credits accurately", async () => {
    await database.execute(sql`
      UPDATE credit_wallets
      SET monthly_credits = 10, topup_credits = 25
      WHERE workspace_id = ${workspaceId}::uuid
    `);

    const reservation = await reserveCredits(workspaceId, 16);
    expect(reservation.fromMonthly).toBe(10);
    expect(reservation.fromTopup).toBe(6);
    expect(reservation.wallet.monthlyCredits).toBe(0);
    expect(reservation.wallet.topupCredits).toBe(19);
    expect(reservation.wallet.reservedCredits).toBe(16);

    // Actual turn only used 12 credits (10 from monthly + 2 from topup; 4 topup credits released back).
    const settlement = await settleCredits(workspaceId, 16, 12, "turn-001", {
      fromMonthly: reservation.fromMonthly,
      fromTopup: reservation.fromTopup,
    });
    expect(settlement.settled).toBe(true);
    expect(settlement.chargedMonthly).toBe(10);
    expect(settlement.chargedTopup).toBe(2);
    expect(settlement.releasedMonthly).toBe(0);
    expect(settlement.releasedTopup).toBe(4);
    expect(settlement.wallet.monthlyCredits).toBe(0);
    expect(settlement.wallet.topupCredits).toBe(23);
    expect(settlement.wallet.reservedCredits).toBe(0);

    const ledgerRows = await database
      .select()
      .from(schema.creditLedger)
      .where(sql`${schema.creditLedger.workspaceId} = ${workspaceId}::uuid`);
    expect(ledgerRows).toHaveLength(2);
    expect(ledgerRows.find((r) => r.bucket === "monthly")?.delta).toBe("-10.0000");
    expect(ledgerRows.find((r) => r.bucket === "topup")?.delta).toBe("-2.0000");

    // Verify immutability trigger blocks UPDATE/DELETE on credit_ledger.
    await expect(
      client.exec(`UPDATE credit_ledger SET delta = 0 WHERE workspace_id = '${workspaceId}'`),
    ).rejects.toThrow(/immutable/i);
  });

  it("prevents negative balances under concurrent reserveCredits race conditions", async () => {
    await database.execute(sql`
      UPDATE credit_wallets
      SET monthly_credits = 10, topup_credits = 0
      WHERE workspace_id = ${workspaceId}::uuid
    `);

    // 5 concurrent requests each trying to reserve 4 credits from a 10-credit wallet:
    // at most 2 can succeed (8 credits reserved, 2 remaining); 3 MUST fail cleanly.
    const outcomes = await Promise.allSettled([
      reserveCredits(workspaceId, 4),
      reserveCredits(workspaceId, 4),
      reserveCredits(workspaceId, 4),
      reserveCredits(workspaceId, 4),
      reserveCredits(workspaceId, 4),
    ]);

    const succeeded = outcomes.filter((o) => o.status === "fulfilled");
    const failed = outcomes.filter((o) => o.status === "rejected");
    expect(succeeded).toHaveLength(2);
    expect(failed).toHaveLength(3);
    for (const rejection of failed) {
      expect((rejection as PromiseRejectedResult).reason).toBeInstanceOf(CreditWalletError);
      expect(((rejection as PromiseRejectedResult).reason as CreditWalletError).code).toBe("INSUFFICIENT_CREDITS");
    }

    const wallet = await getWorkspaceWallet(workspaceId);
    expect(wallet?.monthlyCredits).toBe(2);
    expect(wallet?.reservedCredits).toBe(8);

    // Refund one of the reservations on simulated API failure.
    const refunded = await refundReservedCredits(workspaceId, 4);
    expect(refunded.refundedMonthly).toBe(4);
    expect(refunded.wallet.monthlyCredits).toBe(6);
    expect(refunded.wallet.reservedCredits).toBe(4);
  });

  it("enforces Free plan daily (5/day) and monthly (15/month) caps", async () => {
    await database.execute(sql`
      UPDATE workspaces SET plan_code = 'free' WHERE id = ${workspaceId}::uuid
    `);
    await database.execute(sql`
      UPDATE credit_wallets SET monthly_credits = 50, topup_credits = 50 WHERE workspace_id = ${workspaceId}::uuid
    `);

    // Reserve up to daily cap (5 credits).
    const r1 = await reserveCredits(workspaceId, FREE_PLAN_DAILY_CREDIT_CAP);
    await settleCredits(workspaceId, FREE_PLAN_DAILY_CREDIT_CAP, FREE_PLAN_DAILY_CREDIT_CAP, "free-turn-1", r1);

    // Next credit within 24h must be blocked by daily cap.
    await expect(reserveCredits(workspaceId, 1)).rejects.toMatchObject({
      code: "FREE_DAILY_CAP_EXCEEDED",
      status: 429,
    });

    // Seed historical ledger entries from 3..10 days ago totaling 15 credits (within 30d, outside 24h).
    const [ws2] = await database
      .insert(schema.workspaces)
      .values({ ownerUserId: userId, name: "فضای رایگان ۲", planCode: "free" })
      .returning();
    await ensureWorkspaceWallet(ws2!.id);
    await database.execute(sql`
      UPDATE credit_wallets SET monthly_credits = 50 WHERE workspace_id = ${ws2!.id}::uuid
    `);
    await database.execute(sql`
      INSERT INTO credit_ledger (workspace_id, delta, bucket, reason, reference_id, created_at)
      VALUES (${ws2!.id}::uuid, ${-FREE_PLAN_MONTHLY_CREDIT_CAP}, 'monthly', 'agent_turn', 'hist-month', now() - interval '5 days')
    `);

    await expect(reserveCredits(ws2!.id, 1)).rejects.toMatchObject({
      code: "FREE_MONTHLY_CAP_EXCEEDED",
      status: 429,
    });
  });

  it("records exact AI token cache and thinking telemetry in ai_usage_logs", async () => {
    const logged = await recordAiUsageLog({
      workspaceId,
      provider: "avalai",
      providerRequestId: "req-avalai-123",
      modelName: "deepseek-v4-pro",
      inputTokens: 12_000,
      cacheReadTokens: 9_500,
      cacheWriteTokens: 2_500,
      outputTokens: 3_200,
      thinkingTokens: 1_100,
      actualCostUsd: 0.0425,
      creditsCharged: 1.25,
    });
    expect(logged.id).toBeTruthy();

    const [row] = await database
      .select()
      .from(schema.aiUsageLogs)
      .where(sql`${schema.aiUsageLogs.id} = ${logged.id}::uuid`);
    expect(row?.cacheReadTokens).toBe(9_500);
    expect(row?.thinkingTokens).toBe(1_100);
    expect(row?.creditsCharged).toBe("1.2500");
  });
});

describe("Phase 2: Zarinpal v4 Gateway, Idempotency & FX-Hedging Alert", () => {
  it("uses sandbox endpoint when ZARINPAL_SANDBOX=true and server-side Toman catalog", async () => {
    expect(zarinpalBaseUrl(true)).toBe("https://sandbox.zarinpal.com");
    expect(zarinpalBaseUrl(false)).toBe("https://payment.zarinpal.com");
    expect(WORKSPACE_BILLING_CATALOG.starter.amountToman).toBe(1_490_000);
    expect(WORKSPACE_BILLING_CATALOG.pro.amountToman).toBe(3_990_000);
    expect(WORKSPACE_BILLING_CATALOG.agency.amountToman).toBe(9_900_000);
    expect(WORKSPACE_BILLING_CATALOG.topup_100.amountToman).toBe(1_800_000);

    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url);
      const parsedBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      expect(target).toBe("https://sandbox.zarinpal.com/pg/v4/payment/request.json");
      expect(parsedBody.amount).toBe(3_990_000);
      expect(parsedBody.currency).toBe("IRT");
      return new Response(
        JSON.stringify({ data: { code: 100, authority: "A00000000000000000000000000000012345" } }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const created = await createZarinpalPaymentRequest({
      workspaceId,
      planOrPackCode: "pro",
      callbackUrl: "https://idea2app.ir/api/billing/workspace/zarinpal/callback",
      options: { merchantId: "test-merchant-id", sandbox: true, fetchImpl: fetchMock },
    });

    expect(created.amountToman).toBe(3_990_000);
    expect(created.paymentUrl).toBe("https://sandbox.zarinpal.com/pg/StartPay/A00000000000000000000000000000012345");
  });

  it("credits workspace wallet only once when Zarinpal verify callback is called twice concurrently", async () => {
    const authority = "A00000000000000000000000000000099999";
    await database.insert(schema.paymentInvoices).values({
      workspaceId,
      planOrPackCode: "pro",
      amountToman: WORKSPACE_BILLING_CATALOG.pro.amountToman,
      authority,
      status: "pending",
    });

    let verifyCalls = 0;
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const target = String(url);
      if (target.endsWith("/verify.json")) {
        verifyCalls += 1;
        return new Response(JSON.stringify({ data: { code: 100, ref_id: 987654321 } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;

    const [first, second] = await Promise.all([
      verifyZarinpalCallback({
        authority,
        status: "OK",
        options: { merchantId: "test-merchant-id", sandbox: true, fetchImpl: fetchMock },
      }),
      verifyZarinpalCallback({
        authority,
        status: "OK",
        options: { merchantId: "test-merchant-id", sandbox: true, fetchImpl: fetchMock },
      }),
    ]);

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect([first.alreadyProcessed, second.alreadyProcessed].sort()).toEqual([false, true]);
    expect(verifyCalls).toBe(1);

    const wallet = await getWorkspaceWallet(workspaceId);
    expect(wallet?.monthlyCredits).toBe(320);

    const ledgerRows = await database
      .select()
      .from(schema.creditLedger)
      .where(sql`${schema.creditLedger.workspaceId} = ${workspaceId}::uuid`);
    expect(ledgerRows).toHaveLength(1);
    expect(ledgerRows[0]?.reason).toBe("plan_renewal");
    expect(ledgerRows[0]?.delta).toBe("320.0000");
  });

  it("triggers admin Telegram FX-hedging alert once cumulative unhedged sales cross 20,000,000 Toman", async () => {
    const webhookCalls: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      webhookCalls.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as unknown as typeof fetch;

    // Two agency invoices = 19,800,000 Toman (below 20M threshold -> no alert yet).
    await database.insert(schema.paymentInvoices).values([
      { workspaceId, planOrPackCode: "agency", amountToman: 9_900_000, authority: "AUTH-1", status: "paid", paidAt: new Date() },
      { workspaceId, planOrPackCode: "agency", amountToman: 9_900_000, authority: "AUTH-2", status: "paid", paidAt: new Date() },
    ]);

    const beforeCross = await checkAndSendFxHedgingAlert({
      thresholdToman: 20_000_000,
      webhookUrl: "https://api.telegram.org/botTEST/sendMessage",
      chatId: "-100123456",
      fetchImpl: fetchMock,
    });
    expect(beforeCross).toBe(false);
    expect(webhookCalls).toHaveLength(0);

    // One topup_100 invoice (+1,800,000 -> total 21,600,000 Toman -> crosses 20M threshold!).
    await database.insert(schema.paymentInvoices).values({
      workspaceId,
      planOrPackCode: "topup_100",
      amountToman: 1_800_000,
      authority: "AUTH-3",
      status: "paid",
      paidAt: new Date(),
    });

    const onCross = await checkAndSendFxHedgingAlert({
      thresholdToman: 20_000_000,
      webhookUrl: "https://api.telegram.org/botTEST/sendMessage",
      chatId: "-100123456",
      fetchImpl: fetchMock,
    });
    expect(onCross).toBe(true);
    expect(webhookCalls).toHaveLength(1);
    expect(webhookCalls[0]?.chat_id).toBe("-100123456");
    expect(webhookCalls[0]?.unhedgedToman).toBe(21_600_000);

    // Re-checking in the same tranche (21.6M < 40M) must NOT spam another alert.
    const repeatCheck = await checkAndSendFxHedgingAlert({
      thresholdToman: 20_000_000,
      webhookUrl: "https://api.telegram.org/botTEST/sendMessage",
      chatId: "-100123456",
      fetchImpl: fetchMock,
    });
    expect(repeatCheck).toBe(false);
    expect(webhookCalls).toHaveLength(1);
  });
});
