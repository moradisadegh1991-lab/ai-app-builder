import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { AGENT_ROLES, type AgentRole } from "@/lib/agents/contracts";
import type { PlanId } from "@/lib/db/schema";

/** Primary platform developer account (always has Developer + Admin + Pro privileges). */
export const PRIMARY_DEVELOPER_EMAIL = "moradisadegh1991@gmail.com";

export type UserRole = "customer" | "admin" | "developer";

export const FEATURE_KEYS = [
  "byok",
  "agentModelSelection",
  "extraTokenPurchase",
  "manageUserQuotas",
  "managePlanPricing",
  "managePaymentGateways",
  "viewSupportTickets",
  "manageRoles",
] as const;

export type FeatureKey = (typeof FEATURE_KEYS)[number];

export interface DynamicPlanConfig {
  id: PlanId;
  name: string;
  windowTokens: number;
  weeklyTokens: number;
  maxProjects: number | null;
  priceToman: number;
  priceUsd: number;
  allowedModels: string[];
}

export interface UserQuotaOverride {
  windowTokens?: number;
  weeklyTokens?: number;
  bonusTokens: number;
}

export interface AgentPairChoice {
  primary: string;
  fallback: string;
}

export type UserAgentModelPrefs = Partial<Record<AgentRole, AgentPairChoice>>;

export interface PaymentGatewayConfig {
  bankGateway: {
    enabled: boolean;
    name: string;
    provider: "zarinpal" | "custom";
    merchantHint: string;
  };
  crypto: {
    enabled: boolean;
    usdtTrc20Address: string;
    tonAddress: string;
    btcAddress: string;
    noteFa: string;
    noteAr: string;
    noteEn: string;
  };
}

export interface CryptoPaymentRequest {
  id: string;
  userId: string;
  userEmail: string;
  kind: "plan" | "topup";
  plan?: PlanId;
  tokens?: number;
  amountUsd: number;
  amountToman: number;
  network: "USDT-TRC20" | "TON" | "BTC";
  txHash: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  reviewedAt?: string;
}

