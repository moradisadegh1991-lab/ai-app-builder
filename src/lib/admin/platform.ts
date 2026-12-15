import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getEffectivePlan } from "@/lib/billing/effective-plans";
import { WINDOW_HOURS } from "@/lib/billing/plans";
import { effectiveTokenLimits } from "@/lib/billing/subscription";
import { creditBalances } from "@/lib/billing/token-credits";
import { db, schema } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { isDeveloperEmail } from "@/lib/platform/developer";
import { queryRows } from "@/lib/workflows/sql";

export interface AdminUserRow {
  id: string;
  email: string;
  name: string | null;
  githubLogin: string | null;
  plan: schema.PlanId;
  planExpiresAt: string | null;
  projectCount: number;
  totalTokens: number;
  windowTokensUsed: number;
  windowLimit: number;
  weekTokensUsed: number;
  weekLimit: number;
  /** Remaining purchased/granted token credit. */
  creditTokens: number;
  paidToman: number;
  paidUsdCents: number;
  createdAt: string;
}

export interface AdminWorkflowRow {
  id: string;
  projectId: string;
  projectName: string;
  userEmail: string;
  kind: string;
  provider: string;
  status: string;
  attempts: number;
  isStuck: boolean;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
}

export interface AdminWorkflowSummary {
  queued: number;
  running: number;
  stuck: number;
  succeeded24h: number;
  failed24h: number;
  runs: AdminWorkflowRow[];
}

export const adminPlanUpdateSchema = z.object({
  userId: z.string().uuid(),
  plan: z.enum(["free", "plus", "pro", "max"]),
  days: z.number().int().min(1).max(365).default(30),
});

export async function loadAdminUsers(search = "", limit = 100): Promise<AdminUserRow[]> {
  const clean = search.trim().toLowerCase();
  const safeLimit = Math.min(200, Math.max(1, limit));

  const rows = await queryRows<{
    id: string;
    email: string;
    name: string | null;
    github_login: string | null;
    sub_plan: schema.PlanId | null;
    sub_end: string | Date | null;
    project_count: number | string;
    total_tokens: number | string;
    window_tokens: number | string;
    week_tokens: number | string;
    paid_toman: number | string;
    paid_usd_cents: number | string;
    created_at: string | Date;
  }>(sql`
    select
      u.id,
      u.email,
      u.name,
      u.github_login,
      case when s.current_period_end > now() then s.plan else null end as sub_plan,
      case when s.current_period_end > now() then s.current_period_end else null end as sub_end,
      coalesce((select count(*) from projects p where p.user_id = u.id), 0)::int as project_count,
      coalesce((select sum(ur.input_tokens + ur.output_tokens) from usage_records ur where ur.user_id = u.id), 0)::bigint as total_tokens,
      coalesce((select sum(ur.input_tokens + ur.output_tokens) from usage_records ur where ur.user_id = u.id and ur.used_platform_key = true and not ur.credit_funded and ur.created_at >= now() - make_interval(hours => ${WINDOW_HOURS})), 0)::bigint as window_tokens,
      coalesce((select sum(ur.input_tokens + ur.output_tokens) from usage_records ur where ur.user_id = u.id and ur.used_platform_key = true and not ur.credit_funded and ur.created_at >= now() - interval '7 days'), 0)::bigint as week_tokens,
      coalesce((select sum(pay.amount) from payments pay where pay.user_id = u.id and pay.status = 'paid' and pay.currency = 'IRT'), 0)::bigint as paid_toman,
      coalesce((select sum(pay.amount) from payments pay where pay.user_id = u.id and pay.status = 'paid' and pay.currency = 'usd'), 0)::bigint as paid_usd_cents,
      u.created_at
    from users u
    left join subscriptions s on s.user_id = u.id
    where (${clean === ""} or lower(u.email) like ${`%${clean}%`} or lower(coalesce(u.name, '')) like ${`%${clean}%`})
    order by u.created_at desc
    limit ${safeLimit}
  `);

  const credits = await creditBalances(rows.map((r) => r.id));
  return rows.map((r) => {
    const planId: schema.PlanId = r.sub_plan ?? "free";
    const planDef = getEffectivePlan(planId);
    const isDev = isDeveloperEmail(r.email);
    const limits = effectiveTokenLimits(r.id, planDef, isDev);
    return {
      id: r.id,
      email: r.email,
      name: r.name,
      githubLogin: r.github_login,
      plan: planId,
      planExpiresAt: r.sub_end ? new Date(r.sub_end).toISOString() : null,
      projectCount: Number(r.project_count ?? 0),
      totalTokens: Number(r.total_tokens ?? 0),
      windowTokensUsed: Number(r.window_tokens ?? 0),
      windowLimit: limits.windowTokens,
      weekTokensUsed: Number(r.week_tokens ?? 0),
      weekLimit: limits.weeklyTokens,
      creditTokens: Math.max(0, credits.get(r.id) ?? 0),
      paidToman: Number(r.paid_toman ?? 0),
      paidUsdCents: Number(r.paid_usd_cents ?? 0),
      createdAt: new Date(r.created_at).toISOString(),
    };
  });
}

