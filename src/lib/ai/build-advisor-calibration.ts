import { sql } from "drizzle-orm";
import { queryRows } from "../workflows/sql";
import {
  BUILD_PROFILE_MODEL_REVISION,
  BUILD_QUALITY_PROFILES,
  type BuildQualityProfileId,
  type ComplexityLevel,
  type HistoricalProfileStats,
} from "./build-advisor";

interface CalibrationRunRow {
  quality_profile: string;
  run_status: string;
  eval0_status: string | null;
  total_cost_toman: string | number | null;
  total_tokens: string | number | null;
}

const VALID_PROFILES = new Set<string>(BUILD_QUALITY_PROFILES);

function quantile(sorted: number[], q: number): number | null {
  if (sorted.length === 0) return null;
  const idx = (sorted.length - 1) * q;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo]!;
  return Math.round(sorted[lo]! * (1 - (idx - lo)) + sorted[hi]! * (idx - lo));
}

/**
 * Loads recent (last 90 days, up to 400 completed runs) empirical outcomes and settled Toman costs
 * grouped by `qualityProfile` for a given workflow `kind` and `complexityLevel`.
 *
 * Fails open to `{}` if the database is unavailable or contains no matching history.
 */
export async function loadAdvisorCalibrationStats(
  kind: "spec" | "code",
  complexityLevel: ComplexityLevel,
): Promise<Partial<Record<BuildQualityProfileId, HistoricalProfileStats>>> {
  try {
    const rows = await queryRows<CalibrationRunRow>(sql`
      with recent_runs as (
        select
          r.id,
          r.status as run_status,
          r.input->>'qualityProfile' as quality_profile
        from workflow_runs r
        where r.status in ('succeeded', 'failed')
          and r.input->>'kind' = ${kind}
          and r.input->'advisorMeta'->>'modelRevision' = ${String(BUILD_PROFILE_MODEL_REVISION)}
          and r.input->'advisorMeta'->>'complexityLevel' = ${complexityLevel}
          and r.input->>'qualityProfile' in ('economy', 'balanced', 'precise', 'flagship')
          and r.created_at >= now() - interval '90 days'
        order by r.created_at desc
        limit 400
      ),
      run_usage as (
        select
          u.run_id,
          case when count(*) = count(u.estimated_cost_toman) then sum(u.estimated_cost_toman)::bigint end as total_cost_toman,
          sum(coalesce(u.input_tokens, 0) + coalesce(u.output_tokens, 0))::bigint as total_tokens
        from usage_records u
        join recent_runs rr on rr.id = u.run_id
        group by u.run_id
      )
      select
        rr.quality_profile,
        rr.run_status,
        e.status as eval0_status,
        ru.total_cost_toman,
        ru.total_tokens
      from recent_runs rr
      left join evaluations e on e.run_id = rr.id and e.round = 0
      left join run_usage ru on ru.run_id = rr.id
    `);

    const buckets = new Map<
      BuildQualityProfileId,
      {
        sampleCount: number;
        firstPassSuccessCount: number;
        succeededCount: number;
        costs: number[];
        tokens: number[];
      }
    >();

    for (const row of rows) {
      if (!VALID_PROFILES.has(row.quality_profile)) continue;
      const profile = row.quality_profile as BuildQualityProfileId;
      let bucket = buckets.get(profile);
      if (!bucket) {
        bucket = { sampleCount: 0, firstPassSuccessCount: 0, succeededCount: 0, costs: [], tokens: [] };
        buckets.set(profile, bucket);
      }
      bucket.sampleCount += 1;
      if (row.run_status === "succeeded") {
        bucket.succeededCount += 1;
      }
      const firstPassOk =
        kind === "code"
          ? row.eval0_status === "passed" || (row.eval0_status === null && row.run_status === "succeeded")
          : row.run_status === "succeeded";
      if (firstPassOk) {
        bucket.firstPassSuccessCount += 1;
      }
      const cost = Number(row.total_cost_toman ?? 0);
      if (Number.isFinite(cost) && cost > 0) {
        bucket.costs.push(cost);
      }
      const tok = Number(row.total_tokens ?? 0);
      if (Number.isFinite(tok) && tok > 0) {
        bucket.tokens.push(tok);
      }
    }

    const stats: Partial<Record<BuildQualityProfileId, HistoricalProfileStats>> = {};
    for (const [profile, bucket] of buckets) {
      bucket.costs.sort((a, b) => a - b);
      const avgCostToman =
        bucket.costs.length > 0
          ? Math.round(bucket.costs.reduce((sum, v) => sum + v, 0) / bucket.costs.length)
          : null;
      const avgTotalTokens =
        bucket.tokens.length > 0
          ? Math.round(bucket.tokens.reduce((sum, v) => sum + v, 0) / bucket.tokens.length)
          : null;
      stats[profile] = {
        sampleCount: bucket.sampleCount,
        firstPassSuccessCount: bucket.firstPassSuccessCount,
        succeededCount: bucket.succeededCount,
        avgCostToman,
        p25CostToman: quantile(bucket.costs, 0.25),
        p75CostToman: quantile(bucket.costs, 0.75),
        avgTotalTokens,
      };
    }
    return stats;
  } catch {
    return {};
  }
}
