import type { PlanId } from "@/lib/db/schema";
import { getPlatformConfig } from "@/lib/platform/config";
import { PLANS, priceToman, type Plan } from "./plans";

export interface EffectivePlan extends Plan {
  /** Explicitly configured Toman price (0 for free or fallback to USD * exchange rate). */
  priceToman: number;
  /** Models explicitly permitted for this tier. */
  allowedModels: string[];
}

const ORDERED_PLAN_IDS: readonly PlanId[] = ["free", "plus", "pro", "max"] as const;

/**
 * Single authoritative merger of static `PLANS` defaults and Admin/Developer
 * dynamic overrides in `platform-config.json`.
 */
export function getEffectivePlan(planId: PlanId): EffectivePlan {
  const base = PLANS[planId];
  const dyn = getPlatformConfig().plans[planId];
  if (!dyn) {
    return {
      ...base,
      priceToman: 0,
      allowedModels: [],
    };
  }
  const windowTokens = Math.max(10_000, dyn.windowTokens);
  const weeklyTokens = Math.max(windowTokens, dyn.weeklyTokens);
  return {
    ...base,
    name: dyn.name?.trim() || base.name,
    windowTokens,
    weeklyTokens,
    maxProjects: dyn.maxProjects,
    monthlyCloudApkBuilds:
      dyn.monthlyCloudApkBuilds !== undefined ? dyn.monthlyCloudApkBuilds : base.monthlyCloudApkBuilds,
    priceUsd: Math.max(0, dyn.priceUsd),
    priceToman: Math.max(0, dyn.priceToman),
    allowedModels: Array.isArray(dyn.allowedModels) ? dyn.allowedModels : [],
  };
}

export function getAllEffectivePlans(): EffectivePlan[] {
  return ORDERED_PLAN_IDS.map(getEffectivePlan);
}

/**
 * Resolves the authoritative Toman price for a plan:
 * 1. Explicit `priceToman` configured by Admin/Developer (rounded to nearest 1,000 Toman)
 * 2. Fallback to `priceUsd * usdToToman` via `priceToman()` when exchange rate is configured
 * 3. `0` for free plans; `null` if neither Toman price nor exchange rate is available
 */
export function resolvePlanTomanPrice(
  plan: Pick<EffectivePlan, "priceUsd" | "priceToman"> & Plan,
  usdToToman: number,
): number | null {
  if (plan.priceToman > 0) {
    return Math.round(plan.priceToman / 1000) * 1000;
  }
  if (plan.priceUsd === 0) return 0;
  return priceToman(plan, usdToToman);
}
