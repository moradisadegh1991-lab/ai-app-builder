import { sql } from "drizzle-orm";
import type { PlanId } from "../db/schema";
import { queryRows } from "../workflows/sql";

export interface RawRevenueSnapshot {
  windowDays: number;
  fixedCostTargetToman: number | null;
  users: {
    total: number;
    newInWindow: number;
  };
  subscriptions: {
    plus: number;
    pro: number;
    max: number;
  };
  paymentsWindow: {
    paidToman: number;
    paidUsdCents: number;
    paidOrders: number;
    paidTomanOrders?: number;
    paidUsdOrders?: number;
    pendingOrders: number;
    failedOrders: number;
    payingCustomers: number;
  };
  paymentsAllTime: {
    paidToman: number;
    paidUsdCents: number;
    paidOrders: number;
    payingCustomers: number;
  };
  aiUsageWindow: {
    estimatedCostToman: number;
    heldReserveToman: number;
    pricedPlatformCalls: number;
    unpricedPlatformCalls: number;
    byokCalls: number;
    platformInputTokens: number;
    platformOutputTokens: number;
  };
  deliveryWindow: {
    projectsCreated: number;
    websitesCreated: number;
    appsCreated: number;
    runsSucceeded: number;
    runsFailed: number;
    runsActive: number;
    avgDeliverySeconds: number | null;
    apkBuildsSucceeded: number;
    apkBuildsFailed: number;
  };
  modelBreakdown: {
    provider: string;
    model: string;
    calls: number;
    unpricedCalls: number;
    tokens: number;
    estimatedCostToman: number;
  }[];
  recentPaidOrders: {
    id: string;
    plan: PlanId;
    provider: string;
    amount: number;
    currency: string;
    paidAt: string | null;
  }[];
}

export interface RevenueDashboardMetrics extends RawRevenueSnapshot {
  activePaidSubscribers: number;
  conversionRatePct: number;
  totalAttributedPlatformCostToman: number;
  contributionMarginToman: number;
  marginReconciled: boolean;
  costPerSucceededRunToman: number | null;
  avgOrderToman: number | null;
  avgOrderUsdCents: number | null;
  workflowSuccessRatePct: number | null;
  breakEvenProgressPct: number | null;
}

export function parseFixedCostTarget(raw = process.env.MONTHLY_FIXED_COST_TOMAN): number | null {
  if (!raw || !/^\d{1,12}$/.test(raw.trim())) return null;
  const value = Number(raw.trim());
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

/**
 * Pure unit-economics calculator.
 * Never mixes IRT and USD without an audited invoice rate, and never hides unpriced platform AI calls.
 */
export function computeRevenueMetrics(snapshot: RawRevenueSnapshot): RevenueDashboardMetrics {
  const activePaidSubscribers =
    snapshot.subscriptions.plus + snapshot.subscriptions.pro + snapshot.subscriptions.max;

  const conversionRatePct =
    snapshot.users.total > 0
      ? Math.round((snapshot.paymentsAllTime.payingCustomers / snapshot.users.total) * 1000) / 10
      : 0;

  // Held reservations represent in-flight or uncertain calls that conservatively lock budget.
  const totalAttributedPlatformCostToman =
    snapshot.aiUsageWindow.estimatedCostToman + snapshot.aiUsageWindow.heldReserveToman;

  const contributionMarginToman =
    snapshot.paymentsWindow.paidToman - totalAttributedPlatformCostToman;

  const marginReconciled =
    snapshot.aiUsageWindow.unpricedPlatformCalls === 0 &&
    snapshot.aiUsageWindow.heldReserveToman === 0;

  const costPerSucceededRunToman =
    snapshot.deliveryWindow.runsSucceeded > 0
      ? Math.round(totalAttributedPlatformCostToman / snapshot.deliveryWindow.runsSucceeded)
      : null;

  const tomanOrderCount =
    snapshot.paymentsWindow.paidTomanOrders !== undefined
      ? snapshot.paymentsWindow.paidTomanOrders
      : snapshot.paymentsWindow.paidUsdCents === 0
        ? snapshot.paymentsWindow.paidOrders
        : 0;

  const avgOrderToman =
    snapshot.paymentsWindow.paidToman > 0 && tomanOrderCount > 0
      ? Math.round(snapshot.paymentsWindow.paidToman / tomanOrderCount)
      : null;

  const usdOrderCount =
    snapshot.paymentsWindow.paidUsdOrders !== undefined
      ? snapshot.paymentsWindow.paidUsdOrders
      : snapshot.paymentsWindow.paidToman === 0
        ? snapshot.paymentsWindow.paidOrders
        : 0;

  const avgOrderUsdCents =
    snapshot.paymentsWindow.paidUsdCents > 0 && usdOrderCount > 0
      ? Math.round(snapshot.paymentsWindow.paidUsdCents / usdOrderCount)
      : null;

  const completedRuns = snapshot.deliveryWindow.runsSucceeded + snapshot.deliveryWindow.runsFailed;
  const workflowSuccessRatePct =
    completedRuns > 0
      ? Math.round((snapshot.deliveryWindow.runsSucceeded / completedRuns) * 1000) / 10
      : null;

  const breakEvenProgressPct =
    snapshot.fixedCostTargetToman && snapshot.fixedCostTargetToman > 0
      ? Math.max(0, Math.min(100, Math.round((contributionMarginToman / snapshot.fixedCostTargetToman) * 100)))
      : null;

  return {
    ...snapshot,
    activePaidSubscribers,
    conversionRatePct,
    totalAttributedPlatformCostToman,
    contributionMarginToman,
    marginReconciled,
    costPerSucceededRunToman,
    avgOrderToman,
    avgOrderUsdCents,
    workflowSuccessRatePct,
    breakEvenProgressPct,
  };
}

function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  // Prevent CSV spreadsheet formula injection when opened in Excel/Sheets.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) return `"${s.replaceAll('"', '""')}"`;
  return s;
}

