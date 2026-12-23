import { eq } from "drizzle-orm";
import { db, schema } from "../db";
import { env } from "../env";
import { DEFAULT_MARKET_USD_TO_TOMAN } from "../billing/exchange-rate";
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
  return fromEnv >= 10_000 ? fromEnv : DEFAULT_MARKET_USD_TO_TOMAN;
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

// ---------- Multi-Gateway & AI Provider Runtime Secrets (AES-256-GCM Encrypted) ----------

const MULTI_GATEWAY_KEY = "multi_gateway_secrets";
const AI_GATEWAY_KEYS = "ai_gateway_keys";
const STORAGE_PREVIEW_KEYS = "storage_preview_settings";
const CACHE_TTL_MS = 15_000;

export type RuntimeSecretSource = "db" | "env" | "none";

export interface RuntimeMultiGatewaySettings {
  zibal: {
    enabled: boolean;
    sandbox: boolean;
    merchantId: string;
    hasMerchantId: boolean;
    merchantIdMasked: string;
    source: RuntimeSecretSource;
  };
  zarinpal: {
    enabled: boolean;
    sandbox: boolean;
    merchantId: string;
    hasMerchantId: boolean;
    merchantIdMasked: string;
    source: RuntimeSecretSource;
  };
  oxapay: {
    enabled: boolean;
    usdToToman: number;
    merchantApiKey: string;
    hasMerchantApiKey: boolean;
    merchantApiKeyMasked: string;
    source: RuntimeSecretSource;
  };
}

export type RuntimeAiGatewayKind = "litellm" | "arvan" | "direct";

export interface RuntimeAiGatewaySettings {
  gatewayKind: RuntimeAiGatewayKind;
  gatewayBaseUrl: string;
  gatewayApiKey: string;
  hasGatewayApiKey: boolean;
  gatewayApiKeyMasked: string;
  fastModel: string;
  standardModel: string;
  premiumModel: string;
  avalaiApiKey: string;
  hasAvalaiApiKey: boolean;
  avalaiApiKeyMasked: string;
  openrouterApiKey: string;
  hasOpenrouterApiKey: boolean;
  openrouterApiKeyMasked: string;
  openaiApiKey: string;
  hasOpenaiApiKey: boolean;
  openaiApiKeyMasked: string;
  anthropicApiKey: string;
  hasAnthropicApiKey: boolean;
  anthropicApiKeyMasked: string;
  geminiApiKey: string;
  hasGeminiApiKey: boolean;
  geminiApiKeyMasked: string;
}

export interface RuntimeStoragePreviewSettings {
  s3Endpoint: string;
  s3Region: string;
  s3Bucket: string;
  s3PublicBaseUrl: string;
  s3AccessKeyId: string;
  hasS3AccessKeyId: boolean;
  s3AccessKeyIdMasked: string;
  s3SecretAccessKey: string;
  hasS3SecretAccessKey: boolean;
  s3SecretAccessKeyMasked: string;
  s3Source: RuntimeSecretSource;
  sandpackBundlerUrl: string;
}

let cachedMultiGateway: { expiresAt: number; value: RuntimeMultiGatewaySettings } | null = null;
let cachedAiGateway: { expiresAt: number; value: RuntimeAiGatewaySettings } | null = null;
let cachedStoragePreview: { expiresAt: number; value: RuntimeStoragePreviewSettings } | null = null;

export function clearRuntimeKeyCaches() {
  cachedMultiGateway = null;
  cachedAiGateway = null;
  cachedStoragePreview = null;
}

function decryptSecretMap(envelope: string | null | undefined): Record<string, string> {
  if (!envelope) return {};
  try {
    const parsed = JSON.parse(decryptSecret(envelope)) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "string" && v.trim()) out[k] = v.trim();
    }
    return out;
  } catch {
    return {};
  }
}

function encryptSecretMap(map: Record<string, string>): string | null {
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(map)) {
    if (v && v.trim()) clean[k] = v.trim();
  }
  return Object.keys(clean).length > 0 ? encryptSecret(JSON.stringify(clean)) : null;
}

