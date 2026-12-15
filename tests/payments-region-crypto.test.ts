import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq, sql } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";
import {
  configuredCryptoNetworks,
  createCryptoOrder,
  isPlausibleWalletAddress,
  listCryptoOrders,
  resolvedPaymentGateways,
  reviewCryptoOrder,
  tokenPackPrice,
} from "../src/lib/billing/crypto-payments";
import { paymentMethodsFor, resolveBillingRegion } from "../src/lib/billing/region";
import { creditBalance } from "../src/lib/billing/token-credits";
import {
  DEFAULT_DYNAMIC_PLANS,
  DEFAULT_PAYMENTS,
  type PlatformConfig,
} from "../src/lib/platform/shared";

const h = vi.hoisted(() => ({
  database: null as unknown,
}));

vi.mock("../src/lib/db", async () => ({
  db: () => h.database,
  schema: await import("../src/lib/db/schema"),
}));

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let buyer: schema.User;
let admin: schema.User;

const VALID_USDT = "TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE";
const VALID_TON = "UQBvW8Z5huBkMJYdnfAEM5JqTNkuWX3diqYENkWsIL0XggGG";
const VALID_BTC = "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh";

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
  [buyer] = await database.insert(schema.users).values({ email: "buyer@example.com" }).returning();
  [admin] = await database.insert(schema.users).values({ email: "admin@example.com" }).returning();
});

describe("P5-2a regional payments (Iran: bank + crypto, abroad: crypto only) & PostgreSQL crypto ledger", () => {
  it("offers Zarinpal + crypto in Iran and crypto-only outside Iran", () => {
    expect(resolveBillingRegion(null, "fa")).toBe("IR");
    expect(resolveBillingRegion(null, "en")).toBe("INTL");
    expect(resolveBillingRegion("IR", "en")).toBe("IR");
    expect(resolveBillingRegion("INTL", "fa")).toBe("INTL");

    expect(paymentMethodsFor("IR", { zarinpal: true, crypto: true })).toEqual(["zarinpal", "crypto"]);
    expect(paymentMethodsFor("INTL", { zarinpal: true, crypto: true })).toEqual(["crypto"]);
    expect(paymentMethodsFor("INTL", { zarinpal: true, crypto: false })).toEqual([]);
  });

  it("rejects empty or placeholder wallet addresses and supports env-var wallet fallbacks", () => {
    expect(isPlausibleWalletAddress("USDT-TRC20", "")).toBe(false);
    expect(isPlausibleWalletAddress("USDT-TRC20", "TExampleUSDTTRC20WalletAddressForIdea2App")).toBe(false);
    expect(isPlausibleWalletAddress("USDT-TRC20", VALID_USDT)).toBe(true);
    expect(isPlausibleWalletAddress("TON", VALID_TON)).toBe(true);
    expect(isPlausibleWalletAddress("BTC", VALID_BTC)).toBe(true);

    const cfg = {
      payments: structuredClone(DEFAULT_PAYMENTS),
      plans: structuredClone(DEFAULT_DYNAMIC_PLANS),
      extraTokenPricing: { tomanPer100k: 190_000, usdPer100k: 3 },
    } as unknown as PlatformConfig;
    expect(configuredCryptoNetworks(cfg)).toEqual([]);

    vi.stubEnv("CRYPTO_USDT_TRC20_ADDRESS", VALID_USDT);
    expect(configuredCryptoNetworks(cfg)).toEqual(["USDT-TRC20"]);
    expect(resolvedPaymentGateways(cfg).crypto.usdtTrc20Address).toBe(VALID_USDT);

    const price = tokenPackPrice(cfg, 500_000);
    expect(price.toman).toBeGreaterThan(0);
    expect(price.usdCents).toBeGreaterThan(0);
    expect(() => tokenPackPrice(cfg, 123_456)).toThrow();
  });

  it("stores crypto topup orders in PostgreSQL, prevents duplicate TX hashes, and credits token ledger once on approval", async () => {
    const orderId = await createCryptoOrder({
      userId: buyer!.id,
      kind: "topup",
      tokens: 500_000,
      network: "USDT-TRC20",
      txHash: "0xABC1234567890",
      amountUsdCents: 1500,
      amountToman: 900_000,
    });

    // Duplicate TX hash (case-insensitive) is rejected with 409
    await expect(
      createCryptoOrder({
        userId: buyer!.id,
        kind: "topup",
        tokens: 500_000,
        network: "USDT-TRC20",
        txHash: "0xabc1234567890",
        amountUsdCents: 1500,
        amountToman: 900_000,
      }),
    ).rejects.toMatchObject({ status: 409 });

    const pending = await listCryptoOrders({ userId: buyer!.id });
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ id: orderId, status: "pending", kind: "topup", tokens: 500_000 });

    await reviewCryptoOrder(orderId, "approved", admin!.id);
    expect(await creditBalance(buyer!.id)).toBe(500_000);

    // Re-reviewing an already approved order is rejected with 409 and never double-credits
    await expect(reviewCryptoOrder(orderId, "approved", admin!.id)).rejects.toMatchObject({ status: 409 });
    expect(await creditBalance(buyer!.id)).toBe(500_000);
  });

  it("activates 30-day plan on approved crypto plan order and grants nothing on rejected orders", async () => {
    const planOrderId = await createCryptoOrder({
      userId: buyer!.id,
      kind: "plan",
      plan: "pro",
      network: "TON",
      txHash: "ton_tx_hash_987654",
      amountUsdCents: 2900,
      amountToman: 1_900_000,
    });

    await reviewCryptoOrder(planOrderId, "approved", admin!.id);
    const [sub] = await database
      .select()
      .from(schema.subscriptions)
      .where(eq(schema.subscriptions.userId, buyer!.id));
    expect(sub?.plan).toBe("pro");

    const rejectedId = await createCryptoOrder({
      userId: buyer!.id,
      kind: "topup",
      tokens: 1_000_000,
      network: "BTC",
      txHash: "btc_tx_hash_bad_001",
      amountUsdCents: 3000,
      amountToman: 1_800_000,
    });
    await reviewCryptoOrder(rejectedId, "rejected", admin!.id);
    expect(await creditBalance(buyer!.id)).toBe(0);
  });

  it("completes Zarinpal token-pack payments through complete_payment idempotently", async () => {
    const [payment] = await database
      .insert(schema.payments)
      .values({
        userId: buyer!.id,
        kind: "topup",
        plan: null,
        tokens: 200_000,
        provider: "zarinpal",
        amount: 380_000,
        currency: "IRT",
        reference: "A00000000000000000000000000000000001",
        status: "pending",
      })
      .returning();

    await database.execute(sql`select complete_payment(${payment!.id}::uuid, 'REF-1001')`);
    await database.execute(sql`select complete_payment(${payment!.id}::uuid, 'REF-1001')`);
    expect(await creditBalance(buyer!.id)).toBe(200_000);
  });
});
