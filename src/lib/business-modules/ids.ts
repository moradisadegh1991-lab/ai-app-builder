export const BUSINESS_MODULE_IDS = [
  "telegram-bale-alerts",
  "payment-gateway",
  "otp-admin",
  "seo-pack",
] as const;

export type BusinessModuleId = (typeof BUSINESS_MODULE_IDS)[number];

const MODULE_ID_SET = new Set<string>(BUSINESS_MODULE_IDS);

export function isBusinessModuleId(value: unknown): value is BusinessModuleId {
  return typeof value === "string" && MODULE_ID_SET.has(value);
}

export function normalizeBusinessModules(value: unknown): BusinessModuleId[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<BusinessModuleId>();
  for (const item of value) {
    if (isBusinessModuleId(item)) seen.add(item);
  }
  return [...seen];
}
