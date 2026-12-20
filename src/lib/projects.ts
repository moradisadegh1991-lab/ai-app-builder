import { and, desc, eq, inArray, lt, ne, sql } from "drizzle-orm";
import { attachmentSummary } from "./attachments";
import { projectCost } from "./billing/project-cost";
import { listProjectCustomDomains } from "./custom-domains";
import { db, schema } from "./db";
import { computeProjectDiff, type ProjectDiffResult } from "./diff";
import { HttpError } from "./http";
import { getIntegration } from "./integrations/store";
import { cloudApkStatus } from "./managed-apk";
import { getProjectSettlementStatus } from "./billing/project-settlement";
import { getProjectHostingSubscription } from "./hosting-plans";
import { managedPublishUrls } from "./managed-hosting-domain";
import { resolveProjectBackendUrl } from "./managed-hosting";
import { getProjectAnalyticsSummary } from "./project-analytics";
import { workflowView } from "./workflows/queue";
import { queryRows } from "./workflows/sql";

export async function getOwnedProject(userId: string, projectId: string): Promise<schema.Project> {
  if (!/^[0-9a-f-]{36}$/i.test(projectId)) throw new HttpError(404, "پروژه پیدا نشد.");
  const [project] = await db()
    .select()
    .from(schema.projects)
    .where(and(eq(schema.projects.id, projectId), eq(schema.projects.userId, userId)))
    .limit(1);
  if (!project) throw new HttpError(404, "پروژه پیدا نشد.");
  return project;
}

export async function updateProject(projectId: string, values: Partial<schema.Project>) {
  const [project] = await db()
    .update(schema.projects)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(schema.projects.id, projectId))
    .returning();
  return project!;
}

export async function currentGeneration(project: schema.Project) {
  if (!project.currentGenerationId) return null;
  const [job] = await db()
    .select()
    .from(schema.generationJobs)
    .where(eq(schema.generationJobs.id, project.currentGenerationId))
    .limit(1);
  return job ?? null;
}

export interface GenerationHistoryItem {
  id: string;
  kind: schema.GenerationJob["kind"];
  provider: string;
  model: string;
  notes: string | null;
  fileCount: number;
  createdAt: string;
  isCurrent: boolean;
}

/** Lightweight history of restorable code snapshots for a project (excludes spec/failed runs). */
export async function projectGenerationHistory(
  projectId: string,
  currentGenerationId: string | null,
  limit = 15,
): Promise<GenerationHistoryItem[]> {
  const rows = await queryRows<{
    id: string;
    kind: schema.GenerationJob["kind"];
    provider: string;
    model: string;
    notes: string | null;
    file_count: number;
    created_at: Date | string;
  }>(sql`
    select
      id,
      kind,
      provider,
      model,
      notes,
      coalesce(jsonb_array_length(files), 0)::int as file_count,
      created_at
    from generation_jobs
    where project_id = ${projectId}::uuid
      and status = 'succeeded'
      and kind in ('code', 'edit', 'fix')
      and files is not null
      and jsonb_typeof(files) = 'array'
      and jsonb_array_length(files) > 0
    order by created_at desc
    limit ${limit}
  `);

  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    provider: row.provider,
    model: row.model,
    notes: row.notes,
    fileCount: Number(row.file_count ?? 0),
    createdAt: new Date(row.created_at).toISOString(),
    isCurrent: row.id === currentGenerationId,
  }));
}

/**
 * Atomically switches the project's active snapshot to a previously succeeded code generation.
 * Refuses to switch if an AI workflow is currently queued or running for this project.
 */
export async function restoreProjectGeneration(
  userId: string,
  projectId: string,
  generationId: string,
): Promise<schema.Project> {
  if (!/^[0-9a-f-]{36}$/i.test(generationId)) {
    throw new HttpError(404, "نسخهٔ مورد نظر پیدا نشد.");
  }
  const project = await getOwnedProject(userId, projectId);

  const [target] = await db()
    .select({
      id: schema.generationJobs.id,
      kind: schema.generationJobs.kind,
      status: schema.generationJobs.status,
      files: schema.generationJobs.files,
    })
    .from(schema.generationJobs)
    .where(
      and(
        eq(schema.generationJobs.id, generationId),
        eq(schema.generationJobs.projectId, project.id),
      ),
    )
    .limit(1);

  if (!target || target.status !== "succeeded" || target.kind === "spec" || !target.files?.length) {
    throw new HttpError(404, "این نسخه قابل بازگردانی نیست یا متعلق به این پروژه نیست.");
  }

  const updated = await queryRows<{ id: string }>(sql`
    update projects
    set current_generation_id = ${target.id}::uuid,
        status = 'generated'::project_status,
        last_error = null,
        updated_at = now()
    where id = ${project.id}::uuid
      and user_id = ${userId}::uuid
      and not exists (
        select 1 from workflow_runs
        where project_id = ${project.id}::uuid
          and status in ('queued', 'running')
      )
    returning id
  `);

  if (!updated.length) {
    throw new HttpError(409, "تیم هوش مصنوعی در حال کار روی این پروژه است؛ پس از اتمام، دوباره تلاش کنید.");
  }

  return getOwnedProject(userId, project.id);
}

