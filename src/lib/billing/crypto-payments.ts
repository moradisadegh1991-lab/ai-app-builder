import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "../db";
import { HttpError } from "../http";
import type { CryptoPaymentRequest, PaymentGatewayConfig, PlatformConfig } from "../platform/shared";
import { getRuntimePaymentSettings, toPublicPaymentGatewayConfig } from "../platform/settings-store";
import { queryRows } from "../workflows/sql";

import { CRYPTO_NETWORKS, MAX_TOKEN_PACK, MIN_TOKEN_PACK, TOKEN_PACK_STEP, type CryptoNetwork } from "./region";

export { CRYPTO_NETWORKS, type CryptoNetwork };

export function walletAddressFor(cfg: PlatformConfig, network: CryptoNetwork): string {
  const crypto = cfg.payments.crypto;
  const fromCfg = (
    network === "USDT-TRC20" ? crypto.usdtTrc20Address : network === "TON" ? crypto.tonAddress : crypto.btcAddress
  ).trim();
  if (fromCfg) return fromCfg;
  const fromEnv =
    network === "USDT-TRC20"
      ? process.env.CRYPTO_USDT_TRC20_ADDRESS
      : network === "TON"
        ? process.env.CRYPTO_TON_ADDRESS
        : process.env.CRYPTO_BTC_ADDRESS;
  return (fromEnv ?? "").trim();
}

/** Returns payment gateway config with env-var crypto wallet fallbacks applied. */
export function resolvedPaymentGateways(cfg: PlatformConfig): PlatformConfig["payments"] {
  return {
    ...cfg.payments,
    crypto: {
      ...cfg.payments.crypto,
      usdtTrc20Address: walletAddressFor(cfg, "USDT-TRC20"),
      tonAddress: walletAddressFor(cfg, "TON"),
      btcAddress: walletAddressFor(cfg, "BTC"),
    },
  };
}

/** Accepts either PlatformConfig or PaymentGatewayConfig to check configured crypto networks. */
export function configuredCryptoNetworksFromGateway(payments: PaymentGatewayConfig): CryptoNetwork[] {
  if (!payments.crypto.enabled) return [];
  const addrFor = (n: CryptoNetwork) => {
    const fromCfg = (
      n === "USDT-TRC20" ? payments.crypto.usdtTrc20Address : n === "TON" ? payments.crypto.tonAddress : payments.crypto.btcAddress
    ).trim();
    if (fromCfg) return fromCfg;
    const fromEnv =
      n === "USDT-TRC20"
        ? process.env.CRYPTO_USDT_TRC20_ADDRESS
        : n === "TON"
          ? process.env.CRYPTO_TON_ADDRESS
          : process.env.CRYPTO_BTC_ADDRESS;
    return (fromEnv ?? "").trim();
  };
  return CRYPTO_NETWORKS.filter((n) => isPlausibleWalletAddress(n, addrFor(n)));
}

export async function resolvedRuntimeCryptoState() {
  const settings = await getRuntimePaymentSettings();
  const payments = toPublicPaymentGatewayConfig(settings);
  return {
    settings,
    payments,
    networks: configuredCryptoNetworksFromGateway(payments),
  };
}

export function configuredCryptoNetworks(cfg: PlatformConfig): CryptoNetwork[] {
  return configuredCryptoNetworksFromGateway(cfg.payments);
}