function resolveSecret(dbVal: string | undefined, envVal: string | undefined): {
  value: string;
  hasValue: boolean;
  masked: string;
  source: RuntimeSecretSource;
} {
  const fromDb = (dbVal ?? "").trim();
  if (fromDb) {
    return { value: fromDb, hasValue: true, masked: maskSecret(fromDb), source: "db" };
  }
  const fromEnv = (envVal ?? "").trim();
  if (fromEnv) {
    return { value: fromEnv, hasValue: true, masked: maskSecret(fromEnv), source: "env" };
  }
  return { value: "", hasValue: false, masked: "", source: "none" };
}

export async function getRuntimeMultiGatewaySettings(bypassCache = false): Promise<RuntimeMultiGatewaySettings> {
  if (!bypassCache && cachedMultiGateway && cachedMultiGateway.expiresAt > Date.now()) {
    return cachedMultiGateway.value;
  }
  const [row, legacyPayment] = await Promise.all([
    readSettingRow(MULTI_GATEWAY_KEY),
    getRuntimePaymentSettings(),
  ]);
  const val = (row?.value ?? {}) as {
    zibal?: { enabled?: boolean; sandbox?: boolean };
    zarinpal?: { enabled?: boolean; sandbox?: boolean };
    oxapay?: { enabled?: boolean; usdToToman?: number };
  };
  const secrets = decryptSecretMap(row?.encryptedSecret);

  const zibalSandbox = val.zibal?.sandbox ?? env.zibalSandbox();
  const zibalSecret = resolveSecret(
    secrets.zibalMerchantId,
    env.zibalMerchantId() ?? (zibalSandbox ? "zibal" : undefined),
  );
  const zibalEnabled = val.zibal?.enabled ?? zibalSecret.hasValue;

  const zarinpalSandbox = val.zarinpal?.sandbox ?? legacyPayment.bankGateway.sandbox ?? env.zarinpalSandbox();
  const zarinpalSecret = resolveSecret(
    secrets.zarinpalMerchantId || legacyPayment.zarinpalMerchantId,
    env.zarinpalMerchantId(),
  );
  const zarinpalEnabled = val.zarinpal?.enabled ?? (legacyPayment.bankGateway.enabled && zarinpalSecret.hasValue);

  const oxapaySecret = resolveSecret(secrets.oxapayMerchantApiKey, env.oxapayMerchantApiKey());
  const oxapayEnabled = val.oxapay?.enabled ?? oxapaySecret.hasValue;
  const usdToToman =
    Number.isFinite(Number(val.oxapay?.usdToToman)) && Number(val.oxapay?.usdToToman) >= 10_000
      ? Math.round(Number(val.oxapay?.usdToToman))
      : legacyPayment.crypto.usdToToman;

  const result: RuntimeMultiGatewaySettings = {
    zibal: {
      enabled: Boolean(zibalEnabled),
      sandbox: Boolean(zibalSandbox),
      merchantId: zibalSecret.value,
      hasMerchantId: zibalSecret.hasValue,
      merchantIdMasked: zibalSecret.masked,
      source: zibalSecret.source,
    },
    zarinpal: {
      enabled: Boolean(zarinpalEnabled),
      sandbox: Boolean(zarinpalSandbox),
      merchantId: zarinpalSecret.value,
      hasMerchantId: zarinpalSecret.hasValue,
      merchantIdMasked: zarinpalSecret.masked,
      source: zarinpalSecret.source,
    },
    oxapay: {
      enabled: Boolean(oxapayEnabled),
      usdToToman,
      merchantApiKey: oxapaySecret.value,
      hasMerchantApiKey: oxapaySecret.hasValue,
      merchantApiKeyMasked: oxapaySecret.masked,
      source: oxapaySecret.source,
    },
  };
  cachedMultiGateway = { expiresAt: Date.now() + CACHE_TTL_MS, value: result };
  return result;
}