export interface SupportTicket {
  id: string;
  userId: string | null;
  email: string;
  stage: string;
  language: "fa" | "ar" | "en";
  message: string;
  status: "open" | "answered" | "closed";
  reply?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformConfig {
  /** Role assignments by lowercase email. */
  userRoles: Record<string, UserRole>;
  /** Developer-controlled feature access matrix per role. */
  rolePermissions: Record<UserRole, Record<FeatureKey, boolean>>;
  /** Dynamic plan limits, prices, and allowed models. */
  plans: Record<PlanId, DynamicPlanConfig>;
  /** Extra token top-up pricing (per 100,000 tokens). */
  extraTokenPricing: {
    tomanPer100k: number;
    usdPer100k: number;
  };
  /** Per-user quota overrides & purchased bonus tokens (keyed by userId). */
  userQuotas: Record<string, UserQuotaOverride>;
  /** Per-user primary & fallback model preferences per agent (keyed by userId). */
  userAgentPrefs: Record<string, UserAgentModelPrefs>;
  /** Payment gateway settings (Iranian bank + Crypto). */
  payments: PaymentGatewayConfig;
  /** Crypto payment verification queue. */
  cryptoOrders: CryptoPaymentRequest[];
  /** Support tickets from users. */
  supportTickets: SupportTicket[];
}

export const DEFAULT_ROLE_PERMISSIONS: Record<UserRole, Record<FeatureKey, boolean>> = {
  customer: {
    byok: true, // gated to plus/pro in runtime
    agentModelSelection: true, // gated to plus/pro in runtime
    extraTokenPurchase: true,
    manageUserQuotas: false,
    managePlanPricing: false,
    managePaymentGateways: false,
    viewSupportTickets: false,
    manageRoles: false,
  },
  admin: {
    byok: true,
    agentModelSelection: true,
    extraTokenPurchase: true,
    manageUserQuotas: true,
    managePlanPricing: true,
    managePaymentGateways: true,
    viewSupportTickets: true,
    manageRoles: false,
  },
  developer: {
    byok: true,
    agentModelSelection: true,
    extraTokenPurchase: true,
    manageUserQuotas: true,
    managePlanPricing: true,
    managePaymentGateways: true,
    viewSupportTickets: true,
    manageRoles: true,
  },
};

export const DEFAULT_DYNAMIC_PLANS: Record<PlanId, DynamicPlanConfig> = {
  free: {
    id: "free",
    name: "رایگان",
    windowTokens: 100_000,
    weeklyTokens: 300_000,
    maxProjects: 2,
    priceToman: 0,
    priceUsd: 0,
    allowedModels: ["Gemini-2.5-Flash", "gpt-5-mini", "claude-haiku-4-5"],
  },
  plus: {
    id: "plus",
    name: "پلاس",
    windowTokens: 150_000,
    weeklyTokens: 400_000,
    maxProjects: 10,
    priceToman: 1_500_000,
    priceUsd: 20,
    allowedModels: ["Gemini-2.5-Pro", "Kimi-K2.6", "Gemini-2.5-Flash", "gpt-5", "gpt-5-mini", "claude-sonnet-4-6"],
  },
  pro: {
    id: "pro",
    name: "حرفه‌ای",
    windowTokens: 600_000,
    weeklyTokens: 2_000_000,
    maxProjects: 50,
    priceToman: 6_500_000,
    priceUsd: 100,
    allowedModels: [
      "Gemini-2.5-Pro",
      "Kimi-K2.6",
      "gpt-5",
      "claude-opus-4-6",
      "claude-sonnet-4-6",
      "Gemini-2.5-Flash",
      "gpt-5-mini",
    ],
  },
  max: {
    id: "max",
    name: "مکس",
    windowTokens: 1_500_000,
    weeklyTokens: 5_000_000,
    maxProjects: null,
    priceToman: 13_000_000,
    priceUsd: 200,
    allowedModels: [
      "Gemini-2.5-Pro",
      "Kimi-K2.6",
      "gpt-5",
      "claude-opus-4-6",
      "claude-sonnet-4-6",
      "Gemini-2.5-Flash",
      "gpt-5-mini",
    ],
  },
};

export const DEFAULT_PAYMENTS: PaymentGatewayConfig = {
  bankGateway: {
    enabled: true,
    name: "درگاه بانکی زرین‌پال (شتاب)",
    provider: "zarinpal",
    merchantHint: "تنظیم‌شده از طریق ZARINPAL_MERCHANT_ID",
  },
  crypto: {
    enabled: true,
    usdtTrc20Address: "TExampleUSDTTRC20WalletAddressForIdea2App",
    tonAddress: "UQExampleTONWalletAddressForIdea2App",
    btcAddress: "",
    noteFa: "پس از واریز، شناسه تراکنش (TX Hash) را ثبت کنید تا سهمیه یا طرح شما پس از تأیید فعال شود.",
    noteAr: "بعد التحويل، أدخل معرف المعاملة (TX Hash) لتفعيل باقتك أو رصيدك فور التحقق.",
    noteEn: "After transferring, submit your transaction hash (TX Hash) to activate your plan or token pack.",
  },
};

export const DEFAULT_AGENT_PAIRS_BY_TIER: Record<"free" | "plus" | "pro", Record<AgentRole, AgentPairChoice>> = {
  free: {
    architect: { primary: "Gemini-2.5-Flash", fallback: "gpt-5-mini" },
    designer: { primary: "Gemini-2.5-Flash", fallback: "gpt-5-mini" },
    frontend: { primary: "gpt-5-mini", fallback: "Gemini-2.5-Flash" },
    backend: { primary: "gpt-5-mini", fallback: "Gemini-2.5-Flash" },
    reviewer: { primary: "Gemini-2.5-Flash", fallback: "claude-haiku-4-5" },
    debugger: { primary: "gpt-5-mini", fallback: "Gemini-2.5-Flash" },
  },
  plus: {
    architect: { primary: "Gemini-2.5-Pro", fallback: "gpt-5" },
    designer: { primary: "Gemini-2.5-Pro", fallback: "claude-sonnet-4-6" },
    frontend: { primary: "Kimi-K2.6", fallback: "claude-sonnet-4-6" },
    backend: { primary: "Kimi-K2.6", fallback: "gpt-5" },
    reviewer: { primary: "Gemini-2.5-Pro", fallback: "claude-sonnet-4-6" },
    debugger: { primary: "Kimi-K2.6", fallback: "gpt-5" },
  },
  pro: {
    architect: { primary: "Gemini-2.5-Pro", fallback: "claude-opus-4-6" },
    designer: { primary: "claude-opus-4-6", fallback: "Gemini-2.5-Pro" },
    frontend: { primary: "Kimi-K2.6", fallback: "claude-sonnet-4-6" },
    backend: { primary: "Kimi-K2.6", fallback: "gpt-5" },
    reviewer: { primary: "claude-opus-4-6", fallback: "Gemini-2.5-Pro" },
    debugger: { primary: "Kimi-K2.6", fallback: "claude-opus-4-6" },
  },
};

/** Estimated duration (seconds) and typical token footprint per agent stage. */
export const AGENT_STAGE_ESTIMATES: Record<
  AgentRole,
  { minSec: number; maxSec: number; minInput: number; maxInput: number; minOutput: number; maxOutput: number }
> = {
  architect: { minSec: 12, maxSec: 28, minInput: 6_000, maxInput: 14_000, minOutput: 2_000, maxOutput: 4_500 },
  designer: { minSec: 10, maxSec: 24, minInput: 5_000, maxInput: 12_000, minOutput: 1_800, maxOutput: 4_000 },
  frontend: { minSec: 25, maxSec: 65, minInput: 10_000, maxInput: 24_000, minOutput: 4_500, maxOutput: 11_000 },
  backend: { minSec: 20, maxSec: 50, minInput: 8_000, maxInput: 18_000, minOutput: 3_500, maxOutput: 8_500 },
  reviewer: { minSec: 12, maxSec: 30, minInput: 10_000, maxInput: 22_000, minOutput: 1_500, maxOutput: 3_500 },
  debugger: { minSec: 15, maxSec: 40, minInput: 8_000, maxInput: 20_000, minOutput: 2_500, maxOutput: 6_500 },
};

/** Reference Toman per 1M tokens (input / output) for quick min-max estimation. */
export const MODEL_ESTIMATE_RATES_TOMAN: Record<string, { input: number; output: number }> = {
  "Gemini-2.5-Pro": { input: 250_000, output: 1_500_000 },
  "Gemini-2.5-Flash": { input: 35_000, output: 180_000 },
  "Kimi-K2.6": { input: 110_000, output: 480_000 },
  "gpt-5": { input: 220_000, output: 1_100_000 },
  "gpt-5-mini": { input: 40_000, output: 160_000 },
  "claude-opus-4-6": { input: 450_000, output: 2_250_000 },
  "claude-sonnet-4-6": { input: 240_000, output: 1_200_000 },
  "claude-haiku-4-5": { input: 65_000, output: 320_000 },
};

export function estimateStageAndProject(
  pairs: Record<AgentRole, AgentPairChoice>,
  includeBackend = true,
) {
  const activeRoles: AgentRole[] = includeBackend
    ? [...AGENT_ROLES]
    : AGENT_ROLES.filter((r) => r !== "backend");

  let totalMinSec = 0;
  let totalMaxSec = 0;
  let totalMinToman = 0;
  let totalMaxToman = 0;

  const stages = activeRoles.map((role) => {
    const est = AGENT_STAGE_ESTIMATES[role];
    const pair = pairs[role];
    const pRate = MODEL_ESTIMATE_RATES_TOMAN[pair.primary] ?? { input: 180_000, output: 850_000 };
    const fRate = MODEL_ESTIMATE_RATES_TOMAN[pair.fallback] ?? pRate;

    const pMin = Math.ceil((est.minInput * pRate.input + est.minOutput * pRate.output) / 1_000_000);
    const pMax = Math.ceil((est.maxInput * pRate.input + est.maxOutput * pRate.output) / 1_000_000);
    const fMin = Math.ceil((est.minInput * fRate.input + est.minOutput * fRate.output) / 1_000_000);
    const fMax = Math.ceil((est.maxInput * fRate.input + est.maxOutput * fRate.output) / 1_000_000);

    const minToman = Math.min(pMin, fMin);
    const maxToman = Math.max(pMax, fMax);

    totalMinSec += est.minSec;
    totalMaxSec += est.maxSec;
    totalMinToman += minToman;
    totalMaxToman += maxToman;

    return {
      role,
      primary: pair.primary,
      fallback: pair.fallback,
      minSec: est.minSec,
      maxSec: est.maxSec,
      minToman,
      maxToman,
    };
  });

  return {
    stages,
    totalMinSec,
    totalMaxSec,
    totalMinToman,
    totalMaxToman,
  };
}

const DATA_DIR = path.join(process.cwd(), ".data");
const CONFIG_FILE = path.join(DATA_DIR, "platform-config.json");

let cachedConfig: PlatformConfig | null = null;

function defaultPlatformConfig(): PlatformConfig {
  return {
    userRoles: {
      [PRIMARY_DEVELOPER_EMAIL]: "developer",
    },
    rolePermissions: structuredClone(DEFAULT_ROLE_PERMISSIONS),
    plans: structuredClone(DEFAULT_DYNAMIC_PLANS),
    extraTokenPricing: {
      tomanPer100k: 180_000,
      usdPer100k: 2.5,
    },
    userQuotas: {},
    userAgentPrefs: {},
    payments: structuredClone(DEFAULT_PAYMENTS),
    cryptoOrders: [],
    supportTickets: [],
  };
}

export function getPlatformConfig(): PlatformConfig {
  if (cachedConfig) return cachedConfig;
  const fallback = defaultPlatformConfig();
  try {
    if (!existsSync(CONFIG_FILE)) {
      cachedConfig = fallback;
      return cachedConfig;
    }
    const raw = JSON.parse(readFileSync(CONFIG_FILE, "utf8")) as Partial<PlatformConfig>;
    cachedConfig = {
      userRoles: { ...fallback.userRoles, ...(raw.userRoles ?? {}), [PRIMARY_DEVELOPER_EMAIL]: "developer" },
      rolePermissions: {
        customer: { ...fallback.rolePermissions.customer, ...(raw.rolePermissions?.customer ?? {}) },
        admin: { ...fallback.rolePermissions.admin, ...(raw.rolePermissions?.admin ?? {}) },
        developer: { ...fallback.rolePermissions.developer, ...(raw.rolePermissions?.developer ?? {}) },
      },
      plans: {
        free: { ...fallback.plans.free, ...(raw.plans?.free ?? {}) },
        plus: { ...fallback.plans.plus, ...(raw.plans?.plus ?? {}) },
        pro: { ...fallback.plans.pro, ...(raw.plans?.pro ?? {}) },
        max: { ...fallback.plans.max, ...(raw.plans?.max ?? {}) },
      },
      extraTokenPricing: { ...fallback.extraTokenPricing, ...(raw.extraTokenPricing ?? {}) },
      userQuotas: raw.userQuotas ?? {},
      userAgentPrefs: raw.userAgentPrefs ?? {},
      payments: {
        bankGateway: { ...fallback.payments.bankGateway, ...(raw.payments?.bankGateway ?? {}) },
        crypto: { ...fallback.payments.crypto, ...(raw.payments?.crypto ?? {}) },
      },
      cryptoOrders: Array.isArray(raw.cryptoOrders) ? raw.cryptoOrders : [],
      supportTickets: Array.isArray(raw.supportTickets) ? raw.supportTickets : [],
    };
    return cachedConfig;
  } catch {
    cachedConfig = fallback;
    return cachedConfig;
  }
}

export function savePlatformConfig(next: PlatformConfig): PlatformConfig {
  next.userRoles[PRIMARY_DEVELOPER_EMAIL] = "developer";
  cachedConfig = next;
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(CONFIG_FILE, JSON.stringify(next, null, 2), "utf8");
  } catch {
    // Keep in-memory state in read-only environments.
  }
  return next;
}