/** Rejects empty and placeholder addresses so users never pay to an example wallet. */
export function isPlausibleWalletAddress(network: CryptoNetwork, address: string): boolean {
  const value = address.trim();
  if (!value || /example/i.test(value)) return false;
  if (network === "USDT-TRC20") return /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(value);
  if (network === "TON") return /^(?:[EU]Q[A-Za-z0-9_-]{46}|-?\d:[0-9a-fA-F]{64})$/.test(value);
  return /^(?:bc1[02-9ac-hj-np-z]{11,71}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/.test(value);
}

/** Token pack price; quantities are whole multiples of 100K tokens. */
export function tokenPackPrice(cfg: PlatformConfig, tokens: number) {
  if (!Number.isSafeInteger(tokens) || tokens < MIN_TOKEN_PACK || tokens > MAX_TOKEN_PACK || tokens % TOKEN_PACK_STEP !== 0) {
    throw new HttpError(400, "تعداد توکن باید مضربی از ۱۰۰ هزار و بین ۱۰۰ هزار تا ۱۰ میلیون باشد.");
  }
  const units = tokens / TOKEN_PACK_STEP;
  return {
    toman: Math.round(units * cfg.extraTokenPricing.tomanPer100k),
    usdCents: Math.round(units * cfg.extraTokenPricing.usdPer100k * 100),
  };
}

export function normalizeTxHash(txHash: string) {
  return txHash.trim().toLowerCase();
}

type PaymentRow = typeof schema.payments.$inferSelect;

function toRequest(row: PaymentRow, email: string): CryptoPaymentRequest {
  return {
    id: row.id,
    userId: row.userId,
    userEmail: email,
    kind: row.kind,
    plan: row.plan ?? undefined,
    tokens: row.tokens ?? undefined,
    amountUsd: row.amount / 100,
    amountToman: row.amountToman ?? 0,
    network: (row.network ?? "USDT-TRC20") as CryptoNetwork,
    txHash: row.receipt ?? row.reference ?? "",
    status: row.status === "paid" ? "approved" : row.status === "failed" ? "rejected" : "pending",
    createdAt: row.createdAt.toISOString(),
    reviewedAt: row.reviewedAt?.toISOString(),
  };
}

export async function createCryptoOrder(input: {
  userId: string;
  kind: "plan" | "topup" | "wallet" | "hosting";
  plan?: "plus" | "pro" | "max";
  tokens?: number;
  projectId?: string;
  hostingCycle?: "monthly" | "quarterly" | "semiannual" | "annual";
  network: CryptoNetwork;
  txHash: string;
  amountUsdCents: number;
  amountToman: number;
}) {
  if (!Number.isSafeInteger(input.amountUsdCents) || input.amountUsdCents < 1) {
    throw new HttpError(400, "مبلغ دلاری این سفارش پیکربندی نشده است.");
  }
  const reference = normalizeTxHash(input.txHash);
  const rows = await queryRows<{ id: string }>(sql`insert into payments
      (user_id,kind,plan,tokens,project_id,hosting_cycle,provider,network,amount,currency,amount_toman,reference,receipt,status)
    values(${input.userId}::uuid,${input.kind},${input.kind === "plan" ? (input.plan ?? null) : null},
      ${input.kind === "topup" ? (input.tokens ?? null) : null},
      ${input.kind === "hosting" ? (input.projectId ?? null) : null}::uuid,
      ${input.kind === "hosting" ? (input.hostingCycle ?? null) : null},
      'crypto',${input.network},${input.amountUsdCents},'usd',
      ${input.amountToman || null},${reference},${input.txHash.trim()},'pending')
    on conflict (provider, reference) do nothing returning id`);
  if (!rows[0]) {
    throw new HttpError(409, "این شناسه تراکنش (TX Hash) قبلاً ثبت شده است و امکان ثبت مجدد آن وجود ندارد.");
  }
  return rows[0].id;
}

export async function listCryptoOrders(options: { userId?: string; limit?: number } = {}): Promise<CryptoPaymentRequest[]> {
  const limit = Math.min(500, Math.max(1, options.limit ?? 200));
  const where = options.userId
    ? and(eq(schema.payments.provider, "crypto"), eq(schema.payments.userId, options.userId))
    : eq(schema.payments.provider, "crypto");
  const rows = await db()
    .select({ payment: schema.payments, email: schema.users.email })
    .from(schema.payments)
    .innerJoin(schema.users, eq(schema.users.id, schema.payments.userId))
    .where(where)
    .orderBy(desc(schema.payments.createdAt))
    .limit(limit);
  return rows.map((r) => toRequest(r.payment, r.email));
}

/** Approval credits the plan or token pack through `complete_payment` (exactly once). */
export async function reviewCryptoOrder(id: string, decision: "approved" | "rejected", actorId: string) {
  const [row] = await db()
    .select()
    .from(schema.payments)
    .where(and(eq(schema.payments.id, id), eq(schema.payments.provider, "crypto")))
    .limit(1);
  if (!row) throw new HttpError(404, "سفارش رمزارزی پیدا نشد.");
  if (row.status !== "pending") throw new HttpError(409, "این سفارش قبلاً بررسی شده است.");
  if (decision === "approved") {
    await queryRows(sql`select complete_payment(${id}::uuid, null) as done`);
  } else {
    await queryRows(sql`update payments set status='failed',updated_at=now() where id=${id}::uuid and status='pending' returning id`);
  }
  await queryRows(sql`update payments set reviewed_by=${actorId}::uuid,reviewed_at=now() where id=${id}::uuid returning id`);
}

/** Admin views read crypto orders from PostgreSQL, not from the JSON config. */
export async function withCryptoOrders(cfg: PlatformConfig): Promise<PlatformConfig> {
  return { ...cfg, cryptoOrders: await listCryptoOrders() };
}
