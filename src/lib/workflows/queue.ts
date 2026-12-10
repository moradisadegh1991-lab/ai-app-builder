import { isAdaptiveModelRoutingEnabled, parseAdaptiveModelAllowlist } from "../ai/adaptive-routing";
import { randomUUID, createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { isDeveloperEmail } from "../platform/developer";
import { db, schema } from "../db";
import { HttpError } from "../http";
import { enforce } from "../rate-limit";
import { queryRows } from "./sql";
import {
  buildQualityProfileSchema,
  parseRunOverrides,
  type AgentTaskInput,
  type RunOverrides,
} from "../agents/contracts";
import { BUILD_PROFILE_MODEL_REVISION, assessProjectComplexity, type BuildQualityProfileId } from "../ai/build-advisor";
import type { AiProviderId } from "../ai/types";
import { WorkflowYield } from "./yield";

/**
 * Bounded per-run execution profile prepared for a fresh Ideayar ("ایده‌یار") build
 * using its already-saved approved specification without touching prior runs/reservations
 * or changing global settings for any other project.
 */
export const IDEAYAR_BOUNDED_FLASH_OVERRIDES: RunOverrides = {
  roleModels: { frontend: "Gemini-2.5-Flash" },
  runHardCapToman: 60_000,
  maxGatewayCalls: 1,
  disableAutoRetry: true,
  disableAutoFallback: true,
};

export interface ClaimedRun {
  id: string;
  project_id: string;
  user_id: string;
  input: AgentTaskInput;
  previous_status: schema.Project["status"];
  base_generation_id: string | null;
  owner_token: string;
  attempts: number;
  max_tokens: number;
}
export const LEASE_SECONDS = 120;

export async function assertProjectIdle(projectId: string) {
  const active = await queryRows(
    sql`select id from workflow_runs where project_id = ${projectId} and status in ('queued','running') limit 1`,
  );
  if (active.length) throw new HttpError(409, "تیم هوش مصنوعی در حال کار روی این پروژه است.");
}

export async function enqueueWorkflow(user: schema.User, project: schema.Project, input: AgentTaskInput, financeQuoteId?: string) {
  if (input.kind !== "spec" && (!project.spec || !project.specApprovedAt))
    throw new HttpError(400, "ابتدا نیازمندی‌ها را تأیید کنید.");
  if ((input.kind === "edit" || input.kind === "fix") && !project.currentGenerationId)
    throw new HttpError(400, "کد قبلی پیدا نشد.");
  const isDev = isDeveloperEmail(user.email);
  const { advisorMeta: _ignoredClientAdvisorMeta, qualityProfile, ...sanitizedInput } = input;
  const complexity = assessProjectComplexity({
    kind: sanitizedInput.kind === "spec" ? "spec" : "code",
    idea: project.idea,
    spec: project.spec,
    textLength: project.idea.length,
    screens: project.spec?.screens.length ?? 1,
    needsBackend: project.spec?.needsBackend ?? project.needsCloud ?? false,
    attachments: project.attachments?.length ?? 0,
    template: project.template,
  });
  let normalizedInput: AgentTaskInput = {
    ...sanitizedInput,
    approvedDesignRevision: input.kind === "spec" ? undefined : project.spec?.designFlow?.revision,
    advisorMeta: {
      modelRevision: BUILD_PROFILE_MODEL_REVISION,
      complexityScore: complexity.score,
      complexityLevel: complexity.level,
      recommendedProfile: complexity.recommendedProfile,
    },
  };
  if (qualityProfile !== undefined && isAdaptiveModelRoutingEnabled() &&
      process.env.AI_GATEWAY_KIND === "arvan" && parseAdaptiveModelAllowlist().length > 0) {
    const parsedProfile = buildQualityProfileSchema.parse(qualityProfile);
    normalizedInput = { ...normalizedInput, qualityProfile: parsedProfile };
  }
  if (sanitizedInput.runOverrides !== undefined) {
    if (!isDev) {
      throw new HttpError(403, "تنظیمات اختصاصی مدل و سقف هزینهٔ اجرا فقط برای حساب توسعه‌دهنده مجاز است.");
    }
    const parsedOverrides = parseRunOverrides(sanitizedInput.runOverrides);
    normalizedInput = {
      ...normalizedInput,
      ...(parsedOverrides ? { runOverrides: parsedOverrides } : {}),
    };
  }
  if (!isDev) {
    await enforce("workflow", user.id, 20, 3600, "درخواست ساخت با تیم هوش مصنوعی");
  }
  // Developers are exempt from cumulative workflow token limits in reserve_ai_usage_exempt;
  // regular users keep the configured WORKFLOW_MAX_TOKENS ceiling.
  const maxTokens = isDev ? 10_000_000 : Number(process.env.WORKFLOW_MAX_TOKENS ?? 250000);
  if (!Number.isSafeInteger(maxTokens) || maxTokens < 1000 || maxTokens > 10_000_000)
    throw new Error("Invalid WORKFLOW_MAX_TOKENS");
  const quoteColumn = financeQuoteId ? sql`,finance_quote_id` : sql``;
  const quoteValue = financeQuoteId ? sql`,${financeQuoteId}::uuid` : sql``;
  const quoteGate = financeQuoteId ? sql`where exists (
    select 1 from finance_quotes q where q.id=${financeQuoteId}::uuid and q.project_id=project.id
      and q.owner_id=project.user_id and q.service='build' and q.accepted_at is not null and q.fulfilled_at is null and q.expires_at>now()
      and project.spec_approved_at is not null and q.project_spec=project.spec and q.project_template=project.template::text
  )` : sql``;
  const conflict = financeQuoteId ? sql`on conflict do nothing` : sql`on conflict (project_id) where status in ('queued','running') do nothing`;
  // One SQL statement holds the project lock, rejects a stale caller and inserts at most one active run.
  const runs = await queryRows<{ id: string }>(sql`
    with project as (
      select * from projects where id = ${project.id} and user_id = ${user.id}
      and date_trunc('milliseconds',updated_at) = ${project.updatedAt.toISOString()}::timestamptz for update
    ), inserted as (insert into workflow_runs (project_id,user_id,input,previous_status,base_generation_id,max_tokens${quoteColumn})
    select id,user_id,${JSON.stringify(normalizedInput)}::jsonb,status,current_generation_id,${maxTokens}${quoteValue} from project
    ${quoteGate} ${conflict} returning id,project_id)
    update projects set updated_at=now(),last_error=null where id in(select project_id from inserted)
    returning (select id from inserted) as id`);
  if (!runs[0] && financeQuoteId) throw new HttpError(409, "پیش‌فاکتور قابل اجرا نیست یا عملیات دیگری در صف است. وضعیت سند و پروژه را بررسی کنید.");
  if (!runs[0]) throw new HttpError(409, "پروژه تغییر کرده یا عملیاتی در صف است؛ صفحه را تازه کنید.");
  return runs[0].id;
}

/**
 * Enqueues a brand-new Stage-2 ("code") workflow run from the project's already-saved
 * approved specification, with optional per-run overrides. Prior failed runs and any
 * retained/held reservations on older run IDs remain untouched.
 */
export async function enqueueFreshCodeRun(
  user: schema.User,
  project: schema.Project,
  options: { provider?: AiProviderId; qualityProfile?: BuildQualityProfileId; runOverrides?: RunOverrides; financeQuoteId?: string } = {},
) {
  return enqueueWorkflow(user, project, {
    kind: "code",
    provider: options.provider ?? (project.aiProvider as AiProviderId),
    ...(options.qualityProfile ? { qualityProfile: options.qualityProfile } : {}),
    ...(options.runOverrides ? { runOverrides: options.runOverrides } : {}),
  }, options.financeQuoteId);
}

/**
 * Re-queues the latest failed workflow run in place so completed `agent_tasks`
 * checkpoints replay without duplicate model calls, reservations, or costs.
 */
export async function resumeWorkflow(user: schema.User, project: schema.Project) {
  const isDev = isDeveloperEmail(user.email);
  if (!isDev) {
    await enforce("workflow", user.id, 20, 3600, "درخواست ساخت با تیم هوش مصنوعی");
  }
  const runs = await queryRows<{ id: string }>(sql`
    with project as (
      select * from projects where id = ${project.id} and user_id = ${user.id} for update
    ), latest as (
      select r.id, r.project_id from workflow_runs r
      join project p on p.id = r.project_id
      where r.project_id = p.id and r.user_id = p.user_id
        and not exists (select 1 from workflow_runs a where a.project_id = p.id and a.status in ('queued','running'))
      order by r.created_at desc limit 1
    ), target as (
      select r.id, r.project_id from workflow_runs r
      join latest l on l.id = r.id
      join project p on p.id = r.project_id
      where r.status = 'failed'
        and (r.input->>'kind' = 'spec' or
          (r.input->>'approvedDesignRevision') is not distinct from (p.spec->'designFlow'->>'revision'))
        and r.base_generation_id is not distinct from p.current_generation_id
    ), resumed as (
      update workflow_runs
      set status='queued', attempts=0, error=null, owner_token=null, lease_expires_at=null, finished_at=null, updated_at=now()
      where id in (select id from target)
      returning id, project_id
    )
    update projects set updated_at=now(), last_error=null
    where id in (select project_id from resumed)
    returning (select id from resumed) as id`);
  if (!runs[0]?.id) {
    throw new HttpError(409, "اجرای ناموفقی برای ادامه از نقطه ذخیره پیدا نشد یا عملیات در صف است؛ صفحه را تازه کنید.");
  }
  return runs[0].id;
}

/** SKIP LOCKED supports several workers; owner tokens fence out a worker whose lease expired. */
export async function claimRun(runId?: string): Promise<ClaimedRun | null> {
  const token = randomUUID();
  const runs = await queryRows<ClaimedRun>(sql`
    update workflow_runs set status='running',owner_token=${token}::uuid,
      lease_expires_at=now()+make_interval(secs=>${LEASE_SECONDS}), attempts=attempts+1,updated_at=now()
    where id=(select id from workflow_runs
      where (status='queued' or (status='running' and lease_expires_at<now()))
      and (${runId ?? null}::uuid is null or id=${runId ?? null}::uuid)
      order by created_at for update skip locked limit 1) returning *`);
  return runs[0] ?? null;
}
export async function renewLease(run: ClaimedRun) {
  const rows =
    await queryRows(sql`update workflow_runs set lease_expires_at=now()+make_interval(secs=>${LEASE_SECONDS}),updated_at=now()
    where id=${run.id} and owner_token=${run.owner_token}::uuid and status='running' and lease_expires_at>now() returning id`);
  if (!rows.length) throw new Error("مالکیت اجرای وظیفه منقضی شده است.");
}
export function ownership(run: ClaimedRun) {
  return sql`exists(select 1 from workflow_runs where id=${run.id} and owner_token=${run.owner_token}::uuid and status='running' and lease_expires_at>now() for update)`;
}

export function inputHash(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

type Replay<T> = { hit: true; output: T } | { hit: false };
export interface TaskStore {
  step<T>(key: string, role: string, input: unknown, action: () => Promise<T>, canReplay?: (output: T) => boolean): Promise<T>;
  evaluation(round: number, report: unknown, passed: boolean): Promise<void>;
  replay?<T>(key: string, input: unknown, canReplay?: (output: T) => boolean): Promise<Replay<T>>;
  usedGatewayCalls?(): Promise<number>;
}
export function taskStore(run: ClaimedRun, signal: AbortSignal, slice = false): TaskStore {
  let phase: string | undefined;
  async function replay<T>(key: string, input: unknown, canReplay?: (output: T) => boolean): Promise<Replay<T>> {
    signal.throwIfAborted();
    const [existing] = await queryRows<{ status: string; input_hash: string; output: T }>(
      sql`select status,input_hash,output from agent_tasks where run_id=${run.id} and key=${key}`,
    );
    return existing?.status === "succeeded" && existing.input_hash === inputHash(input) && (!canReplay || canReplay(existing.output))
      ? { hit: true, output: existing.output }
      : { hit: false };
  }
  return {
    replay,
    async usedGatewayCalls() {
      signal.throwIfAborted();
      // Same run-wide count as reserveUsage, including held and released rows.
      const [row] = await queryRows<{ total: string | number }>(
        sql`select count(*)::bigint as total from usage_reservations where run_id=${run.id}::uuid`,
      );
      return Number(row?.total);
    },
    async step<T>(key: string, role: string, input: unknown, action: () => Promise<T>, canReplay?: (output: T) => boolean) {
      const existing = await replay<T>(key, input, canReplay);
      if (existing.hit) return existing.output;
      const hash = inputHash(input);
      // Keep deterministic frontend-foundation + frontend/backend sub-steps in the implementation phase,
      // moving each subsequent phase to a new invocation when slicing is enabled.
      const group =
        key === "frontend-foundation" ||
        key === "frontend" ||
        key === "backend" ||
        key === "backend-schema" ||
        key === "backend-logic"
          ? "implementation"
          : key;
      if (slice && phase && phase !== group) throw new WorkflowYield();
      phase = group;
      const rows = await queryRows(sql`insert into agent_tasks (run_id,key,role,input_hash)
        select ${run.id}::uuid,${key},${role},${hash} where ${ownership(run)}
        on conflict (run_id,key) do update set status='running',input_hash=excluded.input_hash,output=null,error=null,updated_at=now() returning id`);
      if (!rows.length) throw new Error("Workflow lease lost");
      try {
        const output = await action();
        signal.throwIfAborted();
        const saved =
          await queryRows(sql`update agent_tasks set status='succeeded',output=${JSON.stringify(output)}::jsonb,updated_at=now()
          where run_id=${run.id} and key=${key} and ${ownership(run)} returning id`);
        if (!saved.length) throw new Error("Workflow lease lost");
        return output;
      } catch (error) {
        await db()
          .execute(sql`update agent_tasks set status='failed',error=${String(error).slice(0, 2000)},updated_at=now()
          where run_id=${run.id} and key=${key} and ${ownership(run)}`);
        throw error;
      }
    },
    async evaluation(round, report, passed) {
      await db().execute(sql`insert into evaluations(run_id,round,status,report)
        select ${run.id}::uuid,${round},${passed ? "passed" : "failed"},${JSON.stringify(report)}::jsonb where ${ownership(run)}
        on conflict(run_id,round) do update set status=excluded.status,report=excluded.report`);
    },
  };
}

export async function workflowView(projectId: string) {
  const runs = await queryRows<{
    id: string;
    status: string;
    input: AgentTaskInput;
    error: string | null;
    created_at: Date | string;
  }>(sql`
    select id,status,input,error,created_at from workflow_runs where project_id=${projectId} order by created_at desc limit 1`);
  const run = runs[0];
  if (!run) return null;
  const tasks = await queryRows<{
    id: string;
    key: string;
    role: string;
    status: string;
    error: string | null;
    output: { model?: string; verification?: string; screenshots?: { name: string }[] } | null;
  }>(sql`
    select id,key,role,status,error,jsonb_build_object('model',output->'model','verification',output->'status','screenshots',
      coalesce((select jsonb_agg(jsonb_build_object('name',s->>'name')) from jsonb_array_elements(output->'screenshots') s),'[]'::jsonb)) as output
      from agent_tasks where run_id=${run.id} order by created_at,key`);
  const evaluations = await queryRows<{ status: string; report: unknown }>(sql`
    select status,report from evaluations where run_id=${run.id} order by round desc limit 1`);
  return {
    id: run.id,
    status: run.status,
    kind: run.input.kind,
    error: run.error,
    createdAt: new Date(run.created_at).toISOString(),
    tasks: tasks.filter((t) => t.role !== "verifier").map((t) => ({
      id: t.id,
      key: t.key,
      role: t.role,
      status: t.role === "verifier" && t.status === "succeeded" && ["failed", "blocked"].includes(t.output?.verification ?? "") ? "failed" : t.status,
      error: t.error,
      model: t.output?.model ?? null,
    })),
    screenshots: tasks
      .filter((t) => t.role === "verifier" && t.status === "succeeded")
      .slice(-1)
      .flatMap((t) =>
        (t.output?.screenshots ?? []).map((s) => ({
          taskId: t.id,
          name: s.name,
        })),
      ),
    evaluation: evaluations[0] ?? null,
  };
}