const MAX_MANUAL_FILE_CHARS = 250_000;

/**
 * Saves a user's direct in-browser code edit to an existing file of the active generation
 * as a new versioned snapshot (zero AI tokens), automatically refreshing live preview and diff history.
 */
export async function saveManualProjectFileEdit(
  userId: string,
  projectId: string,
  filePath: string,
  content: string,
): Promise<schema.Project> {
  const cleanPath = filePath.trim();
  if (
    !cleanPath ||
    cleanPath.length > 240 ||
    cleanPath.startsWith("/") ||
    cleanPath.includes("..") ||
    cleanPath.includes("\\") ||
    cleanPath.includes("\0")
  ) {
    throw new HttpError(400, "مسیر فایل معتبر نیست.");
  }
  if (typeof content !== "string" || content.length > MAX_MANUAL_FILE_CHARS) {
    throw new HttpError(400, "حجم محتوای فایل بیش از حد مجاز است.");
  }

  const project = await getOwnedProject(userId, projectId);
  const current = await currentGeneration(project);
  if (!current || !current.files?.length) {
    throw new HttpError(404, "نسخهٔ کدی برای ویرایش وجود ندارد.");
  }

  const existingIndex = current.files.findIndex((f) => f.path === cleanPath);
  if (existingIndex === -1) {
    throw new HttpError(404, "فایل مورد نظر در نسخهٔ فعلی پروژه پیدا نشد.");
  }

  const [activeWorkflow] = await db()
    .select({ id: schema.workflowRuns.id })
    .from(schema.workflowRuns)
    .where(
      and(
        eq(schema.workflowRuns.projectId, project.id),
        inArray(schema.workflowRuns.status, ["queued", "running"]),
      ),
    )
    .limit(1);

  if (activeWorkflow) {
    throw new HttpError(409, "تیم هوش مصنوعی در حال کار روی این پروژه است؛ پس از اتمام، دوباره تلاش کنید.");
  }

  const nextFiles = current.files.map((file, idx) =>
    idx === existingIndex ? { ...file, content } : file,
  );

  const [inserted] = await db()
    .insert(schema.generationJobs)
    .values({
      projectId: project.id,
      kind: "edit",
      provider: "manual",
      model: "manual-editor",
      status: "succeeded",
      files: nextFiles,
      notes: `ویرایش دستی فایل: ${cleanPath}`,
      warnings: current.warnings ?? [],
    })
    .returning({ id: schema.generationJobs.id });

  if (!inserted) {
    throw new HttpError(500, "ذخیرهٔ نسخهٔ جدید ناموفق بود.");
  }

  const updated = await queryRows<{ id: string }>(sql`
    update projects
    set current_generation_id = ${inserted.id}::uuid,
        status = 'generated',
        last_error = null,
        updated_at = now()
    where id = ${project.id}::uuid
      and user_id = ${userId}::uuid
      and not exists (
        select 1 from workflow_runs
        where project_id = ${project.id}::uuid
          and status in ('queued', 'running')
      )
    returning id
  `);

  if (!updated.length) {
    await db().delete(schema.generationJobs).where(eq(schema.generationJobs.id, inserted.id));
    throw new HttpError(409, "تیم هوش مصنوعی در حال کار روی این پروژه است؛ پس از اتمام، دوباره تلاش کنید.");
  }

  return getOwnedProject(userId, project.id);
}

export interface GenerationDiffMeta {
  id: string;
  kind: schema.GenerationJob["kind"];
  provider: string;
  model: string;
  notes: string | null;
  createdAt: string;
}

