import { sql } from "drizzle-orm";
import { queryRows } from "../workflows/sql";

export async function recordFinanceAttempt(
  reservationId: string,
  metadata: { model: string; role?: string; step?: string; requestId?: string; httpStatus?: number },
) {
  try {
    await queryRows(sql`update usage_reservations set attempt_meta=${JSON.stringify(metadata)}::jsonb
      where id=${reservationId}::uuid and attempt_meta is null`);
  } catch {
    // Metadata is optional. It cannot change settlement, fallback, or quota decisions.
  }
}
