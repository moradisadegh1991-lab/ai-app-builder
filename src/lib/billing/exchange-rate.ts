import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { env } from "@/lib/env";

/**
 * Single Source of Truth for USD/USDT <-> Toman exchange rate.
 * Replaces legacy 65,000 Toman fallback with realistic market rate (default 290,000 Toman)
 * plus a configurable safety margin (`FX_SAFETY_MARGIN_PERCENT`, default 3%).
 */
export const DEFAULT_MARKET_USD_TO_TOMAN = 290_000;
export const DEFAULT_FX_SAFETY_MARGIN_PERCENT = 3;

const FX_SETTINGS_KEY = "fx_exchange_rate";
const FX_CACHE_TTL_MS = 30_000;

export interface ResolvedFxRate {
  baseRateToman: number;
  marginPercent: number;
  effectiveRateToman: number;
  source: "db" | "env" | "default";
  updatedAt: string;
}

let cachedFx: { expiresAt: number; value: ResolvedFxRate } | null = null;

export function clearFxRateCache() {
  cachedFx = null;
}

export function resolveFxSafetyMarginPercent(override?: number): number {
  if (override !== undefined && Number.isFinite(override) && override >= 0 && override <= 30) {
    return Number(override.toFixed(2));
  }
  const rawEnv = process.env.FX_SAFETY_MARGIN_PERCENT?.trim();
  if (rawEnv) {
    const fromEnv = Number(rawEnv);
    if (Number.isFinite(fromEnv) && fromEnv >= 0 && fromEnv <= 30) {
      return Number(fromEnv.toFixed(2));
    }
  }
  return DEFAULT_FX_SAFETY_MARGIN_PERCENT;
}

export function applyFxSafetyMargin(baseRateToman: number, marginPercent: number): number {
  const safeBase = Math.max(10_000, Math.round(baseRateToman));
  const safeMargin = Math.max(0, Math.min(30, marginPercent));
  return Math.round(safeBase * (1 + safeMargin / 100));
}

/**
 * Resolves the authoritative USD/USDT -> Toman rate from:
 * 1) `platform_settings` (`fx_exchange_rate` or `multi_gateway_secrets.oxapay.usdToToman`)
 * 2) `USD_TO_TOMAN` environment variable
 * 3) `DEFAULT_MARKET_USD_TO_TOMAN` (290,000 Toman)
 */
export async function resolveAuthoritativeFxRate(opts?: {
  overrideBaseRate?: number;
  overrideMarginPercent?: number;
  bypassCache?: boolean;
}): Promise<ResolvedFxRate> {
  if (opts?.overrideBaseRate && Number.isFinite(opts.overrideBaseRate) && opts.overrideBaseRate >= 10_000) {
    const marginPercent = resolveFxSafetyMarginPercent(opts.overrideMarginPercent);
    const baseRateToman = Math.round(opts.overrideBaseRate);
    return {
      baseRateToman,
      marginPercent,
      effectiveRateToman: applyFxSafetyMargin(baseRateToman, marginPercent),
      source: "db",
      updatedAt: new Date().toISOString(),
    };
  }

  if (!opts?.bypassCache && cachedFx && cachedFx.expiresAt > Date.now()) {
    return cachedFx.value;
  }

  let baseRateToman: number | null = null;
  let marginFromDb: number | undefined;
  let source: ResolvedFxRate["source"] = "default";

  try {
    const [fxRow] = await db()
      .select()
      .from(schema.platformSettings)
      .where(eq(schema.platformSettings.key, FX_SETTINGS_KEY))
      .limit(1);
    const fxVal = (fxRow?.value ?? {}) as { baseRateToman?: number; marginPercent?: number };
    if (typeof fxVal.baseRateToman === "number" && Number.isFinite(fxVal.baseRateToman) && fxVal.baseRateToman >= 10_000) {
      baseRateToman = Math.round(fxVal.baseRateToman);
      source = "db";
    }
    if (typeof fxVal.marginPercent === "number" && Number.isFinite(fxVal.marginPercent)) {
      marginFromDb = fxVal.marginPercent;
    }

    if (baseRateToman === null) {
      const [gwRow] = await db()
        .select()
        .from(schema.platformSettings)
        .where(eq(schema.platformSettings.key, "multi_gateway_secrets"))
        .limit(1);
      const gwVal = (gwRow?.value ?? {}) as { oxapay?: { usdToToman?: number } };
      if (typeof gwVal.oxapay?.usdToToman === "number" && gwVal.oxapay.usdToToman >= 10_000) {
        baseRateToman = Math.round(gwVal.oxapay.usdToToman);
        source = "db";
      }
    }
  } catch {
    // Fallback to env/default if DB is unavailable in pure unit tests.
  }

  if (baseRateToman === null) {
    const fromEnv = env.usdToToman();
    if (Number.isFinite(fromEnv) && fromEnv >= 10_000) {
      baseRateToman = Math.round(fromEnv);
      source = "env";
    } else {
      baseRateToman = DEFAULT_MARKET_USD_TO_TOMAN;
      source = "default";
    }
  }

  const marginPercent = resolveFxSafetyMarginPercent(opts?.overrideMarginPercent ?? marginFromDb);
  const resolved: ResolvedFxRate = {
    baseRateToman,
    marginPercent,
    effectiveRateToman: applyFxSafetyMargin(baseRateToman, marginPercent),
    source,
    updatedAt: new Date().toISOString(),
  };
  cachedFx = { expiresAt: Date.now() + FX_CACHE_TTL_MS, value: resolved };
  return resolved;
}

/**
 * Computes locked USDT amount for an invoice given its authoritative Toman price
 * and the locked FX rate (with safety margin applied so FX swings never cause a loss).
 */
export function computeLockedUsdtForInvoice(amountToman: number, fx: ResolvedFxRate): number {
  if (!Number.isFinite(amountToman) || amountToman <= 0) {
    throw new Error("Invalid Toman amount for USDT conversion");
  }
  // Using baseRateToman for Toman->USDT and adding safety margin percentage ensures
  // the merchant collects sufficient USDT to cover conversion/spread costs.
  const rawUsdt = (amountToman / fx.baseRateToman) * (1 + fx.marginPercent / 100);
  return Math.max(1, Number(rawUsdt.toFixed(2)));
}
