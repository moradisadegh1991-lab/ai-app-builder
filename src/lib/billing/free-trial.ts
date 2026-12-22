import { sql } from "drizzle-orm";
import { executeRows, withTransaction } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { classifyBuildError } from "@/lib/local-apk-builder";

export const FREE_TRIAL_MAX_PRODUCTS = 1;
export const FREE_TRIAL_DAYS = 7;

export interface FreeTrialStatus {
  consumedProducts: number;
  maxProducts: number;
  startedAt: string | null;
  expiresAt: string | null;
  daysRemaining: number;
  isExpired: boolean;
  isExhausted: boolean;
  eligible: boolean;
}

interface RawUserTrialRow {
  id: string;
  free_products_consumed: number;
  trial_started_at: string | Date | null;
  trial_expires_at: string | Date | null;
}

function toStatus(row: RawUserTrialRow, nowMs = Date.now()): FreeTrialStatus {
  const consumed = Math.max(0, Number(row.free_products_consumed ?? 0));
  const startedAt = row.trial_started_at ? new Date(row.trial_started_at).toISOString() : null;
  const expiresDate = row.trial_expires_at ? new Date(row.trial_expires_at) : null;
  const expiresAt = expiresDate ? expiresDate.toISOString() : null;
  const isExpired = expiresDate !== null && expiresDate.getTime() <= nowMs;
  const daysRemaining =
    expiresDate === null
      ? FREE_TRIAL_DAYS
      : Math.max(0, Math.ceil((expiresDate.getTime() - nowMs) / (24 * 60 * 60 * 1000)));
  const isExhausted = consumed >= FREE_TRIAL_MAX_PRODUCTS;

  return {
    consumedProducts: consumed,
    maxProducts: FREE_TRIAL_MAX_PRODUCTS,
    startedAt,
    expiresAt,
    daysRemaining,
    isExpired,
    isExhausted,
    eligible: !isExpired && !isExhausted,
  };
}

export async function getFreeTrialStatus(userId: string): Promise<FreeTrialStatus> {
  return withTransaction(async (tx) => {
    const [row] = await executeRows<RawUserTrialRow>(
      tx,
      sql`
        SELECT id, free_products_consumed, trial_started_at, trial_expires_at
        FROM users
        WHERE id = ${userId}::uuid
        LIMIT 1
      `,
    );
    if (!row) {
      throw new HttpError(404, "حساب کاربری یافت نشد.");
    }
    return toStatus(row);
  });
}

/**
 * Atomically checks and consumes 1 free trial product using a row-level lock (`SELECT ... FOR UPDATE`).
 * - Initializes the 7-day trial clock on first use (`trial_expires_at = now() + 7 days`).
 * - Strictly enforces `free_products_consumed < 1` and `now() < trial_expires_at` under concurrency.
 * - Persistent on `users`: deleting a project NEVER resets `free_products_consumed`.
 */
export async function consumeFreeTrialProductAtomic(
  userId: string,
  opts?: { now?: Date },
): Promise<FreeTrialStatus> {
  const now = opts?.now ?? new Date();
  const nowIso = now.toISOString();

  return withTransaction(async (tx) => {
    const [row] = await executeRows<RawUserTrialRow>(
      tx,
      sql`
        SELECT id, free_products_consumed, trial_started_at, trial_expires_at
        FROM users
        WHERE id = ${userId}::uuid
        FOR UPDATE
      `,
    );
    if (!row) {
      throw new HttpError(404, "حساب کاربری یافت نشد.");
    }

    const current = toStatus(row, now.getTime());
    if (current.isExpired) {
      throw new HttpError(
        402,
        "مهلت ۷ روزهٔ دورهٔ رایگان شما به پایان رسیده است. برای ادامه، یکی از طرح‌ها را فعال کنید.",
      );
    }
    if (current.isExhausted) {
      throw new HttpError(
        402,
        "سهمیه ۱ محصول رایگان شما مصرف شده است (حذف پروژه سهمیه رایگان را بازنشانی نمی‌کند). برای ساخت محصول جدید، طرح خود را ارتقا دهید.",
      );
    }

    const expiresAt = row.trial_expires_at
      ? new Date(row.trial_expires_at).toISOString()
      : new Date(now.getTime() + FREE_TRIAL_DAYS * 24 * 60 * 60 * 1000).toISOString();
    const startedAt = row.trial_started_at ? new Date(row.trial_started_at).toISOString() : nowIso;

    const [updated] = await executeRows<RawUserTrialRow>(
      tx,
      sql`
        UPDATE users
        SET free_products_consumed = free_products_consumed + 1,
            trial_started_at = COALESCE(trial_started_at, ${startedAt}::timestamptz),
            trial_expires_at = COALESCE(trial_expires_at, ${expiresAt}::timestamptz),
            updated_at = now()
        WHERE id = ${userId}::uuid
        RETURNING id, free_products_consumed, trial_started_at, trial_expires_at
      `,
    );

    return toStatus(updated!, now.getTime());
  });
}

/**
 * Refunds 1 consumed free-trial product ONLY when a failure is classified as `infra_error`
 * (server/SDK/gateway/truncation error), so platform infrastructure issues never burn user quota.
 */
export async function refundFreeTrialOnInfraError(
  userId: string,
  errorMessage: string | null | undefined,
): Promise<{ refunded: boolean; status: FreeTrialStatus }> {
  const category = classifyBuildError(errorMessage);
  if (category !== "infra_error") {
    return { refunded: false, status: await getFreeTrialStatus(userId) };
  }

  const status = await withTransaction(async (tx) => {
    const [updated] = await executeRows<RawUserTrialRow>(
      tx,
      sql`
        UPDATE users
        SET free_products_consumed = GREATEST(0, free_products_consumed - 1),
            updated_at = now()
        WHERE id = ${userId}::uuid
        RETURNING id, free_products_consumed, trial_started_at, trial_expires_at
      `,
    );
    if (!updated) {
      throw new HttpError(404, "حساب کاربری یافت نشد.");
    }
    return toStatus(updated);
  });

  return { refunded: true, status };
}