export function clearPlatformConfigCache() {
  cachedConfig = null;
}

export function resolveUserRole(email: string | null | undefined, userId?: string): UserRole {
  const normalized = (email ?? "").trim().toLowerCase();
  if (normalized === PRIMARY_DEVELOPER_EMAIL) return "developer";
  const cfg = getPlatformConfig();
  if (normalized && cfg.userRoles[normalized]) return cfg.userRoles[normalized]!;
  // Respect legacy PRICING_ADMIN_USER_IDS env allowlist as admin.
  if (userId) {
    const raw = process.env.PRICING_ADMIN_USER_IDS;
    if (raw && raw.split(",").map((x) => x.trim().toLowerCase()).includes(userId.toLowerCase())) {
      return "admin";
    }
  }
  return "customer";
}

export function isDeveloperAccount(email: string | null | undefined): boolean {
  return resolveUserRole(email) === "developer";
}

export function isAdminOrDeveloper(email: string | null | undefined, userId?: string): boolean {
  const role = resolveUserRole(email, userId);
  return role === "admin" || role === "developer";
}

export function hasFeatureAccess(email: string | null | undefined, feature: FeatureKey, userId?: string): boolean {
  const role = resolveUserRole(email, userId);
  if (role === "developer") return true;
  return Boolean(getPlatformConfig().rolePermissions[role]?.[feature]);
}

