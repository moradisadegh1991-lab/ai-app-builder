import { env } from "../env";
import { PRIMARY_DEVELOPER_EMAIL } from "./shared";

/**
 * Single authoritative developer identity check shared by web, worker,
 * activePlan, workflow queue, and budget reservation.
 *
 * Deliberately does NOT trust local panel labels (.data/platform-config.json)
 * or a paid "max" subscription as proof of developer status.
 */
export function isDeveloperEmail(email: string | null | undefined): boolean {
  const normalized = (email ?? "").trim().toLowerCase();
  if (!normalized) return false;
  if (normalized === PRIMARY_DEVELOPER_EMAIL) return true;
  return env.unlimitedEmails().includes(normalized);
}
