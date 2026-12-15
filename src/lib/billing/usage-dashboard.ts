import { sql } from "drizzle-orm";
import { queryRows } from "@/lib/workflows/sql";
import { tomanToUsdt } from "./currency";

export type UsageWindowDays = 7 | 14 | 30;

export interface DailyUsagePoint {
  date: string;
  calls: number;
  tokens: number;
  costToman: number;
}

export interface ModelUsageBreakdown {
  model: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  costToman: number;
}

export interface ProjectUsageBreakdown {
  projectId: string | null;
  projectName: string;
  calls: number;
  tokens: number;
  costToman: number;
}

export interface RecentUsageCallRow {
  id: string;
  createdAt: string;
  model: string;
  purpose: string;
  projectName: string | null;
  inputTokens: number;
  outputTokens: number;
  costToman: number;
  walletFunded: boolean;
}

export interface UserUsageDashboardData {
  days: UsageWindowDays;
  totalCalls: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCostToman: number;
  daily: DailyUsagePoint[];
  byModel: ModelUsageBreakdown[];
  byProject: ProjectUsageBreakdown[];
  recentCalls: RecentUsageCallRow[];
}

export function normalizeUsageDays(raw: string | number | null | undefined): UsageWindowDays {
  const n = Number(raw);
  if (n === 7) return 7;
  if (n === 14) return 14;
  return 30;
}

