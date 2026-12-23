import { and, eq, gte, sql } from "drizzle-orm";
import { db, schema } from "../db";
import type { PlanId } from "../db/schema";
import { DEVELOPER_PLAN, PERIOD_DAYS, UNLIMITED_TOKENS, WINDOW_HOURS, type Plan } from "./plans";
import { getEffectivePlan } from "./effective-plans";
import { getUserQuotaOverride, resolveUserRole } from "../platform/config";
import { isDeveloperEmail } from "../platform/developer";
import { queryRows } from "../workflows/sql";
import { convertLegacyBonus, creditBalance } from "./token-credits";
import { getFreeTrialStatus, type FreeTrialStatus } from "./free-trial";

export interface ActivePlan {
  plan: Plan;
  currentPeriodEnd: Date | null;
  isDeveloper: boolean;
}

async function getUserEmail(userId: string): Promise<string | null> {
  const [user] = await db()
    .select({ email: schema.users.email })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);
  return user?.email ?? null;
}

export async function activePlan(userId: string): Promise<ActivePlan> {
  const email = await getUserEmail(userId);
  if (isDeveloperEmail(email)) {
    return { plan: DEVELOPER_PLAN, currentPeriodEnd: null, isDeveloper: true };
  }
  const role = resolveUserRole(email, userId);
  if (role === "admin") {
    return { plan: getEffectivePlan("pro"), currentPeriodEnd: null, isDeveloper: false };
  }
  const [sub] = await db().select().from(schema.subscriptions).where(eq(schema.subscriptions.userId, userId)).limit(1);
  if (!sub || sub.currentPeriodEnd < new Date()) return { plan: getEffectivePlan("free"), currentPeriodEnd: null, isDeveloper: false };
  return { plan: getEffectivePlan(sub.plan), currentPeriodEnd: sub.currentPeriodEnd, isDeveloper: false };
}

/**
 * Activates a paid plan for one period. Buying the same plan again extends it;
 * switching plans starts a fresh period from now.
 */
export async function grantPlan(userId: string, plan: PlanId) {
  const [sub] = await db().select().from(schema.subscriptions).where(eq(schema.subscriptions.userId, userId)).limit(1);
  const now = Date.now();
  const base = sub && sub.plan === plan && sub.currentPeriodEnd.getTime() > now ? sub.currentPeriodEnd.getTime() : now;
  const currentPeriodEnd = new Date(base + PERIOD_DAYS * 24 * 60 * 60_000);
  await db()
    .insert(schema.subscriptions)
    .values({ userId, plan, currentPeriodEnd })
    .onConflictDoUpdate({
      target: schema.subscriptions.userId,
      set: { plan, currentPeriodEnd, updatedAt: new Date() },
    });
  return currentPeriodEnd;
}

async function tokensSince(userId: string, since: Date) {
  const [row] = await db()
    .select({
      total: sql<number>`coalesce(sum(${schema.usageRecords.inputTokens} + ${schema.usageRecords.outputTokens}), 0)::int`,
    })
    .from(schema.usageRecords)
    .where(
      and(
        eq(schema.usageRecords.userId, userId),
        eq(schema.usageRecords.usedPlatformKey, true),
        eq(schema.usageRecords.creditFunded, false),
        gte(schema.usageRecords.createdAt, since),
      ),
    );
  const [held] = await queryRows<{
    total: number;
  }>(sql`select coalesce(sum(tokens),0)::bigint as total from usage_reservations
    where user_id=${userId} and used_platform_key and not credit_funded and state='held' and created_at>=${since.toISOString()}::timestamptz`);
  return Number(row?.total ?? 0) + Number(held?.total ?? 0);
}

async function oldestSince(userId: string, since: Date) {
  const [row] = await db()
    .select({ first: sql<Date | null>`min(${schema.usageRecords.createdAt})` })
    .from(schema.usageRecords)
    .where(
      and(
        eq(schema.usageRecords.userId, userId),
        eq(schema.usageRecords.usedPlatformKey, true),
        eq(schema.usageRecords.creditFunded, false),
        gte(schema.usageRecords.createdAt, since),
      ),
    );
  const [held] = await queryRows<{
    first: Date | string | null;
  }>(sql`select min(created_at) as first from usage_reservations
    where user_id=${userId} and used_platform_key and not credit_funded and state='held' and created_at>=${since.toISOString()}::timestamptz`);
  const dates = [row?.first, held?.first]
    .filter((d): d is Date | string => Boolean(d))
    .map((d) => new Date(d).getTime());
  return dates.length ? new Date(Math.min(...dates)) : null;
}

export interface UsageSummary {
  plan: Plan;
  currentPeriodEnd: string | null;
  /** Remaining purchased/granted tokens, spent only after the plan windows are used up. */
  creditTokens: number;
  window: { used: number; limit: number; resetsAt: string | null };
  week: { used: number; limit: number; resetsAt: string | null };
  /** 1-product / 7-day free trial status (persists across project deletions). */
  freeTrial?: FreeTrialStatus;
}

/**
 * Single authoritative effective token limits shared by UI (`usageSummary`),
 * pre-call checks (`assertWithinPlan`), and atomic budget reservation (`reserveUsage`).
 * Purchased tokens are NOT added here: they are a consumable ledger balance
 * (see `token-credits.ts`), never a permanent raise of the rolling windows.
 */
export function effectiveTokenLimits(userId: string, plan: Plan, isDeveloper: boolean) {
  const override = getUserQuotaOverride(userId);
  return {
    windowTokens: isDeveloper ? UNLIMITED_TOKENS : (override.windowTokens ?? plan.windowTokens),
    weeklyTokens: isDeveloper ? UNLIMITED_TOKENS : (override.weeklyTokens ?? plan.weeklyTokens),
  };
}

/** Usage in the rolling windows; a window "resets" when its oldest usage ages out. */
export async function usageSummary(userId: string): Promise<UsageSummary> {
  const { plan, currentPeriodEnd, isDeveloper } = await activePlan(userId);
  if (!isDeveloper) await convertLegacyBonus(userId);
  const { windowTokens: effectiveWindowLimit, weeklyTokens: effectiveWeekLimit } = effectiveTokenLimits(
    userId,
    plan,
    isDeveloper,
  );
  const windowMs = WINDOW_HOURS * 60 * 60_000;
  const weekMs = 7 * 24 * 60 * 60_000;
  const windowStart = new Date(Date.now() - windowMs);
  const weekStart = new Date(Date.now() - weekMs);
  const [windowUsed, weekUsed, windowFirst, weekFirst, credit, freeTrial] = await Promise.all([
    tokensSince(userId, windowStart),
    tokensSince(userId, weekStart),
    oldestSince(userId, windowStart),
    oldestSince(userId, weekStart),
    isDeveloper ? Promise.resolve(0) : creditBalance(userId),
    plan.id === "free" && !isDeveloper ? getFreeTrialStatus(userId).catch(() => undefined) : Promise.resolve(undefined),
  ]);
  return {
    plan,
    currentPeriodEnd: currentPeriodEnd?.toISOString() ?? null,
    creditTokens: Math.max(0, credit),
    window: {
      used: windowUsed,
      limit: effectiveWindowLimit,
      resetsAt: windowFirst ? new Date(windowFirst.getTime() + windowMs).toISOString() : null,
    },
    week: {
      used: weekUsed,
      limit: effectiveWeekLimit,
      resetsAt: weekFirst ? new Date(weekFirst.getTime() + weekMs).toISOString() : null,
    },
    freeTrial,
  };
}
