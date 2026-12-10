export function normalizeFinanceDigits(value: string) {
  return value.replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) & 15));
}

/** Integer Iranian rials. Decimal strings cross JSON boundaries without losing precision. */
export function toRial(value: string, unit: "IRR" | "TOMAN"): bigint {
  if (!/^\d{1,15}$/.test(value)) throw new RangeError("Invalid money amount");
  return BigInt(value) * (unit === "TOMAN" ? 10n : 1n);
}

export function priceForMargin(costRial: bigint, marginBps: number): bigint {
  if (costRial < 0n || !Number.isInteger(marginBps) || marginBps < 0 || marginBps >= 10_000)
    throw new RangeError("Invalid cost or margin");
  const denominator = 10_000n - BigInt(marginBps);
  return (costRial * 10_000n + denominator - 1n) / denominator;
}

export function formatFinanceMoney(rial: string | null): string {
  if (rial === null) return "نامعلوم";
  const amount = BigInt(rial);
  const absolute = amount < 0n ? -amount : amount;
  const fraction = absolute % 10n;
  return `${amount < 0n ? "−" : ""}${(absolute / 10n).toLocaleString("fa-IR")}${fraction ? `٫${fraction.toLocaleString("fa-IR")}` : ""} تومان`;
}