/**
 * Generates an Excel-friendly UTF-8 BOM CSV accounting export of summary KPIs
 * and recent paid ledger entries.
 */
export function formatRevenueCsv(metrics: RevenueDashboardMetrics): string {
  const lines: string[] = [
    "section,metric_or_id,value_or_provider,plan,amount,currency,timestamp",
    [
      "summary",
      "window_days",
      metrics.windowDays,
      "",
      metrics.windowDays,
      "days",
      "",
    ]
      .map(csvCell)
      .join(","),
    [
      "summary",
      "paid_revenue_toman",
      metrics.paymentsWindow.paidToman,
      "",
      metrics.paymentsWindow.paidToman,
      "IRT",
      "",
    ]
      .map(csvCell)
      .join(","),
    [
      "summary",
      "paid_revenue_usd",
      (metrics.paymentsWindow.paidUsdCents / 100).toFixed(2),
      "",
      (metrics.paymentsWindow.paidUsdCents / 100).toFixed(2),
      "USD",
      "",
    ]
      .map(csvCell)
      .join(","),
    [
      "summary",
      "platform_ai_cost_toman",
      metrics.totalAttributedPlatformCostToman,
      "",
      metrics.totalAttributedPlatformCostToman,
      "IRT",
      "",
    ]
      .map(csvCell)
      .join(","),
    [
      "summary",
      "contribution_margin_toman",
      metrics.contributionMarginToman,
      "",
      metrics.contributionMarginToman,
      "IRT",
      "",
    ]
      .map(csvCell)
      .join(","),
    [
      "summary",
      "active_paid_subscribers",
      metrics.activePaidSubscribers,
      "",
      metrics.activePaidSubscribers,
      "users",
      "",
    ]
      .map(csvCell)
      .join(","),
    [
      "summary",
      "margin_reconciled",
      metrics.marginReconciled ? "yes" : "no",
      "",
      "",
      "",
      "",
    ]
      .map(csvCell)
      .join(","),
  ];

  for (const order of metrics.recentPaidOrders) {
    const displayAmount =
      order.currency === "usd" ? (order.amount / 100).toFixed(2) : order.amount;
    lines.push(
      [
        "ledger",
        order.id,
        order.provider,
        order.plan,
        displayAmount,
        order.currency.toUpperCase(),
        order.paidAt ?? "",
      ]
        .map(csvCell)
        .join(","),
    );
  }

  return `\uFEFF${lines.join("\n")}\n`;
}

