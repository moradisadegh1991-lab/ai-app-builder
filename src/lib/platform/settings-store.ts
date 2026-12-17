import { eq } from "drizzle-orm";
import { db, schema } from "../db";
import { env } from "../env";
import { decryptSecret, encryptSecret, maskSecret } from "../crypto";
import { getPlatformConfig } from "./config";
import type { PaymentGatewayConfig } from "./shared";

export interface HostingPlanPrices {
  monthlyToman: number;
  quarterlyToman: number;
  semiannualToman: number;
  annualToman: number;
}

export interface StoredPaymentSettings {
  bankGateway: {
    enabled: boolean;
    name: string;
    provider: "zarinpal" | "custom";
    sandbox: boolean;
    merchantHint: string;
  };
  crypto: {
    enabled: boolean;
    usdtTrc20Address: string;
    tonAddress: string;
    btcAddress: string;
    usdToToman: number;
    noteFa: string;
    noteAr: string;
    noteEn: string;
  };
}

export interface RuntimePaymentSettings extends StoredPaymentSettings {
  zarinpalMerchantId: string;
  zarinpalMerchantHint: string;
  hasZarinpalMerchantId: boolean;
}

export const DEFAULT_HOSTING_PLAN_PRICES: HostingPlanPrices = {
  monthlyToman: 290_000,
  quarterlyToman: 790_000,
  semiannualToman: 1_490_000,
  annualToman: 2_690_000,
};

const PAYMENT_KEY = "payment_gateways";
const HOSTING_KEY = "hosting_plans";

function safeUsdToTomanFallback(): number {
  const fromEnv = env.usdToToman();
  return fromEnv > 0 ? fromEnv : 65_000;
}

function defaultStoredPaymentSettings(): StoredPaymentSettings {
  const cfg = getPlatformConfig().payments;
  return {
    bankGateway: {
      enabled: cfg.bankGateway.enabled,
      name: cfg.bankGateway.name,
      provider: cfg.bankGateway.provider,
      sandbox: env.zarinpalSandbox(),
      merchantHint: cfg.bankGateway.merchantHint,
    },
    crypto: {
      enabled: cfg.crypto.enabled,
      usdtTrc20Address: (cfg.crypto.usdtTrc20Address || process.env.CRYPTO_USDT_TRC20_ADDRESS || "").trim(),
      tonAddress: (cfg.crypto.tonAddress || process.env.CRYPTO_TON_ADDRESS || "").trim(),
      btcAddress: (cfg.crypto.btcAddress || process.env.CRYPTO_BTC_ADDRESS || "").trim(),
      usdToToman: safeUsdToTomanFallback(),
      noteFa: cfg.crypto.noteFa,
      noteAr: cfg.crypto.noteAr,
      noteEn: cfg.crypto.noteEn,
    },
  };
}

async function readSettingRow(key: string) {
  try {
    const [row] = await db()
      .select()
      .from(schema.platformSettings)
      .where(eq(schema.platformSettings.key, key))
      .limit(1);
    return row ?? null;
  } catch {
    return null;
  }
}

export async function getRuntimePaymentSettings(): Promise<RuntimePaymentSettings> {
  const base = defaultStoredPaymentSettings();
  const row = await readSettingRow(PAYMENT_KEY);
  const val = (row?.value ?? {}) as Partial<StoredPaymentSettings>;
  const bank = { ...base.bankGateway, ...(val.bankGateway ?? {}) };
  const crypto = { ...base.crypto, ...(val.crypto ?? {}) };

  let decryptedMerchant = "";
  if (row?.encryptedSecret) {
    try {
      decryptedMerchant = decryptSecret(row.encryptedSecret).trim();
    } catch {
      decryptedMerchant = "";
    }
  }
  const zarinpalMerchantId = decryptedMerchant || (env.zarinpalMerchantId() ?? "").trim();
  const usdToToman =
    Number.isFinite(Number(crypto.usdToToman)) && Number(crypto.usdToToman) >= 1_000
      ? Math.round(Number(crypto.usdToToman))
      : safeUsdToTomanFallback();

  return {
    bankGateway: bank,
    crypto: {
      ...crypto,
      usdtTrc20Address: crypto.usdtTrc20Address.trim(),
      tonAddress: crypto.tonAddress.trim(),
      btcAddress: crypto.btcAddress.trim(),
      usdToToman,
    },
    zarinpalMerchantId,
    zarinpalMerchantHint: zarinpalMerchantId ? maskSecret(zarinpalMerchantId) : "",
    hasZarinpalMerchantId: Boolean(zarinpalMerchantId),
  };
}

