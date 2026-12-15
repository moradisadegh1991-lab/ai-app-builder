import { formatLocalizedNumber, formatLocalizedToman, type AppLanguage } from "@/lib/i18n";

/**
 * User's preferred price display currency:
 * - "IRT": Iranian Toman (تومان)
 * - "USDT": Tether USD (تتر / USDT)
 */
export type DisplayCurrency = "IRT" | "USDT";

export const BILLING_CURRENCY_COOKIE = "billing_currency";

export function parseDisplayCurrency(value: string | null | undefined): DisplayCurrency | null {
  if (value === "IRT" || value === "USDT") return value;
  return null;
}

/** Resolves display currency from user cookie, falling back to Toman for Persian and USDT otherwise. */
export function resolveDisplayCurrency(cookieValue: string | null | undefined, lang: AppLanguage): DisplayCurrency {
  return parseDisplayCurrency(cookieValue) ?? (lang === "fa" ? "IRT" : "USDT");
}

/** Converts Toman to USDT using the configured exchange rate (safe default if unset). */
export function tomanToUsdt(toman: number, usdToTomanRate: number | null | undefined): number {
  const rate = usdToTomanRate && usdToTomanRate > 0 ? usdToTomanRate : 65_000;
  return toman / rate;
}

/** Formats a USDT value with crisp precision (2 decimals for >= $1, 3 decimals for smaller per-1M rates). */
export function formatLocalizedUsdt(amountUsdt: number, lang: AppLanguage): string {
  const safe = Number.isFinite(amountUsdt) ? amountUsdt : 0;
  const decimals = Math.abs(safe) > 0 && Math.abs(safe) < 1 ? 3 : 2;
  const formatted = new Intl.NumberFormat(lang === "fa" ? "fa-IR" : lang === "ar" ? "ar-EG" : "en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
  return lang === "fa" ? `${formatted} تتر` : lang === "ar" ? `${formatted} USDT` : `$${formatted} USDT`;
}

/** Formats any Toman amount in the user's selected display currency (Toman or USDT). */
export function formatDisplayMoney(
  toman: number,
  currency: DisplayCurrency,
  usdToTomanRate: number | null | undefined,
  lang: AppLanguage,
): string {
  if (currency === "USDT") {
    return formatLocalizedUsdt(tomanToUsdt(toman, usdToTomanRate), lang);
  }
  return formatLocalizedToman(Math.round(toman), lang);
}

/** Formats a per-1M-token model price cleanly in Toman or USDT. */
export function formatPerMillionRate(
  tomanPerMillion: number,
  currency: DisplayCurrency,
  usdToTomanRate: number | null | undefined,
  lang: AppLanguage,
): string {
  if (currency === "USDT") {
    return formatLocalizedUsdt(tomanToUsdt(tomanPerMillion, usdToTomanRate), lang);
  }
  return `${formatLocalizedNumber(Math.round(tomanPerMillion), lang)} ${lang === "en" ? "Toman" : "تومان"}`;
}