export async function loadRevenueDashboard(windowDays = 30): Promise<RevenueDashboardMetrics> {
  const safeDays = Math.min(365, Math.max(1, Math.trunc(windowDays)));
  const sinceIso = new Date(Date.now() - safeDays * 24 * 60 * 60_000).toISOString();

  const [
    [userRow],
    subRows,
    [payWinRow],
    [payAllRow],
    [aiRow],
    [heldRow],
    [projRow],
    [runRow],
    [buildRow],
    modelRows,
    recentOrderRows,
  ] = await Promise.all([
    queryRows<{ total: number; new_in_window: number }>(sql`
      select count(*)::int as total,
             count(*) filter (where created_at >= ${sinceIso}::timestamptz)::int as new_in_window
      from users
    `),
    queryRows<{ plan: PlanId; active_count: number }>(sql`
      select plan, count(*)::int as active_count
      from subscriptions
      where current_period_end > now() and plan in ('plus', 'pro', 'max')
      group by plan
    `),
    queryRows<{
      paid_toman: string | number;
      paid_usd_cents: string | number;
      paid_orders: number;
      paid_toman_orders: number;
      paid_usd_orders: number;
      pending_orders: number;
      failed_orders: number;
      paying_customers: number;
    }>(sql`
      select coalesce(sum(amount) filter (where status = 'paid' and currency = 'IRT'), 0)::bigint as paid_toman,
             coalesce(sum(amount) filter (where status = 'paid' and currency = 'usd'), 0)::bigint as paid_usd_cents,
             count(*) filter (where status = 'paid')::int as paid_orders,
             count(*) filter (where status = 'paid' and currency = 'IRT')::int as paid_toman_orders,
             count(*) filter (where status = 'paid' and currency = 'usd')::int as paid_usd_orders,
             count(*) filter (where status = 'pending')::int as pending_orders,
             count(*) filter (where status = 'failed')::int as failed_orders,
             count(distinct user_id) filter (where status = 'paid')::int as paying_customers
      from payments
      where created_at >= ${sinceIso}::timestamptz
    `),
    queryRows<{
      paid_toman: string | number;
      paid_usd_cents: string | number;
      paid_orders: number;
      paying_customers: number;
    }>(sql`
      select coalesce(sum(amount) filter (where status = 'paid' and currency = 'IRT'), 0)::bigint as paid_toman,
             coalesce(sum(amount) filter (where status = 'paid' and currency = 'usd'), 0)::bigint as paid_usd_cents,
             count(*) filter (where status = 'paid')::int as paid_orders,
             count(distinct user_id) filter (where status = 'paid')::int as paying_customers
      from payments
    `),
    queryRows<{
      estimated_cost_toman: string | number;
      priced_platform_calls: number;
      unpriced_platform_calls: number;
      byok_calls: number;
      platform_input_tokens: string | number;
      platform_output_tokens: string | number;
    }>(sql`
      select coalesce(sum(estimated_cost_toman) filter (where used_platform_key), 0)::bigint as estimated_cost_toman,
             count(*) filter (where used_platform_key and estimated_cost_toman is not null)::int as priced_platform_calls,
             count(*) filter (where used_platform_key and estimated_cost_toman is null)::int as unpriced_platform_calls,
             count(*) filter (where not used_platform_key)::int as byok_calls,
             coalesce(sum(input_tokens) filter (where used_platform_key), 0)::bigint as platform_input_tokens,
             coalesce(sum(output_tokens) filter (where used_platform_key), 0)::bigint as platform_output_tokens
      from usage_records
      where created_at >= ${sinceIso}::timestamptz
    `),
    queryRows<{ held_toman: string | number }>(sql`
      select coalesce(sum(reserved_toman), 0)::bigint as held_toman
      from usage_reservations
      where used_platform_key and state = 'held' and created_at >= ${sinceIso}::timestamptz
    `),
    queryRows<{ total: number; websites: number; apps: number }>(sql`
      select count(*)::int as total,
             count(*) filter (where kind = 'website')::int as websites,
             count(*) filter (where kind = 'app')::int as apps
      from projects
      where created_at >= ${sinceIso}::timestamptz
    `),
    queryRows<{
      succeeded: number;
      failed: number;
      active: number;
      avg_seconds: number | null;
    }>(sql`
      select count(*) filter (where status = 'succeeded')::int as succeeded,
             count(*) filter (where status = 'failed')::int as failed,
             count(*) filter (where status in ('queued', 'running'))::int as active,
             round(avg(extract(epoch from (finished_at - created_at))) filter (where status = 'succeeded' and finished_at is not null))::int as avg_seconds
      from workflow_runs
      where created_at >= ${sinceIso}::timestamptz
    `),
    queryRows<{ succeeded: number; failed: number }>(sql`
      select count(*) filter (where conclusion = 'success')::int as succeeded,
             count(*) filter (where conclusion in ('failure', 'cancelled', 'timed_out'))::int as failed
      from build_jobs
      where created_at >= ${sinceIso}::timestamptz
    `),
    queryRows<{
      provider: string;
      model: string;
      calls: number;
      unpriced_calls: number;
      tokens: string | number;
      estimated_cost_toman: string | number;
    }>(sql`
      select provider,
             model,
             count(*)::int as calls,
             count(*) filter (where estimated_cost_toman is null)::int as unpriced_calls,
             coalesce(sum(input_tokens + output_tokens), 0)::bigint as tokens,
             coalesce(sum(estimated_cost_toman), 0)::bigint as estimated_cost_toman
      from usage_records
      where used_platform_key and created_at >= ${sinceIso}::timestamptz
      group by provider, model
      order by coalesce(sum(estimated_cost_toman), 0) desc, count(*) desc
      limit 12
    `),
    queryRows<{
      id: string;
      plan: PlanId;
      provider: string;
      amount: number;
      currency: string;
      paid_at: Date | string | null;
    }>(sql`
      select id, plan, provider, amount, currency, coalesce(paid_at, updated_at) as paid_at
      from payments
      where status = 'paid'
      order by coalesce(paid_at, updated_at) desc
      limit 10
    `),
  ]);

  const subscriptions = { plus: 0, pro: 0, max: 0 };
  for (const row of subRows) {
    if (row.plan === "plus" || row.plan === "pro" || row.plan === "max") {
      subscriptions[row.plan] = Number(row.active_count ?? 0);
    }
  }

  return computeRevenueMetrics({
    windowDays: safeDays,
    fixedCostTargetToman: parseFixedCostTarget(),
    users: {
      total: Number(userRow?.total ?? 0),
      newInWindow: Number(userRow?.new_in_window ?? 0),
    },
    subscriptions,
    paymentsWindow: {
      paidToman: Number(payWinRow?.paid_toman ?? 0),
      paidUsdCents: Number(payWinRow?.paid_usd_cents ?? 0),
      paidOrders: Number(payWinRow?.paid_orders ?? 0),
      paidTomanOrders: Number(payWinRow?.paid_toman_orders ?? 0),
      paidUsdOrders: Number(payWinRow?.paid_usd_orders ?? 0),
      pendingOrders: Number(payWinRow?.pending_orders ?? 0),
      failedOrders: Number(payWinRow?.failed_orders ?? 0),
      payingCustomers: Number(payWinRow?.paying_customers ?? 0),
    },
    paymentsAllTime: {
      paidToman: Number(payAllRow?.paid_toman ?? 0),
      paidUsdCents: Number(payAllRow?.paid_usd_cents ?? 0),
      paidOrders: Number(payAllRow?.paid_orders ?? 0),
      payingCustomers: Number(payAllRow?.paying_customers ?? 0),
    },
    aiUsageWindow: {
      estimatedCostToman: Number(aiRow?.estimated_cost_toman ?? 0),
      heldReserveToman: Number(heldRow?.held_toman ?? 0),
      pricedPlatformCalls: Number(aiRow?.priced_platform_calls ?? 0),
      unpricedPlatformCalls: Number(aiRow?.unpriced_platform_calls ?? 0),
      byokCalls: Number(aiRow?.byok_calls ?? 0),
      platformInputTokens: Number(aiRow?.platform_input_tokens ?? 0),
      platformOutputTokens: Number(aiRow?.platform_output_tokens ?? 0),
    },
    deliveryWindow: {
      projectsCreated: Number(projRow?.total ?? 0),
      websitesCreated: Number(projRow?.websites ?? 0),
      appsCreated: Number(projRow?.apps ?? 0),
      runsSucceeded: Number(runRow?.succeeded ?? 0),
      runsFailed: Number(runRow?.failed ?? 0),
      runsActive: Number(runRow?.active ?? 0),
      avgDeliverySeconds: runRow?.avg_seconds != null ? Number(runRow.avg_seconds) : null,
      apkBuildsSucceeded: Number(buildRow?.succeeded ?? 0),
      apkBuildsFailed: Number(buildRow?.failed ?? 0),
    },
    modelBreakdown: modelRows.map((row) => ({
      provider: row.provider,
      model: row.model,
      calls: Number(row.calls ?? 0),
      unpricedCalls: Number(row.unpriced_calls ?? 0),
      tokens: Number(row.tokens ?? 0),
      estimatedCostToman: Number(row.estimated_cost_toman ?? 0),
    })),
    recentPaidOrders: recentOrderRows.map((row) => ({
      id: row.id,
      plan: row.plan,
      provider: row.provider,
      amount: Number(row.amount ?? 0),
      currency: row.currency,
      paidAt: row.paid_at ? new Date(row.paid_at).toISOString() : null,
    })),
  });
}
