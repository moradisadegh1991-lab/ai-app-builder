import { randomUUID } from "node:crypto";
import { desc, eq, sql } from "drizzle-orm";
import type { Plan } from "./billing/plans";
import { activePlan } from "./billing/subscription";
import { db, schema } from "./db";
import type { PlanId } from "./db/schema";
import { env } from "./env";
import { HttpError } from "./http";
import * as github from "./integrations/github";
import { getIntegration } from "./integrations/store";
import { getProjectSettlementStatus } from "./billing/project-settlement";
import { getProjectHostingSubscription } from "./hosting-plans";
import { isLocalApkBuilderAvailable } from "./local-apk-builder";
import { managedPublishUrls, publishProjectToManagedSubdomain, resolveProjectBackendUrl } from "./managed-hosting";
import { slugify } from "./templates";
import { queryRows } from "./workflows/sql";

export const CLOUD_APK_WINDOW_DAYS = 30;

const QUOTA_ENV_KEYS: Record<PlanId, string> = {
  free: "MANAGED_APK_QUOTA_FREE",
  plus: "MANAGED_APK_QUOTA_PLUS",
  pro: "MANAGED_APK_QUOTA_PRO",
  max: "MANAGED_APK_QUOTA_MAX",
};

export interface CloudApkQuotaView {
  configured: boolean;
  engine: "local" | "managed" | "none";
  supported: boolean;
  planId: PlanId;
  planName: string;
  used: number;
  limit: number | null;
  remaining: number | null;
  resetsAt: string | null;
}

/**
 * Resolves the rolling 30-day managed cloud APK build quota for a plan.
 * Returns null for unlimited developer accounts; respects optional env overrides (`MANAGED_APK_QUOTA_*`).
 */
export function cloudApkQuotaLimit(plan: Plan, isDeveloper: boolean): number | null {
  if (isDeveloper || plan.monthlyCloudApkBuilds === null) return null;
  const envKey = QUOTA_ENV_KEYS[plan.id];
  const raw = process.env[envKey]?.trim();
  if (raw !== undefined && raw !== "") {
    if (/^\d{1,5}$/.test(raw)) return Number(raw);
  }
  return plan.monthlyCloudApkBuilds;
}

/**
 * Returns the user's current managed cloud APK quota status for the workspace UI.
 */
export async function cloudApkStatus(
  userId: string,
  project: Pick<schema.Project, "kind" | "template">,
): Promise<CloudApkQuotaView> {
  const [{ plan, isDeveloper }, usageRows] = await Promise.all([
    activePlan(userId),
    queryRows<{ used: number; oldest: Date | string | null }>(sql`
      select
        count(*)::int as used,
        min(created_at) as oldest
      from managed_apk_admissions
      where user_id = ${userId}::uuid
        and created_at >= now() - interval '30 days'
    `),
  ]);

  const used = Number(usageRows[0]?.used ?? 0);
  const oldest = usageRows[0]?.oldest ? new Date(usageRows[0].oldest) : null;
  const limit = cloudApkQuotaLimit(plan, isDeveloper);
  const windowMs = CLOUD_APK_WINDOW_DAYS * 24 * 60 * 60_000;

  const localAvailable = isLocalApkBuilderAvailable() && project.template !== "expo";
  const managedAvailable = env.managedApkConfigured();

  return {
    configured: localAvailable || managedAvailable,
    engine: localAvailable ? "local" : managedAvailable ? "managed" : "none",
    supported: project.kind === "app" && project.template !== "web",
    planId: plan.id,
    planName: plan.name,
    used,
    limit,
    remaining: limit === null ? null : Math.max(0, limit - used),
    resetsAt: oldest ? new Date(oldest.getTime() + windowMs).toISOString() : null,
  };
}

/**
 * Atomically checks and reserves one managed cloud APK build against the user's plan quota
 * using PostgreSQL row-level locking (`admit_managed_apk_build`).
 */
export async function admitManagedApkBuild(userId: string, projectId: string): Promise<string | null> {
  const { plan, isDeveloper } = await activePlan(userId);
  const limit = cloudApkQuotaLimit(plan, isDeveloper);
  if (limit === null) return null;
  if (limit === 0) {
    throw new HttpError(
      429,
      `بیلد ابری APK در پلن ${plan.name} فعال نیست. برای ساخت APK بدون نیاز به GitHub پلن خود را ارتقا دهید یا حساب GitHub شخصی خود را متصل کنید.`,
    );
  }
  const id = randomUUID();
  const rows = await queryRows<{ allowed: boolean }>(sql`
    select admit_managed_apk_build(
      ${id}::uuid,
      ${userId}::uuid,
      ${projectId}::uuid,
      ${plan.id},
      ${limit}
    ) as allowed
  `);
  if (!rows[0]?.allowed) {
    throw new HttpError(
      429,
      `سهمیهٔ بیلد ابری APK پلن ${plan.name} (${limit.toLocaleString("fa-IR")} بیلد در ۳۰ روز گذشته) تکمیل شده است. برای ادامه پلن خود را ارتقا دهید یا حساب GitHub شخصی خود را متصل کنید.`,
    );
  }
  return id;
}