export interface GenerationDiffResponse extends ProjectDiffResult {
  generation: GenerationDiffMeta;
  baseGeneration: GenerationDiffMeta | null;
}

/**
 * Computes a transparent file- and line-level diff for a succeeded code generation
 * against either an explicitly requested base generation or its immediate predecessor.
 */
export async function projectGenerationDiff(
  userId: string,
  projectId: string,
  generationId: string,
  baseGenerationId?: string | null,
): Promise<GenerationDiffResponse> {
  if (!/^[0-9a-f-]{36}$/i.test(generationId)) {
    throw new HttpError(404, "نسخهٔ مورد نظر پیدا نشد.");
  }
  if (baseGenerationId && !/^[0-9a-f-]{36}$/i.test(baseGenerationId)) {
    throw new HttpError(404, "نسخهٔ مبنا پیدا نشد.");
  }

  const project = await getOwnedProject(userId, projectId);

  const [target] = await db()
    .select({
      id: schema.generationJobs.id,
      kind: schema.generationJobs.kind,
      provider: schema.generationJobs.provider,
      model: schema.generationJobs.model,
      notes: schema.generationJobs.notes,
      status: schema.generationJobs.status,
      files: schema.generationJobs.files,
      createdAt: schema.generationJobs.createdAt,
    })
    .from(schema.generationJobs)
    .where(
      and(
        eq(schema.generationJobs.id, generationId),
        eq(schema.generationJobs.projectId, project.id),
      ),
    )
    .limit(1);

  if (!target || target.status !== "succeeded" || target.kind === "spec" || !target.files?.length) {
    throw new HttpError(404, "نسخهٔ کد مورد نظر پیدا نشد یا قابل مقایسه نیست.");
  }

  let base: typeof target | null = null;
  if (baseGenerationId) {
    const [explicitBase] = await db()
      .select({
        id: schema.generationJobs.id,
        kind: schema.generationJobs.kind,
        provider: schema.generationJobs.provider,
        model: schema.generationJobs.model,
        notes: schema.generationJobs.notes,
        status: schema.generationJobs.status,
        files: schema.generationJobs.files,
        createdAt: schema.generationJobs.createdAt,
      })
      .from(schema.generationJobs)
      .where(
        and(
          eq(schema.generationJobs.id, baseGenerationId),
          eq(schema.generationJobs.projectId, project.id),
        ),
      )
      .limit(1);

    if (!explicitBase || explicitBase.status !== "succeeded" || explicitBase.kind === "spec" || !explicitBase.files?.length) {
      throw new HttpError(404, "نسخهٔ مبنا برای مقایسه پیدا نشد.");
    }
    base = explicitBase;
  } else {
    const [previous] = await db()
      .select({
        id: schema.generationJobs.id,
        kind: schema.generationJobs.kind,
        provider: schema.generationJobs.provider,
        model: schema.generationJobs.model,
        notes: schema.generationJobs.notes,
        status: schema.generationJobs.status,
        files: schema.generationJobs.files,
        createdAt: schema.generationJobs.createdAt,
      })
      .from(schema.generationJobs)
      .where(
        and(
          eq(schema.generationJobs.projectId, project.id),
          eq(schema.generationJobs.status, "succeeded"),
          ne(schema.generationJobs.kind, "spec"),
          ne(schema.generationJobs.id, target.id),
          lt(schema.generationJobs.createdAt, target.createdAt),
        ),
      )
      .orderBy(desc(schema.generationJobs.createdAt))
      .limit(1);

    if (previous?.files?.length) {
      base = previous;
    }
  }

  const diff = computeProjectDiff(base?.files ?? [], target.files);

  return {
    generation: {
      id: target.id,
      kind: target.kind,
      provider: target.provider,
      model: target.model,
      notes: target.notes,
      createdAt: target.createdAt.toISOString(),
    },
    baseGeneration: base
      ? {
          id: base.id,
          kind: base.kind,
          provider: base.provider,
          model: base.model,
          notes: base.notes,
          createdAt: base.createdAt.toISOString(),
        }
      : null,
    summary: diff.summary,
    files: diff.files,
  };
}

export async function latestBuild(projectId: string) {
  const [build] = await db()
    .select()
    .from(schema.buildJobs)
    .where(eq(schema.buildJobs.projectId, projectId))
    .orderBy(desc(schema.buildJobs.createdAt))
    .limit(1);
  return build ?? null;
}

