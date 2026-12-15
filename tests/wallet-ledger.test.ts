import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { sql } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";
import { createCryptoOrder, reviewCryptoOrder } from "../src/lib/billing/crypto-payments";
import {
  grantWalletToman,
  listWalletLedger,
  validateWalletTopupAmount,
  walletBalanceToman,
  walletBalancesToman,
} from "../src/lib/billing/wallet";

const h = vi.hoisted(() => ({
  database: null as unknown,
}));

vi.mock("../src/lib/db", async () => ({
  db: () => h.database,
  schema: await import("../src/lib/db/schema"),
}));

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let userA: schema.User;
let userB: schema.User;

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
  await client.exec("DELETE FROM users;");
  [userA] = await database.insert(schema.users).values({ email: "wallet-a@example.com" }).returning();
  [userB] = await database.insert(schema.users).values({ email: "wallet-b@example.com" }).returning();
});

describe("P5-2b Toman wallet ledger & online/crypto deposits", () => {
  it("validates wallet topup bounds and records idempotent grants", async () => {
    expect(validateWalletTopupAmount(300_000)).toBe(300_000);
    expect(() => validateWalletTopupAmount(10_000)).toThrow();
    expect(() => validateWalletTopupAmount(200_000_000)).toThrow();

    const first = await grantWalletToman({
      userId: userA!.id,
      amountToman: 500_000,
      kind: "grant",
      reference: "grant:welcome-1",
      note: "هدیه خوش‌آمدگویی",
      createdBy: userB!.id,
    });
    expect(first).toEqual({ applied: true, balanceToman: 500_000 });

    // Replaying the same reference is a no-op
    const replay = await grantWalletToman({
      userId: userA!.id,
      amountToman: 500_000,
      kind: "grant",
      reference: "grant:welcome-1",
    });
    expect(replay).toEqual({ applied: false, balanceToman: 500_000 });

    const batch = await walletBalancesToman([userA!.id, userB!.id]);
    expect(batch.get(userA!.id)).toBe(500_000);
    expect(batch.get(userB!.id) ?? 0).toBe(0);
  });

  it("credits wallet_ledger exactly once when a Zarinpal wallet payment completes", async () => {
    const [payment] = await database
      .insert(schema.payments)
      .values({
        userId: userA!.id,
        kind: "wallet",
        plan: null,
        tokens: null,
        provider: "zarinpal",
        amount: 1_000_000,
        amountToman: 1_000_000,
        currency: "IRT",
        reference: "A00000000000000000000000000000000099",
        status: "pending",
      })
      .returning();

    await database.execute(sql`select complete_payment(${payment!.id}::uuid, 'REF-WALLET-1')`);
    await database.execute(sql`select complete_payment(${payment!.id}::uuid, 'REF-WALLET-1')`);

    expect(await walletBalanceToman(userA!.id)).toBe(1_000_000);
    const ledger = await listWalletLedger(userA!.id);
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({
      amountToman: 1_000_000,
      kind: "deposit",
      reference: `payment:${payment!.id}`,
      note: "zarinpal",
    });
  });

  it("credits wallet_ledger on approved crypto wallet deposit and ignores rejected ones", async () => {
    const approvedId = await createCryptoOrder({
      userId: userA!.id,
      kind: "wallet",
      network: "USDT-TRC20",
      txHash: "wallet_tx_approved_001",
      amountUsdCents: 1500,
      amountToman: 975_000,
    });
    await reviewCryptoOrder(approvedId, "approved", userB!.id);
    expect(await walletBalanceToman(userA!.id)).toBe(975_000);

    const rejectedId = await createCryptoOrder({
      userId: userA!.id,
      kind: "wallet",
      network: "TON",
      txHash: "wallet_tx_rejected_002",
      amountUsdCents: 500,
      amountToman: 325_000,
    });
    await reviewCryptoOrder(rejectedId, "rejected", userB!.id);
    expect(await walletBalanceToman(userA!.id)).toBe(975_000);
  });
});
