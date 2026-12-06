import { HttpError } from "../http";

/**
 * Optional hard cumulative Toman cap per workflow run (enforced even for quota-exempt
 * developer accounts, counting both settled and unsettled 'held' reservations).
 * Fails closed if configured with an invalid non-positive value.
 */
export function hardRunCapToman(raw = process.env.AI_RUN_HARD_CAP_TOMAN): number | null {
  if (raw === undefined || raw.trim() === "") return null;
  const trimmed = raw.trim();
  if (!/^[0-9]{1,12}$/.test(trimmed)) {
    throw new HttpError(503, "سقف هزینهٔ تجمعی اجرا (AI_RUN_HARD_CAP_TOMAN) نامعتبر است.");
  }
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new HttpError(503, "سقف هزینهٔ تجمعی اجرا (AI_RUN_HARD_CAP_TOMAN) باید عددی مثبت باشد.");
  }
  return value;
}

/**
 * Computes the effective cumulative Toman cap for a specific workflow run.
 * A per-run cap can tighten (or supply when unset) the global cap, never relax a stricter global cap.
 */
export function effectiveRunHardCapToman(
  perRunCap?: number | null,
  rawGlobal = process.env.AI_RUN_HARD_CAP_TOMAN,
): number | null {
  const globalCap = hardRunCapToman(rawGlobal);
  if (perRunCap === undefined || perRunCap === null) return globalCap;
  if (!Number.isSafeInteger(perRunCap) || perRunCap < 1 || perRunCap > 999_999_999_999) {
    throw new HttpError(400, "سقف هزینهٔ اختصاصی این اجرا باید عددی صحیح و مثبت باشد.");
  }
  return globalCap === null ? perRunCap : Math.min(globalCap, perRunCap);
}