export async function setUserSubscriptionPlan(input: z.infer<typeof adminPlanUpdateSchema>) {
  const parsed = adminPlanUpdateSchema.parse(input);
  const database = db();

  const [existingUser] = await database
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.id, parsed.userId))
    .limit(1);

  if (!existingUser) throw new HttpError(404, "کاربر موردنظر پیدا نشد.");

  if (parsed.plan === "free") {
    await database.delete(schema.subscriptions).where(eq(schema.subscriptions.userId, parsed.userId));
    return { userId: parsed.userId, plan: "free" as const, currentPeriodEnd: null };
  }

  const end = new Date(Date.now() + parsed.days * 86_400_000);
  await database
    .insert(schema.subscriptions)
    .values({
      userId: parsed.userId,
      plan: parsed.plan,
      currentPeriodEnd: end,
    })
    .onConflictDoUpdate({
      target: schema.subscriptions.userId,
      set: {
        plan: parsed.plan,
        currentPeriodEnd: end,
        updatedAt: new Date(),
      },
    });

  return { userId: parsed.userId, plan: parsed.plan, currentPeriodEnd: end.toISOString() };
}

export async function loadAdminWorkflows(limit = 60): Promise<AdminWorkflowSummary> {
  const safeLimit = Math.min(200, Math.max(1, limit));

  const [countsRow] = await queryRows<{
    queued: number | string;
    running: number | string;
    stuck: number | string;
    succeeded_24h: number | string;
    failed_24h: number | string;
  }>(sql`
    select
      count(*) filter (where status = 'queued')::int as queued,
      count(*) filter (where status = 'running')::int as running,
      count(*) filter (where status = 'running' and lease_expires_at < now())::int as stuck,
      count(*) filter (where status = 'succeeded' and created_at >= now() - interval '24 hours')::int as succeeded_24h,
      count(*) filter (where status = 'failed' and created_at >= now() - interval '24 hours')::int as failed_24h
    from workflow_runs
  `);

  const rows = await queryRows<{
    id: string;
    project_id: string;
    project_name: string | null;
    user_email: string | null;
    input: { kind?: string; provider?: string } | null;
    status: string;
    attempts: number;
    is_stuck: boolean;
    error: string | null;
    created_at: string | Date;
    finished_at: string | Date | null;
  }>(sql`
    select
      w.id,
      w.project_id,
      p.name as project_name,
      u.email as user_email,
      w.input,
      w.status,
      w.attempts,
      (w.status = 'running' and w.lease_expires_at < now()) as is_stuck,
      w.error,
      w.created_at,
      w.finished_at
    from workflow_runs w
    left join projects p on p.id = w.project_id
    left join users u on u.id = w.user_id
    order by w.created_at desc
    limit ${safeLimit}
  `);

  return {
    queued: Number(countsRow?.queued ?? 0),
    running: Number(countsRow?.running ?? 0),
    stuck: Number(countsRow?.stuck ?? 0),
    succeeded24h: Number(countsRow?.succeeded_24h ?? 0),
    failed24h: Number(countsRow?.failed_24h ?? 0),
    runs: rows.map((r) => ({
      id: r.id,
      projectId: r.project_id,
      projectName: r.project_name ?? "پروژه حذف‌شده",
      userEmail: r.user_email ?? "—",
      kind: r.input?.kind ?? "code",
      provider: r.input?.provider ?? "openai",
      status: r.status,
      attempts: Number(r.attempts ?? 0),
      isStuck: Boolean(r.is_stuck),
      error: r.error,
      createdAt: new Date(r.created_at).toISOString(),
      finishedAt: r.finished_at ? new Date(r.finished_at).toISOString() : null,
    })),
  };
}

export async function cancelAdminWorkflow(runId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(runId)) throw new HttpError(400, "شناسه اجرا نامعتبر است.");

  const [run] = await db()
    .select()
    .from(schema.workflowRuns)
    .where(eq(schema.workflowRuns.id, runId))
    .orderBy(desc(schema.workflowRuns.createdAt))
    .limit(1);

  if (!run) throw new HttpError(404, "اجرای موردنظر پیدا نشد.");
  if (!["queued", "running"].includes(run.status)) {
    throw new HttpError(409, "فقط اجراهای در صف یا در حال اجرا قابل توقف هستند.");
  }

  await queryRows(sql`
    with cancelled as (
      update workflow_runs
      set status = 'cancelled',
          error = 'توسط مدیر پلتفرم متوقف شد.',
          finished_at = now(),
          updated_at = now()
      where id = ${runId} and status in ('queued', 'running')
      returning project_id, previous_status
    )
    update projects
    set status = cancelled.previous_status,
        updated_at = now()
    from cancelled
    where projects.id = cancelled.project_id
  `);

  return { ok: true, runId };
}