export async function linkManagedApkAdmission(admissionId: string | null, buildJobId: string): Promise<void> {
  if (!admissionId) return;
  await queryRows(sql`
    update managed_apk_admissions
    set build_job_id = ${buildJobId}::uuid
    where id = ${admissionId}::uuid
    returning id
  `);
}

export interface BuildCredentials {
  token: string;
  owner: string;
  repo: string;
  managed: boolean;
}

/**
 * Resolves the GitHub token and repository coordinates for a specific build job:
 * - `provider === "managed"`: uses the platform's managed APK builder token and private repo (never exposed to users).
 * - `provider === "github"`: uses the user's personal GitHub OAuth token and personal repository.
 */
export async function resolveBuildCredentials(
  userId: string,
  project: Pick<schema.Project, "githubOwner" | "githubRepo" | "managedBuildOwner" | "managedBuildRepo">,
  build: Pick<schema.BuildJob, "provider" | "builderOwner" | "builderRepo">,
): Promise<BuildCredentials> {
  if (build.provider === "managed") {
    const token = env.managedApkGithubToken();
    if (!token) {
      throw new HttpError(
        503,
        "زیرساخت بیلد ابری APK روی این سرور پیکربندی نشده است (MANAGED_APK_GITHUB_TOKEN).",
      );
    }
    const owner = build.builderOwner ?? project.managedBuildOwner;
    const repo = build.builderRepo ?? project.managedBuildRepo;
    if (!owner || !repo) {
      throw new HttpError(404, "اطلاعات مخزن بیلد ابری برای این ساخت پیدا نشد.");
    }
    return { token, owner, repo, managed: true };
  }

  const gh = await getIntegration(userId, "github");
  if (!gh) {
    throw new HttpError(400, "حساب GitHub متصل نیست. از صفحه «اتصال‌ها و کلیدها» GitHub را وصل کنید.");
  }
  if (!project.githubOwner || !project.githubRepo) {
    throw new HttpError(400, "ابتدا پروژه را در GitHub ثبت کنید.");
  }
  return { token: gh.secret, owner: project.githubOwner, repo: project.githubRepo, managed: false };
}

/**
 * Starts a Managed Cloud APK Build for an Android app project without requiring the user
 * to connect a personal GitHub account. Commits the active code snapshot into an isolated
 * platform-owned private build repository and triggers `.github/workflows/build-android.yml`.
 */
