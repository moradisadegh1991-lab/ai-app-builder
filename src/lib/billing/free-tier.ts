import { HttpError } from "@/lib/http";
import { hit } from "@/lib/rate-limit";
import type { PlanId } from "@/lib/db/schema";
import { DEFAULT_FREE_TIER_RPD, DEFAULT_FREE_TIER_RPM } from "./plans";

export { DEFAULT_FREE_TIER_RPD, DEFAULT_FREE_TIER_RPM };

export interface FreeTierRateLimits {
  /** Maximum platform-key AI requests per minute on the free tier. */
  rpm: number;
  /** Maximum platform-key AI requests per 24 hours on the free tier. */
  rpd: number;
}

function parsePositiveInt(raw: string | undefined, fallback: number, max: number): number {
  const n = Number(raw);
  if (Number.isSafeInteger(n) && n >= 1 && n <= max) return n;
  return fallback;
}

/** Resolves AI Studio–style Free Tier RPM/RPD limits (overridable via env vars). */
export function freeTierLimits(): FreeTierRateLimits {
  return {
    rpm: parsePositiveInt(process.env.FREE_TIER_RPM, DEFAULT_FREE_TIER_RPM, 120),
    rpd: parsePositiveInt(process.env.FREE_TIER_RPD, DEFAULT_FREE_TIER_RPD, 10_000),
  };
}

/**
 * Enforces AI Studio–style Free Tier RPM (requests/minute) and RPD (requests/day) limits
 * strictly for free-tier users on platform keys who do not hold paid wallet balance or token credits.
 * Paid subscribers, wallet-funded pay-as-you-go users, developers, and BYOK users bypass these caps.
 */
export async function enforceFreeTierRateLimit(input: {
  userId: string;
  planId: PlanId;
  isDeveloper: boolean;
  usedPlatformKey: boolean;
  hasWalletOrCredit: boolean;
}): Promise<void> {
  if (!input.usedPlatformKey || input.isDeveloper || input.planId !== "free" || input.hasWalletOrCredit) {
    return;
  }

  const { rpm, rpd } = freeTierLimits();

  let rpmRes;
  let rpdRes;
  try {
    rpmRes = await hit("ai_free_rpm", input.userId, rpm, 60);
    if (!rpmRes.allowed) {
      const waitSec = Math.max(1, Math.ceil(rpmRes.retryAfter));
      throw new HttpError(
        429,
        `سقف درخواست دقیقه‌ای طرح رایگان (${rpm.toLocaleString("fa-IR")} درخواست در دقیقه) پر شده است. ${waitSec.toLocaleString("fa-IR")} ثانیه صبر کنید یا برای برداشتن محدودیت، کیف پول خود را شارژ کنید.`,
      );
    }
    rpdRes = await hit("ai_free_rpd", input.userId, rpd, 86_400);
    if (!rpdRes.allowed) {
      const waitHours = Math.max(1, Math.ceil(rpdRes.retryAfter / 3600));
      throw new HttpError(
        429,
        `سهمیهٔ رایگان روزانه (${rpd.toLocaleString("fa-IR")} درخواست در روز روی مدل‌های اقتصادی) به پایان رسید (تمدید تا ${waitHours.toLocaleString("fa-IR")} ساعت دیگر). برای ادامهٔ بدون محدودیت، کیف پول خود را شارژ کنید یا کلید API شخصی وارد کنید.`,
      );
    }
  } catch (error) {
    if (error instanceof HttpError) throw error;
    // Fail open if rate_limits table is temporarily unavailable, matching rate-limit.ts semantics.
    console.error("free-tier rate limit check failed (allowing request)", error);
  }
}
