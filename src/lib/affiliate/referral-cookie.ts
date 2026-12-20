export const REFERRAL_COOKIE_NAME = "idea2app_ref";
export const REFERRAL_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days

const REF_CODE_REGEX = /^[A-Z0-9_-]{4,24}$/;

/** Normalizes and validates a referral code; returns null if invalid. */
export function sanitizeReferralCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().toUpperCase();
  return REF_CODE_REGEX.test(cleaned) ? cleaned : null;
}

/** Reads `idea2app_ref` from a standard Cookie header string. */
export function readReferralCookieFromHeader(cookieHeader: string | null | undefined): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === REFERRAL_COOKIE_NAME) {
      const value = rest.join("=");
      try {
        return sanitizeReferralCode(decodeURIComponent(value));
      } catch {
        return sanitizeReferralCode(value);
      }
    }
  }
  return null;
}