/** Converts DB-backed RuntimePaymentSettings to the public-safe PaymentGatewayConfig shape. */
export function toPublicPaymentGatewayConfig(settings: RuntimePaymentSettings): PaymentGatewayConfig {
  return {
    bankGateway: {
      enabled: settings.bankGateway.enabled,
      name: settings.bankGateway.name,
      provider: settings.bankGateway.provider,
      merchantHint: settings.zarinpalMerchantHint || settings.bankGateway.merchantHint,
    },
    crypto: {
      enabled: settings.crypto.enabled,
      usdtTrc20Address: settings.crypto.usdtTrc20Address,
      tonAddress: settings.crypto.tonAddress,
      btcAddress: settings.crypto.btcAddress,
      noteFa: settings.crypto.noteFa,
      noteAr: settings.crypto.noteAr,
      noteEn: settings.crypto.noteEn,
    },
  };
}

export async function saveRuntimePaymentSettings(
  actorId: string,
  input: {
    bankGateway: StoredPaymentSettings["bankGateway"];
    crypto: StoredPaymentSettings["crypto"];
    zarinpalMerchantId?: string;
    clearZarinpalMerchantId?: boolean;
  },
): Promise<RuntimePaymentSettings> {
  const existing = await readSettingRow(PAYMENT_KEY);
  let encryptedSecret = existing?.encryptedSecret ?? null;
  if (input.clearZarinpalMerchantId) {
    encryptedSecret = null;
  } else if (typeof input.zarinpalMerchantId === "string" && input.zarinpalMerchantId.trim()) {
    encryptedSecret = encryptSecret(input.zarinpalMerchantId.trim());
  }

  const value: StoredPaymentSettings = {
    bankGateway: {
      enabled: Boolean(input.bankGateway.enabled),
      name: input.bankGateway.name.trim() || "درگاه بانکی شتاب",
      provider: input.bankGateway.provider === "custom" ? "custom" : "zarinpal",
      sandbox: Boolean(input.bankGateway.sandbox),
      merchantHint: input.bankGateway.merchantHint.trim(),
    },
    crypto: {
      enabled: Boolean(input.crypto.enabled),
      usdtTrc20Address: input.crypto.usdtTrc20Address.trim(),
      tonAddress: input.crypto.tonAddress.trim(),
      btcAddress: input.crypto.btcAddress.trim(),
      usdToToman: Math.max(1_000, Math.round(Number(input.crypto.usdToToman) || safeUsdToTomanFallback())),
      noteFa: input.crypto.noteFa.trim(),
      noteAr: input.crypto.noteAr.trim(),
      noteEn: input.crypto.noteEn.trim(),
    },
  };

  await db()
    .insert(schema.platformSettings)
    .values({
      key: PAYMENT_KEY,
      value: value as unknown as Record<string, unknown>,
      encryptedSecret,
      updatedBy: actorId,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: schema.platformSettings.key,
      set: {
        value: value as unknown as Record<string, unknown>,
        encryptedSecret,
        updatedBy: actorId,
        updatedAt: new Date(),
      },
    });

  return getRuntimePaymentSettings();
}

export async function getRuntimeHostingPrices(): Promise<HostingPlanPrices> {
  const row = await readSettingRow(HOSTING_KEY);
  const val = (row?.value ?? {}) as Partial<HostingPlanPrices>;
  const clean = (candidate: unknown, fallback: number) => {
    const n = Number(candidate);
    return Number.isSafeInteger(n) && n >= 10_000 ? n : fallback;
  };
  return {
    monthlyToman: clean(val.monthlyToman, DEFAULT_HOSTING_PLAN_PRICES.monthlyToman),
    quarterlyToman: clean(val.quarterlyToman, DEFAULT_HOSTING_PLAN_PRICES.quarterlyToman),
    semiannualToman: clean(val.semiannualToman, DEFAULT_HOSTING_PLAN_PRICES.semiannualToman),
    annualToman: clean(val.annualToman, DEFAULT_HOSTING_PLAN_PRICES.annualToman),
  };
}

export async function saveRuntimeHostingPrices(
  actorId: string,
  input: HostingPlanPrices,
): Promise<HostingPlanPrices> {
  const clean = (n: number, fallback: number) =>
    Number.isSafeInteger(Math.round(n)) && Math.round(n) >= 10_000 ? Math.round(n) : fallback;
  const value: HostingPlanPrices = {
    monthlyToman: clean(input.monthlyToman, DEFAULT_HOSTING_PLAN_PRICES.monthlyToman),
    quarterlyToman: clean(input.quarterlyToman, DEFAULT_HOSTING_PLAN_PRICES.quarterlyToman),
    semiannualToman: clean(input.semiannualToman, DEFAULT_HOSTING_PLAN_PRICES.semiannualToman),
    annualToman: clean(input.annualToman, DEFAULT_HOSTING_PLAN_PRICES.annualToman),
  };

  await db()
    .insert(schema.platformSettings)
    .values({
      key: HOSTING_KEY,
      value: value as unknown as Record<string, unknown>,
      updatedBy: actorId,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: schema.platformSettings.key,
      set: {
        value: value as unknown as Record<string, unknown>,
        updatedBy: actorId,
        updatedAt: new Date(),
      },
    });

  return value;
}

export async function getRuntimeUsdToToman(): Promise<number> {
  const paymentSettings = await getRuntimePaymentSettings();
  return paymentSettings.crypto.usdToToman;
}
