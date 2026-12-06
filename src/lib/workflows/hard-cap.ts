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