export async function saveRuntimeMultiGatewaySettings(
  actorId: string,
  input: {
    zibal: { enabled: boolean; sandbox: boolean; merchantId?: string; clearMerchantId?: boolean };
    zarinpal: { enabled: boolean; sandbox: boolean; merchantId?: string; clearMerchantId?: boolean };
    oxapay: { enabled: boolean; usdToToman: number; merchantApiKey?: string; clearMerchantApiKey?: boolean };
  },
): Promise<RuntimeMultiGatewaySettings> {
  const existing = await readSettingRow(MULTI_GATEWAY_KEY);
  const secrets = decryptSecretMap(existing?.encryptedSecret);

  if (input.zibal.clearMerchantId) delete secrets.zibalMerchantId;
  else if (input.zibal.merchantId?.trim()) secrets.zibalMerchantId = input.zibal.merchantId.trim();

  if (input.zarinpal.clearMerchantId) delete secrets.zarinpalMerchantId;
  else if (input.zarinpal.merchantId?.trim()) secrets.zarinpalMerchantId = input.zarinpal.merchantId.trim();

  if (input.oxapay.clearMerchantApiKey) delete secrets.oxapayMerchantApiKey;
  else if (input.oxapay.merchantApiKey?.trim()) secrets.oxapayMerchantApiKey = input.oxapay.merchantApiKey.trim();

  const value = {
    zibal: { enabled: Boolean(input.zibal.enabled), sandbox: Boolean(input.zibal.sandbox) },
    zarinpal: { enabled: Boolean(input.zarinpal.enabled), sandbox: Boolean(input.zarinpal.sandbox) },
    oxapay: {
      enabled: Boolean(input.oxapay.enabled),
      usdToToman: Math.max(10_000, Math.round(Number(input.oxapay.usdToToman) || safeUsdToTomanFallback())),
    },
  };

  await db()
    .insert(schema.platformSettings)
    .values({
      key: MULTI_GATEWAY_KEY,
      value,
      encryptedSecret: encryptSecretMap(secrets),
      updatedBy: actorId,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: schema.platformSettings.key,
      set: {
        value,
        encryptedSecret: encryptSecretMap(secrets),
        updatedBy: actorId,
        updatedAt: new Date(),
      },
    });

  clearRuntimeKeyCaches();
  return getRuntimeMultiGatewaySettings(true);
}

function defaultAiGatewayKind(): RuntimeAiGatewayKind {
  const raw = (process.env.AI_GATEWAY_KIND ?? "").trim().toLowerCase();
  if (raw === "arvan") return "arvan";
  if (raw === "litellm") return "litellm";
  return env.litellmBaseUrl() ? "litellm" : "direct";
}

export async function getRuntimeAiGatewaySettings(bypassCache = false): Promise<RuntimeAiGatewaySettings> {
  if (!bypassCache && cachedAiGateway && cachedAiGateway.expiresAt > Date.now()) {
    return cachedAiGateway.value;
  }
  const row = await readSettingRow(AI_GATEWAY_KEYS);
  const val = (row?.value ?? {}) as {
    gatewayKind?: RuntimeAiGatewayKind;
    gatewayBaseUrl?: string;
    fastModel?: string;
    standardModel?: string;
    premiumModel?: string;
  };
  const secrets = decryptSecretMap(row?.encryptedSecret);

  const gatewayKind: RuntimeAiGatewayKind =
    val.gatewayKind === "litellm" || val.gatewayKind === "arvan" || val.gatewayKind === "direct"
      ? val.gatewayKind
      : defaultAiGatewayKind();

  const gatewayBaseUrl =
    (val.gatewayBaseUrl ?? "").trim() ||
    (gatewayKind === "litellm" ? (env.litellmBaseUrl() ?? env.aiGatewayBaseUrl() ?? "") : (env.aiGatewayBaseUrl() ?? ""));

  const gatewayKey = resolveSecret(secrets.gatewayApiKey, env.litellmApiKey() ?? env.aiGatewayKey());
  const avalaiKey = resolveSecret(secrets.avalaiApiKey, env.avalaiApiKey());
  const openrouterKey = resolveSecret(secrets.openrouterApiKey, process.env.OPENROUTER_API_KEY);
  const openaiKey = resolveSecret(secrets.openaiApiKey, env.openaiKey());
  const anthropicKey = resolveSecret(secrets.anthropicApiKey, env.anthropicKey());
  const geminiKey = resolveSecret(secrets.geminiApiKey, env.geminiKey());

  const result: RuntimeAiGatewaySettings = {
    gatewayKind,
    gatewayBaseUrl,
    gatewayApiKey: gatewayKey.value,
    hasGatewayApiKey: gatewayKey.hasValue,
    gatewayApiKeyMasked: gatewayKey.masked,
    fastModel: (val.fastModel ?? "").trim() || "tier-fast",
    standardModel: (val.standardModel ?? "").trim() || "tier-standard",
    premiumModel: (val.premiumModel ?? "").trim() || "tier-premium",
    avalaiApiKey: avalaiKey.value,
    hasAvalaiApiKey: avalaiKey.hasValue,
    avalaiApiKeyMasked: avalaiKey.masked,
    openrouterApiKey: openrouterKey.value,
    hasOpenrouterApiKey: openrouterKey.hasValue,
    openrouterApiKeyMasked: openrouterKey.masked,
    openaiApiKey: openaiKey.value,
    hasOpenaiApiKey: openaiKey.hasValue,
    openaiApiKeyMasked: openaiKey.masked,
    anthropicApiKey: anthropicKey.value,
    hasAnthropicApiKey: anthropicKey.hasValue,
    anthropicApiKeyMasked: anthropicKey.masked,
    geminiApiKey: geminiKey.value,
    hasGeminiApiKey: geminiKey.hasValue,
    geminiApiKeyMasked: geminiKey.masked,
  };
  cachedAiGateway = { expiresAt: Date.now() + CACHE_TTL_MS, value: result };
  return result;
}

