import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { queryRows } from "@/lib/workflows/sql";

export const MIN_SPEND_CAP_TOMAN = 10_000;
export const MAX_SPEND_CAP_TOMAN = 500_000_000;

export type SpendAlertLevel = "none" | "50" | "80" | "100";

export interface SpendCapStatus {
  capToman: number | null;
  spentToman: number;
  remainingToman: number | null;
  percent: number;
  alertLevel: SpendAlertLevel;
  exceeded: boolean;
}

/** Pure, deterministic evaluation of spend vs. monthly cap with 50/80/100% alert levels. */
export function evaluateSpendCap(spentToman: number, capToman: number | null): SpendCapStatus {
  const spent = Math.max(0, Math.round(spentToman));
  if (capToman === null || !Number.isFinite(capToman) || capToman <= 0) {
    return {
      capToman: null,
      spentToman: spent,
      remainingToman: null,
      percent: 0,
      alertLevel: "none",
      exceeded: false,
    };
  }
  const cap = Math.round(capToman);
  const percent = Math.min(999, Math.round((spent / cap) * 100));
  const alertLevel: SpendAlertLevel =
    spent >= cap ? "100" : percent >= 80 ? "80" : percent >= 50 ? "50" : "none";
  return {
    capToman: cap,
    spentToman: spent,
    remainingToman: Math.max(0, cap - spent),
    percent,
    alertLevel,
    exceeded: spent >= cap,
  };
}

/** Computes a user's 30-day platform AI spend against their personal monthly spend cap. */
export async function userMonthlySpendStatus(userId: string): Promise<SpendCapStatus> {
  const [row] = await queryRows<{ cap: number | null; spent: number }>(sql`
    select
      u.monthly_spend_cap_toman as cap,
      coalesce((
        select sum(coalesce(ur.estimated_cost_toman, 0))
        from usage_records ur
        where ur.user_id = u.id
          and ur.used_platform_key = true
          and ur.created_at >= now() - interval '30 days'
      ), 0)::bigint as spent
    from users u
    where u.id = ${userId}::uuid
    limit 1
  `);
  const cap = row?.cap === null || row?.cap === undefined ? null : Number(row.cap);
  return evaluateSpendCap(Number(row?.spent ?? 0), cap);
}

/** Computes a project's 30-day platform AI spend against its optional monthly spend cap. */
export async function projectMonthlySpendStatus(projectId: string): Promise<SpendCapStatus> {
  const [row] = await queryRows<{ cap: number | null; spent: number }>(sql`
    select
      p.monthly_spend_cap_toman as cap,
      coalesce((
        select sum(coalesce(ur.estimated_cost_toman, 0))
        from usage_records ur
        where ur.project_id = p.id
          and ur.used_platform_key = true
          and ur.created_at >= now() - interval '30 days'
      ), 0)::bigint as spent
    from projects p
    where p.id = ${projectId}::uuid
    limit 1
  `);
  const cap = row?.cap === null || row?.cap === undefined ? null : Number(row.cap);
  return evaluateSpendCap(Number(row?.spent ?? 0), cap);
}

/** Updates (or clears with `null`) the user's monthly spend cap in Toman. */
export async function updateUserMonthlySpendCap(userId: string, capToman: number | null): Promise<SpendCapStatus> {
  if (
    capToman !== null &&
    (!Number.isSafeInteger(capToman) || capToman < MIN_SPEND_CAP_TOMAN || capToman > MAX_SPEND_CAP_TOMAN)
  ) {
    throw new HttpError(400, "سقف هزینهٔ ماهانه باید بین ۱۰ هزار تا ۵۰۰ میلیون تومان (یا خالی برای بدون سقف) باشد.");
  }
  await db()
    .update(schema.users)
    .set({ monthlySpendCapToman: capToman, updatedAt: new Date() })
    .where(eq(schema.users.id, userId));
  return userMonthlySpendStatus(userId);
}

/**
 * Safely stops execution with 429 when the user's or project's configured monthly spend cap is reached.
 */
export async function enforceUserAndProjectSpendCaps(userId: string, projectId?: string | null): Promise<void> {
  const userStatus = await userMonthlySpendStatus(userId);
  if (userStatus.exceeded && userStatus.capToman !== null) {
    throw new HttpError(
      429,
      `به سقف هزینهٔ ماهانهٔ حساب خود (${userStatus.capToman.toLocaleString("fa-IR")} تومان) رسیده‌اید و اجرا به‌صورت ایمن متوقف شد. برای ادامه، سقف را در «تنظیمات» افزایش دهید یا بردارید.`,
    );
  }
  if (projectId) {
    const projectStatus = await projectMonthlySpendStatus(projectId);
    if (projectStatus.exceeded && projectStatus.capToman !== null) {
      throw new HttpError(
        429,
        `به سقف هزینهٔ ماهانهٔ این پروژه (${projectStatus.capToman.toLocaleString("fa-IR")} تومان) رسیده‌اید و اجرا به‌صورت ایمن متوقف شد.`,
      );
    }
  }
}