/** Automatic repair rounds allowed after a failed build before the user has to step in. */
export const MAX_AUTO_FIX_ROUNDS = 2;

/** AI repair rounds since the last successful build (all of them if the build never succeeded). */
export async function fixRoundsSinceGreen(projectId: string): Promise<number> {
  const [green] = await db()
    .select({ at: sql<Date | null>`max(${schema.buildJobs.createdAt})` })
    .from(schema.buildJobs)
    .where(and(eq(schema.buildJobs.projectId, projectId), eq(schema.buildJobs.conclusion, "success")));
  const [row] = await queryRows<{
    value: number;
  }>(sql`select count(*)::int as value from (
    select g.created_at from generation_jobs g where g.project_id=${projectId} and g.kind='fix'
      and not exists(select 1 from workflow_runs r where r.id=g.id)
    union all
    select r.created_at from workflow_runs r where r.project_id=${projectId} and r.input->>'kind'='fix' and r.status<>'cancelled'
  ) attempts where ${green?.at ? sql`created_at>${new Date(green.at).toISOString()}::timestamptz` : sql`true`}`);
  return Number(row?.value ?? 0);
}

export async function projectDeployment(projectId: string) {
  const [deployment] = await db()
    .select()
    .from(schema.deployments)
    .where(eq(schema.deployments.projectId, projectId))
    .limit(1);
  return deployment ?? null;
}

export async function projectAgent(projectId: string) {
  const [agent] = await db().select().from(schema.vpsAgents).where(eq(schema.vpsAgents.projectId, projectId)).limit(1);
  return agent ?? null;
}

export async function projectManagedPublish(projectId: string) {
  const [pub] = await db()
    .select({
      id: schema.managedPublishes.id,
      projectId: schema.managedPublishes.projectId,
      generationId: schema.managedPublishes.generationId,
      subdomain: schema.managedPublishes.subdomain,
      status: schema.managedPublishes.status,
      bundledBytes: schema.managedPublishes.bundledBytes,
      viewsCount: schema.managedPublishes.viewsCount,
      showcaseEnabled: schema.managedPublishes.showcaseEnabled,
      showcaseCategory: schema.managedPublishes.showcaseCategory,
      showcaseTagline: schema.managedPublishes.showcaseTagline,
      remixCount: schema.managedPublishes.remixCount,
      publishedAt: schema.managedPublishes.publishedAt,
      updatedAt: schema.managedPublishes.updatedAt,
    })
    .from(schema.managedPublishes)
    .where(eq(schema.managedPublishes.projectId, projectId))
    .limit(1);
  return pub ?? null;
}

export async function requireGitHubToken(userId: string): Promise<string> {
  const github = await getIntegration(userId, "github");
  if (!github) throw new HttpError(400, "حساب GitHub متصل نیست. از صفحه «اتصال‌ها و کلیدها» GitHub را وصل کنید.");
  return github.secret;
}

export function requireRepo(project: schema.Project) {
  if (!project.githubOwner || !project.githubRepo) {
    throw new HttpError(400, "ابتدا پروژه را در GitHub ثبت کنید.");
  }
  return { owner: project.githubOwner, repo: project.githubRepo };
}