export async function saveRuntimeAiGatewaySettings(
  actorId: string,
  input: {
    gatewayKind: RuntimeAiGatewayKind;
    gatewayBaseUrl: string;
    gatewayApiKey?: string;
    clearGatewayApiKey?: boolean;
    fastModel: string;
    standardModel: string;
    premiumModel: string;
    avalaiApiKey?: string;
    clearAvalaiApiKey?: boolean;
    openrouterApiKey?: string;
    clearOpenrouterApiKey?: boolean;
    openaiApiKey?: string;
    clearOpenaiApiKey?: boolean;
    anthropicApiKey?: string;
    clearAnthropicApiKey?: boolean;
    geminiApiKey?: string;
    clearGeminiApiKey?: boolean;
  },
): Promise<RuntimeAiGatewaySettings> {
  const existing = await readSettingRow(AI_GATEWAY_KEYS);
  const secrets = decryptSecretMap(existing?.encryptedSecret);

  const applyKey = (field: string, val?: string, clear?: boolean) => {
    if (clear) delete secrets[field];
    else if (val?.trim()) secrets[field] = val.trim();
  };

  applyKey("gatewayApiKey", input.gatewayApiKey, input.clearGatewayApiKey);
  applyKey("avalaiApiKey", input.avalaiApiKey, input.clearAvalaiApiKey);
  applyKey("openrouterApiKey", input.openrouterApiKey, input.clearOpenrouterApiKey);
  applyKey("openaiApiKey", input.openaiApiKey, input.clearOpenaiApiKey);
  applyKey("anthropicApiKey", input.anthropicApiKey, input.clearAnthropicApiKey);
  applyKey("geminiApiKey", input.geminiApiKey, input.clearGeminiApiKey);

  const value = {
    gatewayKind: input.gatewayKind,
    gatewayBaseUrl: input.gatewayBaseUrl.trim().replace(/\/+$/, ""),
    fastModel: input.fastModel.trim() || "tier-fast",
    standardModel: input.standardModel.trim() || "tier-standard",
    premiumModel: input.premiumModel.trim() || "tier-premium",
  };

  await db()
    .insert(schema.platformSettings)
    .values({
      key: AI_GATEWAY_KEYS,
      value,
      encryptedSecret: encryptSecretMap(secrets),
      updatedBy: actorId,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: schema.platformSettings.key,
      set: {
        value,
        encryptedSecret: encryptSecretMap(secrets),
        updatedBy: actorId,
        updatedAt: new Date(),
      },
    });

  clearRuntimeKeyCaches();
  return getRuntimeAiGatewaySettings(true);
}