export function getUserQuotaOverride(userId: string): UserQuotaOverride {
  const entry = getPlatformConfig().userQuotas[userId];
  return entry ? { ...entry } : { bonusTokens: 0 };
}

export function getEffectiveUserAgentPairs(
  userId: string,
  planTier: "free" | "plus" | "pro",
): Record<AgentRole, AgentPairChoice> {
  const defaults = DEFAULT_AGENT_PAIRS_BY_TIER[planTier];
  const saved = getPlatformConfig().userAgentPrefs[userId] ?? {};
  const result = {} as Record<AgentRole, AgentPairChoice>;
  for (const role of AGENT_ROLES) {
    result[role] = saved[role] ?? defaults[role];
  }
  return result;
}

export const pricingCalculatorSchema = z.object({
  fixedMonthlyCostToman: z.number().min(0),
  expectedPayingUsers: z.number().int().min(1),
  aiCostPerMillionToman: z.number().min(1000),
  usdToToman: z.number().min(10_000),
  targetProfitMarginPct: z.number().min(5).max(300),
  plusAvgTokensPerMonth: z.number().min(50_000).default(1_000_000),
  proAvgTokensPerMonth: z.number().min(100_000).default(5_000_000),
});

export function calculateRecommendedPrices(input: z.infer<typeof pricingCalculatorSchema>) {
  const v = pricingCalculatorSchema.parse(input);
  const fixedPerUser = v.fixedMonthlyCostToman / v.expectedPayingUsers;
  const marginMultiplier = 1 + v.targetProfitMarginPct / 100;

  const plusRaw = (fixedPerUser + (v.plusAvgTokensPerMonth / 1_000_000) * v.aiCostPerMillionToman) * marginMultiplier;
  const proRaw = (fixedPerUser * 1.5 + (v.proAvgTokensPerMonth / 1_000_000) * v.aiCostPerMillionToman) * marginMultiplier;
  const extra100kRaw = (0.1 * v.aiCostPerMillionToman) * (marginMultiplier * 1.15);

  const roundThousand = (n: number) => Math.max(10_000, Math.round(n / 10_000) * 10_000);
  const plusToman = roundThousand(plusRaw);
  const proToman = roundThousand(proRaw);
  const extra100kToman = roundThousand(extra100kRaw);

  return {
    plusToman,
    plusUsd: Math.max(5, Math.round(plusToman / v.usdToToman)),
    proToman,
    proUsd: Math.max(15, Math.round(proToman / v.usdToToman)),
    extra100kToman,
    extra100kUsd: Math.max(1, Number((extra100kToman / v.usdToToman).toFixed(2))),
  };
}