/** Client-safe project view, used by pages and API responses. */
export async function projectView(project: schema.Project) {
  const [userRow] = await db()
    .select({ email: schema.users.email })
    .from(schema.users)
    .where(eq(schema.users.id, project.userId))
    .limit(1)
    .catch(() => []);
  const ownerEmail = userRow?.email ?? null;

  const [
    generation,
    generations,
    build,
    deployment,
    agent,
    managedPublish,
    cloudApk,
    analytics,
    fixRounds,
    workflow,
    cost,
  ] = await Promise.all([
    currentGeneration(project),
    projectGenerationHistory(project.id, project.currentGenerationId),
    latestBuild(project.id),
    projectDeployment(project.id),
    projectAgent(project.id),
    projectManagedPublish(project.id),
    cloudApkStatus(project.userId, project),
    getProjectAnalyticsSummary(project.id, 14),
    fixRoundsSinceGreen(project.id),
    workflowView(project.id),
    projectCost(project.id, project.userId),
  ]);
  const [customDomains, settlement, hostingSubscription, liveBackendUrl] = await Promise.all([
    listProjectCustomDomains(project.id, managedPublish?.subdomain ?? null),
    getProjectSettlementStatus(project.userId, ownerEmail, project.id, Boolean(generation?.files?.length)),
    getProjectHostingSubscription(project.id, ownerEmail, project.userId),
    resolveProjectBackendUrl(project.id),
  ]);
  return {
    id: project.id,
    name: project.name,
    slug: project.slug,
    idea: project.idea,
    attachments: attachmentSummary(project.attachments),
    kind: project.kind,
    template: project.template,
    needsCloud: project.needsCloud,
    hosting: project.hosting,
    vpsProvider: project.vpsProvider,
    aiProvider: project.aiProvider,
    status: workflow && ["queued", "running"].includes(workflow.status) ? ("generating" as const) : project.status,
    workflow,
    cost,
    spec: project.spec,
    specApprovedAt: project.specApprovedAt?.toISOString() ?? null,
    lastError: project.lastError,
    autoFix: { used: fixRounds, max: MAX_AUTO_FIX_ROUNDS },
    repo:
      project.githubOwner && project.githubRepo
        ? {
            owner: project.githubOwner,
            name: project.githubRepo,
            url: `https://github.com/${project.githubOwner}/${project.githubRepo}`,
          }
        : null,
    generation: generation
      ? {
          id: generation.id,
          kind: generation.kind,
          provider: generation.provider,
          model: generation.model,
          status: generation.status,
          notes: generation.notes,
          warnings: generation.warnings ?? [],
          files: (generation.files ?? []).map((f) => ({
            path: f.path,
            content: f.content,
          })),
          createdAt: generation.createdAt.toISOString(),
        }
      : null,
    generations,
    build: build
      ? {
          id: build.id,
          provider: (
            build.provider === "local"
              ? "local"
              : build.provider === "managed"
                ? "managed"
                : "github"
          ) as "github" | "managed" | "local",
          generationId: build.generationId ?? null,
          isOutdated: Boolean(
            project.currentGenerationId &&
              build.generationId &&
              build.generationId !== project.currentGenerationId,
          ),
          status: build.status,
          conclusion: build.conclusion,
          // Never expose internal or platform-managed build repository URLs to users.
          runUrl: build.provider === "managed" || build.provider === "local" ? null : build.runUrl,
          runNumber: build.runNumber,
          apkName: build.apkName,
          apkSizeBytes: build.apkSizeBytes,
          downloadable:
            build.provider === "local"
              ? build.conclusion === "success" && Boolean(build.apkName)
              : Boolean(build.releaseAssetId || build.artifactId),
          commitSha: build.commitSha,
          createdAt: build.createdAt.toISOString(),
        }
      : null,
    cloudApk,
    deployment: deployment
      ? {
          status: deployment.status,
          url: deployment.url,
          error: deployment.error,
          hasDatabase: Boolean(deployment.neonProjectId),
        }
      : null,
    vps: agent
      ? {
          // "pending" until the installer registers; heartbeats arrive every ~2 minutes after that.
          status: agent.secretHash ? agent.status : "pending",
          registered: Boolean(agent.secretHash),
          url: agent.url,
          hostname: agent.hostname,
          ip: agent.ip,
          deployedCommit: agent.deployedCommit,
          lastMessage: agent.lastMessage,
          lastLog: agent.lastLog,
          lastReportAt: agent.lastReportAt?.toISOString() ?? null,
          stale: agent.lastReportAt ? Date.now() - agent.lastReportAt.getTime() > 10 * 60_000 : false,
        }
      : null,
    managedPublish: managedPublish
      ? {
          subdomain: managedPublish.subdomain,
          status: managedPublish.status as "live" | "unpublished",
          ...managedPublishUrls(managedPublish.subdomain),
          generationId: managedPublish.generationId,
          isOutdated: Boolean(project.currentGenerationId && managedPublish.generationId !== project.currentGenerationId),
          bundledBytes: managedPublish.bundledBytes,
          viewsCount: managedPublish.viewsCount,
          showcaseEnabled: managedPublish.showcaseEnabled,
          showcaseCategory: managedPublish.showcaseCategory,
          showcaseTagline: managedPublish.showcaseTagline,
          remixCount: managedPublish.remixCount,
          publishedAt: managedPublish.publishedAt.toISOString(),
          updatedAt: managedPublish.updatedAt.toISOString(),
        }
      : null,
    customDomains,
    analytics,
    settlement,
    hostingSubscription,
    liveBackendUrl,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  };
}

export type ProjectView = Awaited<ReturnType<typeof projectView>>;