export async function getRuntimeStoragePreviewSettings(
  bypassCache = false,
): Promise<RuntimeStoragePreviewSettings> {
  if (!bypassCache && cachedStoragePreview && cachedStoragePreview.expiresAt > Date.now()) {
    return cachedStoragePreview.value;
  }

  const row = await readSettingRow(STORAGE_PREVIEW_KEYS).catch(() => null);
  const raw = (row?.value ?? {}) as Record<string, unknown>;
  const secrets = decryptSecretMap(row?.encryptedSecret);

  const s3Access = resolveSecret(secrets.s3AccessKeyId, env.s3AccessKeyId());
  const s3Secret = resolveSecret(secrets.s3SecretAccessKey, env.s3SecretAccessKey());

  const s3Endpoint = (
    typeof raw.s3Endpoint === "string" && raw.s3Endpoint.trim()
      ? raw.s3Endpoint.trim()
      : (env.s3Endpoint() ?? "")
  ).replace(/\/+$/, "");

  const s3Region =
    typeof raw.s3Region === "string" && raw.s3Region.trim()
      ? raw.s3Region.trim()
      : env.s3Region();

  const s3Bucket =
    typeof raw.s3Bucket === "string" && raw.s3Bucket.trim()
      ? raw.s3Bucket.trim()
      : (env.s3Bucket() ?? "");

  const s3PublicBaseUrl = (
    typeof raw.s3PublicBaseUrl === "string" && raw.s3PublicBaseUrl.trim()
      ? raw.s3PublicBaseUrl.trim()
      : (env.s3PublicBaseUrl() ?? "")
  ).replace(/\/+$/, "");

  const sandpackBundlerUrl = (
    typeof raw.sandpackBundlerUrl === "string" && raw.sandpackBundlerUrl.trim()
      ? raw.sandpackBundlerUrl.trim()
      : env.sandpackBundlerUrl()
  ).replace(/\/+$/, "");

  const s3Source: RuntimeSecretSource =
    s3Access.source === "db" || s3Secret.source === "db"
      ? "db"
      : s3Access.source === "env" || s3Secret.source === "env"
        ? "env"
        : "none";

  const result: RuntimeStoragePreviewSettings = {
    s3Endpoint,
    s3Region,
    s3Bucket,
    s3PublicBaseUrl,
    s3AccessKeyId: s3Access.value,
    hasS3AccessKeyId: s3Access.hasValue,
    s3AccessKeyIdMasked: s3Access.masked,
    s3SecretAccessKey: s3Secret.value,
    hasS3SecretAccessKey: s3Secret.hasValue,
    s3SecretAccessKeyMasked: s3Secret.masked,
    s3Source,
    sandpackBundlerUrl,
  };

  cachedStoragePreview = { expiresAt: Date.now() + CACHE_TTL_MS, value: result };
  return result;
}

export async function saveRuntimeStoragePreviewSettings(
  actorId: string,
  input: {
    s3Endpoint: string;
    s3Region: string;
    s3Bucket: string;
    s3PublicBaseUrl: string;
    s3AccessKeyId?: string;
    clearS3AccessKeyId?: boolean;
    s3SecretAccessKey?: string;
    clearS3SecretAccessKey?: boolean;
    sandpackBundlerUrl: string;
  },
): Promise<RuntimeStoragePreviewSettings> {
  const existing = await readSettingRow(STORAGE_PREVIEW_KEYS);
  const secrets = decryptSecretMap(existing?.encryptedSecret);

  if (input.clearS3AccessKeyId) delete secrets.s3AccessKeyId;
  else if (input.s3AccessKeyId?.trim()) secrets.s3AccessKeyId = input.s3AccessKeyId.trim();

  if (input.clearS3SecretAccessKey) delete secrets.s3SecretAccessKey;
  else if (input.s3SecretAccessKey?.trim()) secrets.s3SecretAccessKey = input.s3SecretAccessKey.trim();

  const value = {
    s3Endpoint: input.s3Endpoint.trim().replace(/\/+$/, ""),
    s3Region: input.s3Region.trim() || "ir-thr-at1",
    s3Bucket: input.s3Bucket.trim(),
    s3PublicBaseUrl: input.s3PublicBaseUrl.trim().replace(/\/+$/, ""),
    sandpackBundlerUrl: input.sandpackBundlerUrl.trim().replace(/\/+$/, ""),
  };

  await db()
    .insert(schema.platformSettings)
    .values({
      key: STORAGE_PREVIEW_KEYS,
      value,
      encryptedSecret: encryptSecretMap(secrets),
      updatedBy: actorId,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: schema.platformSettings.key,
      set: {
        value,
        encryptedSecret: encryptSecretMap(secrets),
        updatedBy: actorId,
        updatedAt: new Date(),
      },
    });

  clearRuntimeKeyCaches();
  return getRuntimeStoragePreviewSettings(true);
}