/** Loads a user's pay-as-you-go AI usage & cost breakdown strictly scoped to `userId`. */
export async function loadUserUsageDashboard(
  userId: string,
  days: UsageWindowDays = 30,
): Promise<UserUsageDashboardData> {
  const [dailyRows, modelRows, projectRows, recentRows] = await Promise.all([
    queryRows<{ day: string; calls: number; tokens: number; cost: number }>(sql`
      select
        to_char(date_trunc('day', created_at at time zone 'UTC'), 'YYYY-MM-DD') as day,
        count(*)::int as calls,
        coalesce(sum(input_tokens + output_tokens), 0)::bigint as tokens,
        coalesce(sum(coalesce(estimated_cost_toman, 0)), 0)::bigint as cost
      from usage_records
      where user_id = ${userId}::uuid
        and created_at >= now() - make_interval(days => ${days})
      group by 1
      order by 1 asc
    `),
    queryRows<{ model: string; calls: number; input_tokens: number; output_tokens: number; cost: number }>(sql`
      select
        model,
        count(*)::int as calls,
        coalesce(sum(input_tokens), 0)::bigint as input_tokens,
        coalesce(sum(output_tokens), 0)::bigint as output_tokens,
        coalesce(sum(coalesce(estimated_cost_toman, 0)), 0)::bigint as cost
      from usage_records
      where user_id = ${userId}::uuid
        and created_at >= now() - make_interval(days => ${days})
      group by model
      order by cost desc, calls desc
      limit 15
    `),
    queryRows<{ project_id: string | null; project_name: string | null; calls: number; tokens: number; cost: number }>(sql`
      select
        ur.project_id,
        p.name as project_name,
        count(*)::int as calls,
        coalesce(sum(ur.input_tokens + ur.output_tokens), 0)::bigint as tokens,
        coalesce(sum(coalesce(ur.estimated_cost_toman, 0)), 0)::bigint as cost
      from usage_records ur
      left join projects p on p.id = ur.project_id
      where ur.user_id = ${userId}::uuid
        and ur.created_at >= now() - make_interval(days => ${days})
      group by ur.project_id, p.name
      order by cost desc, calls desc
      limit 15
    `),
    queryRows<{
      id: string;
      created_at: Date | string;
      model: string;
      purpose: string;
      project_name: string | null;
      input_tokens: number;
      output_tokens: number;
      estimated_cost_toman: number | null;
      wallet_funded: boolean;
    }>(sql`
      select
        ur.id,
        ur.created_at,
        ur.model,
        ur.purpose,
        p.name as project_name,
        ur.input_tokens,
        ur.output_tokens,
        ur.estimated_cost_toman,
        ur.wallet_funded
      from usage_records ur
      left join projects p on p.id = ur.project_id
      where ur.user_id = ${userId}::uuid
        and ur.created_at >= now() - make_interval(days => ${days})
      order by ur.created_at desc
      limit 40
    `),
  ]);

  // Zero-fill every day in the requested window for a continuous chart
  const dailyMap = new Map(
    dailyRows.map((r) => [
      r.day,
      {
        date: r.day,
        calls: Number(r.calls ?? 0),
        tokens: Number(r.tokens ?? 0),
        costToman: Number(r.cost ?? 0),
      },
    ]),
  );
  const daily: DailyUsagePoint[] = [];
  const now = new Date();
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - offset));
    const key = d.toISOString().slice(0, 10);
    daily.push(dailyMap.get(key) ?? { date: key, calls: 0, tokens: 0, costToman: 0 });
  }

  const byModel: ModelUsageBreakdown[] = modelRows.map((r) => ({
    model: r.model,
    calls: Number(r.calls ?? 0),
    inputTokens: Number(r.input_tokens ?? 0),
    outputTokens: Number(r.output_tokens ?? 0),
    costToman: Number(r.cost ?? 0),
  }));

  const byProject: ProjectUsageBreakdown[] = projectRows.map((r) => ({
    projectId: r.project_id,
    projectName: r.project_name ?? "عمومی / بدون پروژه",
    calls: Number(r.calls ?? 0),
    tokens: Number(r.tokens ?? 0),
    costToman: Number(r.cost ?? 0),
  }));

  const recentCalls: RecentUsageCallRow[] = recentRows.map((r) => ({
    id: r.id,
    createdAt: new Date(r.created_at).toISOString(),
    model: r.model,
    purpose: r.purpose,
    projectName: r.project_name,
    inputTokens: Number(r.input_tokens ?? 0),
    outputTokens: Number(r.output_tokens ?? 0),
    costToman: Number(r.estimated_cost_toman ?? 0),
    walletFunded: Boolean(r.wallet_funded),
  }));

  const totalCalls = byModel.reduce((sum, r) => sum + r.calls, 0);
  const totalInputTokens = byModel.reduce((sum, r) => sum + r.inputTokens, 0);
  const totalOutputTokens = byModel.reduce((sum, r) => sum + r.outputTokens, 0);
  const totalCostToman = byModel.reduce((sum, r) => sum + r.costToman, 0);

  return {
    days,
    totalCalls,
    totalInputTokens,
    totalOutputTokens,
    totalCostToman,
    daily,
    byModel,
    byProject,
    recentCalls,
  };
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = String(value ?? "");
  // Prevent spreadsheet formula injection (=, +, -, @, tab, CR)
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/** Formats user AI usage records into a formula-safe UTF-8 CSV (with BOM for Excel Persian support). */
export function formatUserUsageCsv(
  rows: RecentUsageCallRow[],
  usdToTomanRate: number | null | undefined,
): string {
  const header = [
    "created_at",
    "project",
    "model",
    "purpose",
    "input_tokens",
    "output_tokens",
    "cost_toman",
    "cost_usdt",
    "funding",
  ].join(",");

  const body = rows.map((row) =>
    [
      escapeCsvCell(row.createdAt),
      escapeCsvCell(row.projectName ?? ""),
      escapeCsvCell(row.model),
      escapeCsvCell(row.purpose),
      escapeCsvCell(row.inputTokens),
      escapeCsvCell(row.outputTokens),
      escapeCsvCell(row.costToman),
      escapeCsvCell(tomanToUsdt(row.costToman, usdToTomanRate).toFixed(4)),
      escapeCsvCell(row.walletFunded ? "wallet" : "plan"),
    ].join(","),
  );

  return `\uFEFF${[header, ...body].join("\n")}\n`;
}
