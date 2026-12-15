/**
 * Payment region. Users in Iran pay through the Shetab bank gateway (Zarinpal) or crypto;
 * users outside Iran pay with crypto only. The region is a UX choice stored in a cookie
 * (default: Persian UI → Iran). It is not a security boundary: Zarinpal itself only
 * accepts Iranian bank cards.
 */
export type BillingRegion = "IR" | "INTL";
export type PaymentMethod = "zarinpal" | "crypto";

export const BILLING_REGION_COOKIE = "billing_region";

export const CRYPTO_NETWORKS = ["USDT-TRC20", "TON", "BTC"] as const;
export type CryptoNetwork = (typeof CRYPTO_NETWORKS)[number];

/** Token packs are sold in whole multiples of 100K tokens. */
export const TOKEN_PACK_STEP = 100_000;
export const MIN_TOKEN_PACK = 100_000;
export const MAX_TOKEN_PACK = 10_000_000;

export function parseBillingRegion(value: string | null | undefined): BillingRegion | null {
  return value === "IR" || value === "INTL" ? value : null;
}

export function resolveBillingRegion(cookieValue: string | null | undefined, lang: string): BillingRegion {
  return parseBillingRegion(cookieValue) ?? (lang === "fa" ? "IR" : "INTL");
}

/** Methods offered in a region, limited to those actually configured on the server. */
export function paymentMethodsFor(
  region: BillingRegion,
  available: { zarinpal: boolean; crypto: boolean },
): PaymentMethod[] {
  const methods: PaymentMethod[] = [];
  if (region === "IR" && available.zarinpal) methods.push("zarinpal");
  if (available.crypto) methods.push("crypto");
  return methods;
}