export async function startManagedApkBuild(
  user: schema.User,
  project: schema.Project,
  message?: string,
): Promise<schema.BuildJob> {
  if (project.kind !== "app" || project.template === "web") {
    throw new HttpError(400, "بیلد ابری APK فقط برای پروژه‌های اپلیکیشن اندروید (Capacitor و Expo) فعال است.");
  }

  if (!project.currentGenerationId) {
    throw new HttpError(400, "ابتدا کد اپلیکیشن را تولید کنید.");
  }

  const [generation] = await db()
    .select()
    .from(schema.generationJobs)
    .where(eq(schema.generationJobs.id, project.currentGenerationId))
    .limit(1);

  if (!generation?.files?.length || generation.status !== "succeeded" || generation.kind === "spec") {
    throw new HttpError(400, "ابتدا کد اپلیکیشن را تولید کنید.");
  }

  const [latest] = await db()
    .select()
    .from(schema.buildJobs)
    .where(eq(schema.buildJobs.projectId, project.id))
    .orderBy(desc(schema.buildJobs.createdAt))
    .limit(1);

  if (latest && latest.status !== "completed") {
    throw new HttpError(409, "یک بیلد APK هم‌اکنون در حال اجرا است؛ لطفاً تا پایان آن صبر کنید.");
  }

  // Primary path: compile Android APK natively inside the platform server (zero GitHub dependency).
  if (isLocalApkBuilderAvailable() && project.template !== "expo") {
    const admissionId = await admitManagedApkBuild(user.id, project.id);

    // For online apps, auto-publish the managed subdomain if settled & active/exempt so API_URL is wired.
    if (project.spec?.needsBackend) {
      const existingBackend = await resolveProjectBackendUrl(project.id);
      if (!existingBackend) {
        try {
          const [settlement, hosting] = await Promise.all([
            getProjectSettlementStatus(user.id, user.email, project.id, Boolean(generation.files?.length)),
            getProjectHostingSubscription(project.id, user.email, user.id),
          ]);
          if (settlement.settled && (hosting.exempt || hosting.active)) {
            await publishProjectToManagedSubdomain(project, generation);
          }
        } catch {
          // Non-blocking: local builder will still compile with any existing API_URL or offline fallback.
        }
      }
    }

    const [job] = await db()
      .insert(schema.buildJobs)
      .values({
        projectId: project.id,
        generationId: generation.id,
        provider: "local",
        builderOwner: "local",
        builderRepo: project.slug,
        commitSha: generation.id,
        trigger: "local",
        status: "queued",
      })
      .returning();

    await linkManagedApkAdmission(admissionId, job!.id);
    return job!;
  }

  const token = env.managedApkGithubToken();
  if (!token) {
    throw new HttpError(
      503,
      "زیرساخت ساخت مستقیم APK روی این سرور در دسترس نیست. می‌توانید از اتصال GitHub شخصی استفاده کنید.",
    );
  }

  // Reserve quota atomically only after all pre-flight checks succeed.
  const admissionId = await admitManagedApkBuild(user.id, project.id);

  const createManagedRepo = async () => {
    const baseName = `i2a-apk-${project.id.slice(0, 8)}-${slugify(project.slug, "app").slice(0, 18)}`;
    const created = await github.createRepository(
      token,
      baseName,
      `Managed Android APK build workspace (${project.id.slice(0, 8)})`,
      env.managedApkGithubOrg(),
    );
    await db()
      .update(schema.projects)
      .set({
        managedBuildOwner: created.owner,
        managedBuildRepo: created.name,
        updatedAt: new Date(),
      })
      .where(eq(schema.projects.id, project.id));
    return created;
  };

  let owner = project.managedBuildOwner;
  let repoName = project.managedBuildRepo;
  let branch = "main";
  const isFirstManagedRepo = !owner || !repoName;

  if (isFirstManagedRepo) {
    const created = await createManagedRepo();
    owner = created.owner;
    repoName = created.name;
    branch = created.defaultBranch;
  }

  const syncManagedBackendVar = async (targetOwner: string, targetRepo: string) => {
    if (!project.spec?.needsBackend) return;
    let backendUrl = await resolveProjectBackendUrl(project.id);
    if (!backendUrl && project.template !== "expo") {
      try {
        const [settlement, hosting] = await Promise.all([
          getProjectSettlementStatus(user.id, user.email, project.id, Boolean(generation.files?.length)),
          getProjectHostingSubscription(project.id, user.email, user.id),
        ]);
        if (settlement.settled && (hosting.exempt || hosting.active)) {
          const published = await publishProjectToManagedSubdomain(project, generation);
          backendUrl = managedPublishUrls(published.subdomain).url;
        }
      } catch {
        // Non-blocking fallback
      }
    }
    if (backendUrl) {
      await github.setRepositoryVariable(token, targetOwner, targetRepo, "API_URL", backendUrl).catch(() => undefined);
    }
  };

  // If this Android app has a live subdomain/backend URL, automatically inject API_URL into the managed builder repo.
  await syncManagedBackendVar(owner!, repoName!);

  const commitMessage = message ?? `build: managed cloud APK (${generation.id.slice(0, 8)})`;
  let commitSha: string;
  try {
    commitSha = await github.commitSnapshot(
      token,
      { owner: owner!, name: repoName!, branch },
      generation.files,
      commitMessage,
    );
  } catch (error) {
    if (!isFirstManagedRepo && error instanceof github.GitHubRepoNotFoundError) {
      const recreated = await createManagedRepo();
      owner = recreated.owner;
      repoName = recreated.name;
      branch = recreated.defaultBranch;
      await syncManagedBackendVar(owner, repoName);
      commitSha = await github.commitSnapshot(
        token,
        { owner, name: repoName, branch },
        generation.files,
        commitMessage,
      );
    } else {
      throw error;
    }
  }

  const [job] = await db()
    .insert(schema.buildJobs)
    .values({
      projectId: project.id,
      generationId: generation.id,
      provider: "managed",
      builderOwner: owner,
      builderRepo: repoName,
      commitSha,
      trigger: "managed",
      status: "waiting",
    })
    .returning();

  await linkManagedApkAdmission(admissionId, job!.id);
  return job!;
}
