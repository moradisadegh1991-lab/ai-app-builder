import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { AGENT_ROLES, type AgentRole } from "@/lib/agents/contracts";
import { isDeveloperEmail } from "./developer";
import {
  DEFAULT_AGENT_PAIRS_BY_TIER,
  DEFAULT_DYNAMIC_PLANS,
  DEFAULT_PAYMENTS,
  DEFAULT_ROLE_PERMISSIONS,
  PRIMARY_DEVELOPER_EMAIL,
  type AgentPairChoice,
  type FeatureKey,
  type PlatformConfig,
  type UserQuotaOverride,
  type UserRole,
} from "./shared";

export * from "./shared";

function resolveConfigFile(): string {
  const override = process.env.PLATFORM_CONFIG_PATH?.trim();
  if (override) return override;
  return path.join(/*turbopackIgnore: true*/ process.cwd(), ".data", "platform-config.json");
}

let cachedConfig: PlatformConfig | null = null;
let cachedConfigPath: string | null = null;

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
  const configFile = resolveConfigFile();
  if (cachedConfig && cachedConfigPath === configFile) return cachedConfig;
  const fallback = defaultPlatformConfig();
  try {
    if (!existsSync(/*turbopackIgnore: true*/ configFile)) {
      cachedConfig = fallback;
      cachedConfigPath = configFile;
      return cachedConfig;
    }
    const raw = JSON.parse(readFileSync(/*turbopackIgnore: true*/ configFile, "utf8")) as Partial<PlatformConfig>;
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
    cachedConfigPath = configFile;
    return cachedConfig;
  } catch {
    cachedConfig = fallback;
    cachedConfigPath = configFile;
    return cachedConfig;
  }
}

export function savePlatformConfig(next: PlatformConfig): PlatformConfig {
  const configFile = resolveConfigFile();
  next.userRoles[PRIMARY_DEVELOPER_EMAIL] = "developer";
  cachedConfig = next;
  cachedConfigPath = configFile;
  try {
    mkdirSync(/*turbopackIgnore: true*/ path.dirname(configFile), { recursive: true });
    const tmpFile = `${configFile}.${process.pid}.${Date.now()}.tmp`;
    writeFileSync(/*turbopackIgnore: true*/ tmpFile, JSON.stringify(next, null, 2), "utf8");
    renameSync(/*turbopackIgnore: true*/ tmpFile, /*turbopackIgnore: true*/ configFile);
  } catch {
    // Keep in-memory state in read-only environments.
  }
  return next;
}

export function clearPlatformConfigCache() {
  cachedConfig = null;
  cachedConfigPath = null;
}

export function resolveUserRole(email: string | null | undefined, userId?: string): UserRole {
  const normalized = (email ?? "").trim().toLowerCase();
  if (isDeveloperEmail(normalized)) return "developer";
  const cfg = getPlatformConfig();
  const panelRole = normalized ? cfg.userRoles[normalized] : undefined;
  // Panel labels alone never grant developer status; only authoritative server config does.
  if (panelRole && panelRole !== "developer") return panelRole;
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
  return isDeveloperEmail(email);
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
