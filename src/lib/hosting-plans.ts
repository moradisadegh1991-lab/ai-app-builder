import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "./db";
import { HttpError } from "./http";
import { isAdminOrDeveloper } from "./platform/config";
import { getRuntimeHostingPrices, type HostingPlanPrices } from "./platform/settings-store";
import { queryRows } from "./workflows/sql";

export const HOSTING_CYCLES = ["monthly", "quarterly", "semiannual", "annual"] as const;
export type HostingCycle = (typeof HOSTING_CYCLES)[number];

export interface HostingPlanOption {
  cycle: HostingCycle;
  days: number;
  priceToman: number;
  labelFa: string;
  labelAr: string;
  labelEn: string;
  badgeFa?: string;
  badgeAr?: string;
  badgeEn?: string;
}

export interface ProjectHostingSubscriptionView {
  active: boolean;
  cycle: HostingCycle | null;
  expiresAt: string | null;
  daysRemaining: number;
  paidToman: number;
  exempt: boolean;
  plans: HostingPlanOption[];
}

export const HOSTING_CYCLE_DAYS: Record<HostingCycle, number> = {
  monthly: 30,
  quarterly: 90,
  semiannual: 180,
  annual: 365,
};

export function hostingPlansFromPrices(prices: HostingPlanPrices): HostingPlanOption[] {
  return [
    {
      cycle: "monthly",
      days: 30,
      priceToman: prices.monthlyToman,
      labelFa: "ماهیانه (۳۰ روز)",
      labelAr: "شهري (٣٠ يوماً)",
      labelEn: "Monthly (30 days)",
    },
    {
      cycle: "quarterly",
      days: 90,
      priceToman: prices.quarterlyToman,
      labelFa: "سه‌ماهه (۹۰ روز)",
      labelAr: "ربع سنوي (٩٠ يوماً)",
      labelEn: "Quarterly (90 days)",
      badgeFa: "به‌صرفه‌تر",
      badgeAr: "أوفر",
      badgeEn: "Save more",
    },
    {
      cycle: "semiannual",
      days: 180,
      priceToman: prices.semiannualToman,
      labelFa: "شش‌ماهه (۱۸۰ روز)",
      labelAr: "نصف سنوي (١٨٠ يوماً)",
      labelEn: "Semi-Annual (180 days)",
      badgeFa: "محبوب",
      badgeAr: "الأكثر طلباً",
      badgeEn: "Popular",
    },
    {
      cycle: "annual",
      days: 365,
      priceToman: prices.annualToman,
      labelFa: "سالیانه (۳۶۵ روز)",
      labelAr: "سنوي (٣٦٥ يوماً)",
      labelEn: "Annual (365 days)",
      badgeFa: "بیشترین تخفیف",
      badgeAr: "أعلى توفير",
      badgeEn: "Best value",
    },
  ];
}

export async function getHostingPlansCatalog(): Promise<HostingPlanOption[]> {
  const prices = await getRuntimeHostingPrices();
  return hostingPlansFromPrices(prices);
}

export async function priceForHostingCycle(cycle: HostingCycle): Promise<number> {
  const prices = await getRuntimeHostingPrices();
  switch (cycle) {
    case "monthly":
      return prices.monthlyToman;
    case "quarterly":
      return prices.quarterlyToman;
    case "semiannual":
      return prices.semiannualToman;
    case "annual":
      return prices.annualToman;
  }
}

export async function getProjectHostingSubscription(
  projectId: string,
  userEmail?: string | null,
  userId?: string,
): Promise<ProjectHostingSubscriptionView> {
  const plans = await getHostingPlansCatalog();
  const exempt = Boolean(userId && isAdminOrDeveloper(userEmail, userId));

  let row: typeof schema.projectHostingSubscriptions.$inferSelect | null = null;
  try {
    const [found] = await db()
      .select()
      .from(schema.projectHostingSubscriptions)
      .where(eq(schema.projectHostingSubscriptions.projectId, projectId))
      .limit(1);
    row = found ?? null;
  } catch {
    row = null;
  }

  const now = Date.now();
  const expiresMs = row ? row.expiresAt.getTime() : 0;
  const active = Boolean(row && expiresMs > now);
  const daysRemaining = active ? Math.max(1, Math.ceil((expiresMs - now) / 86_400_000)) : 0;

  return {
    active,
    cycle: row ? row.cycle : null,
    expiresAt: row ? row.expiresAt.toISOString() : null,
    daysRemaining,
    paidToman: row ? Number(row.paidToman ?? 0) : 0,
    exempt,
    plans,
  };
}

/**
 * Atomically deducts the hosting cycle price from the user's Toman wallet ledger
 * and activates or extends `project_hosting_subscriptions` + `managed_publishes`.
 */
export async function activateHostingWithWallet(
  userId: string,
  projectId: string,
  cycle: HostingCycle,
): Promise<{ expiresAt: string; cycle: HostingCycle; paidToman: number }> {
  const priceToman = await priceForHostingCycle(cycle);
  if (!Number.isSafeInteger(priceToman) || priceToman < 1_000) {
    throw new HttpError(400, "تعرفهٔ استقرار این دوره پیکربندی نشده است.");
  }
  const days = HOSTING_CYCLE_DAYS[cycle];
  const ref = `hosting:${projectId}:${randomUUID()}`;

  const result = await db().transaction(async (tx) => {
    // Lock user row to prevent concurrent wallet double-spend
    await tx.execute(sql`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`);
    const balRows = await tx.execute(
      sql`SELECT COALESCE(SUM(amount_toman), 0)::bigint AS bal FROM wallet_ledger WHERE user_id = ${userId}::uuid`,
    );
    const rawBal = Array.isArray(balRows)
      ? (balRows[0] as { bal?: unknown } | undefined)?.bal
      : ((balRows as { rows?: Array<{ bal?: unknown }> }).rows?.[0]?.bal ?? 0);
    const balance = Number(rawBal ?? 0);

    if (balance < priceToman) {
      throw new HttpError(
        402,
        `موجودی کیف پول (${balance.toLocaleString("fa-IR")} تومان) برای فعال‌سازی استقرار ${priceToman.toLocaleString("fa-IR")} تومانی کافی نیست.`,
      );
    }

    await tx.execute(sql`
      INSERT INTO wallet_ledger(user_id, amount_toman, kind, reference, note)
      VALUES(${userId}::uuid, ${-priceToman}, 'settle', ${ref}, ${`استقرار زیردامنه (${cycle}) پروژه ${projectId}`})
    `);

    const subRows = await tx.execute(sql`
      INSERT INTO project_hosting_subscriptions(project_id, cycle, expires_at, paid_toman, updated_at)
      VALUES(
        ${projectId}::uuid,
        ${cycle},
        now() + make_interval(days => ${days}),
        ${priceToman},
        now()
      )
      ON CONFLICT (project_id) DO UPDATE SET
        cycle = EXCLUDED.cycle,
        expires_at = GREATEST(project_hosting_subscriptions.expires_at, now()) + make_interval(days => ${days}),
        paid_toman = project_hosting_subscriptions.paid_toman + ${priceToman},
        updated_at = now()
      RETURNING expires_at
    `);
    const nextExpiryRaw = Array.isArray(subRows)
      ? (subRows[0] as { expires_at?: Date | string } | undefined)?.expires_at
      : (subRows as { rows?: Array<{ expires_at?: Date | string }> }).rows?.[0]?.expires_at;
    const nextExpiry = nextExpiryRaw ? new Date(nextExpiryRaw) : new Date(Date.now() + days * 86_400_000);

    await tx.execute(sql`
      UPDATE managed_publishes
      SET hosting_cycle = ${cycle},
          hosting_expires_at = ${nextExpiry.toISOString()}::timestamptz,
          hosting_paid_toman = COALESCE(hosting_paid_toman, 0) + ${priceToman},
          updated_at = now()
      WHERE project_id = ${projectId}::uuid
    `);

    return {
      expiresAt: nextExpiry.toISOString(),
      cycle,
      paidToman: priceToman,
    };
  });

  // Also ensure queryRows cache isn't stale if needed
  void queryRows;
  return result;
}
