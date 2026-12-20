import { and, desc, eq, sql } from "drizzle-orm";
import { applyCreditGrantInTx, ensureWorkspaceWallet } from "@/billing/wallet";
import { db, executeRows, schema, withTransaction, type Database } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { managedPublishUrls } from "@/lib/managed-hosting-domain";
import { slugify } from "@/lib/templates";
import { getPersianStarterTemplate, type PersianStarterTemplate } from "@/templates";

export const REMIX_REWARD_CREDITS = 2;

export interface RemixSourceView {
  kind: "project" | "template";
  slug: string;
  projectId: string | null;
  title: string;
  tagline: string;
  category: string;
  accentColor: string;
  creatorLabel: string;
  features: string[];
  previewUrl: string | null;
  filesJson: Record<string, string>;
}

function normalizeFilesRecord(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw) return out;
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (item && typeof item === "object" && typeof item.path === "string" && typeof item.content === "string") {
        out[item.path.replace(/^\/+/, "")] = item.content;
      }
    }
    return out;
  }
  if (typeof raw === "object") {
    for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof val === "string") {
        out[key.replace(/^\/+/, "")] = val;
      }
    }
  }
  return out;
}

function safeCreatorLabel(name: string | null | undefined): string {
  const cleaned = (name ?? "").trim();
  if (!cleaned || cleaned.includes("@")) return "سازندهٔ Idea2App";
  return cleaned.slice(0, 32);
}

/**
 * Ensures a user owns at least one workspace + wallet inside a transaction,
 * inheriting any referral attribution stored on `users`.
 */
export async function ensurePersonalWorkspaceInTx(
  tx: Database,
  userId: string,
  displayName?: string | null,
): Promise<string> {
  const [existing] = await executeRows<{ id: string }>(
    tx,
    sql`
      SELECT id
      FROM workspaces
      WHERE owner_user_id = ${userId}::uuid
      ORDER BY created_at ASC
      LIMIT 1
    `,
  );
  if (existing?.id) {
    return existing.id;
  }

  const [userRow] = await executeRows<{
    name: string | null;
    referred_by_code: string | null;
    referred_at: string | Date | null;
  }>(
    tx,
    sql`
      SELECT name, referred_by_code, referred_at
      FROM users
      WHERE id = ${userId}::uuid
      LIMIT 1
    `,
  );

  const wsName = (displayName ?? userRow?.name ?? "فضای کاری شخصی").trim().slice(0, 60) || "فضای کاری شخصی";
  const [created] = await executeRows<{ id: string }>(
    tx,
    sql`
      INSERT INTO workspaces (owner_user_id, name, plan_code, referred_by_code, referred_at)
      VALUES (
        ${userId}::uuid,
        ${wsName},
        'free',
        ${userRow?.referred_by_code ?? null},
        ${userRow?.referred_at ? new Date(userRow.referred_at).toISOString() : null}::timestamptz
      )
      RETURNING id
    `,
  );
  const workspaceId = created!.id;

  await tx.execute(sql`
    INSERT INTO workspace_members (workspace_id, user_id, role)
    VALUES (${workspaceId}::uuid, ${userId}::uuid, 'owner')
    ON CONFLICT (workspace_id, user_id) DO NOTHING
  `);

  await tx.execute(sql`
    INSERT INTO credit_wallets (workspace_id)
    VALUES (${workspaceId}::uuid)
    ON CONFLICT (workspace_id) DO NOTHING
  `);

  return workspaceId;
}

export async function ensurePersonalWorkspaceForUser(userId: string, displayName?: string | null): Promise<string> {
  const workspaceId = await withTransaction((tx) => ensurePersonalWorkspaceInTx(tx, userId, displayName));
  await ensureWorkspaceWallet(workspaceId);
  return workspaceId;
}

function templateToSourceView(tpl: PersianStarterTemplate): RemixSourceView {
  return {
    kind: "template",
    slug: tpl.slug,
    projectId: null,
    title: tpl.titleFa,
    tagline: tpl.taglineFa,
    category: tpl.categoryFa,
    accentColor: tpl.accentColor,
    creatorLabel: "قالب رسمی Idea2App",
    features: tpl.featuresFa,
    previewUrl: null,
    filesJson: tpl.files,
  };
}

/**
 * Resolves a public remixable source by slug:
 * 1. Public `projects` row (`is_public = true` and matching `slug`).
 * 2. Live showcase project by `managed_publishes.subdomain`.
 * 3. One of the 5 official Persian-First vertical starter templates in `src/templates/`.
 */
export async function resolveRemixSourceBySlug(rawSlug: string): Promise<RemixSourceView | null> {
  const slug = rawSlug.trim().toLowerCase();
  if (!slug || slug.length > 80) return null;

  const [publicProject] = await db()
    .select({
      id: schema.projects.id,
      slug: schema.projects.slug,
      name: schema.projects.name,
      idea: schema.projects.idea,
      spec: schema.projects.spec,
      filesJson: schema.projects.filesJson,
      currentGenerationId: schema.projects.currentGenerationId,
      creatorName: schema.users.name,
    })
    .from(schema.projects)
    .innerJoin(schema.users, eq(schema.projects.userId, schema.users.id))
    .where(and(eq(schema.projects.slug, slug), eq(schema.projects.isPublic, true)))
    .orderBy(desc(schema.projects.updatedAt))
    .limit(1);

  if (publicProject) {
    let filesJson = normalizeFilesRecord(publicProject.filesJson);
    if (Object.keys(filesJson).length === 0 && publicProject.currentGenerationId) {
      const [gen] = await db()
        .select({ files: schema.generationJobs.files })
        .from(schema.generationJobs)
        .where(eq(schema.generationJobs.id, publicProject.currentGenerationId))
        .limit(1);
      filesJson = normalizeFilesRecord(gen?.files);
    }

    const [publish] = await db()
      .select({ subdomain: schema.managedPublishes.subdomain, status: schema.managedPublishes.status })
      .from(schema.managedPublishes)
      .where(and(eq(schema.managedPublishes.projectId, publicProject.id), eq(schema.managedPublishes.status, "live")))
      .limit(1);

    return {
      kind: "project",
      slug: publicProject.slug,
      projectId: publicProject.id,
      title: publicProject.spec?.appName || publicProject.name,
      tagline: publicProject.spec?.summary || publicProject.idea.slice(0, 160),
      category: "پروژه عمومی کاربران",
      accentColor: publicProject.spec?.primaryColor || "#10b981",
      creatorLabel: safeCreatorLabel(publicProject.creatorName),
      features: (publicProject.spec?.features ?? []).slice(0, 4),
      previewUrl: publish ? managedPublishUrls(publish.subdomain).previewPath : null,
      filesJson,
    };
  }

  const [showcaseRow] = await db()
    .select({
      subdomain: schema.managedPublishes.subdomain,
      tagline: schema.managedPublishes.showcaseTagline,
      category: schema.managedPublishes.showcaseCategory,
      projectId: schema.projects.id,
      projectName: schema.projects.name,
      projectIdea: schema.projects.idea,
      projectSpec: schema.projects.spec,
      filesJson: schema.projects.filesJson,
      currentGenerationId: schema.projects.currentGenerationId,
      creatorName: schema.users.name,
    })
    .from(schema.managedPublishes)
    .innerJoin(schema.projects, eq(schema.managedPublishes.projectId, schema.projects.id))
    .innerJoin(schema.users, eq(schema.projects.userId, schema.users.id))
    .where(
      and(
        eq(schema.managedPublishes.subdomain, slug),
        eq(schema.managedPublishes.status, "live"),
        eq(schema.managedPublishes.showcaseEnabled, true),
      ),
    )
    .limit(1);

  if (showcaseRow) {
    let filesJson = normalizeFilesRecord(showcaseRow.filesJson);
    if (Object.keys(filesJson).length === 0 && showcaseRow.currentGenerationId) {
      const [gen] = await db()
        .select({ files: schema.generationJobs.files })
        .from(schema.generationJobs)
        .where(eq(schema.generationJobs.id, showcaseRow.currentGenerationId))
        .limit(1);
      filesJson = normalizeFilesRecord(gen?.files);
    }

    return {
      kind: "project",
      slug: showcaseRow.subdomain,
      projectId: showcaseRow.projectId,
      title: showcaseRow.projectSpec?.appName || showcaseRow.projectName,
      tagline: showcaseRow.tagline || showcaseRow.projectSpec?.summary || showcaseRow.projectIdea.slice(0, 160),
      category: showcaseRow.category || "پروژه عمومی کاربران",
      accentColor: showcaseRow.projectSpec?.primaryColor || "#10b981",
      creatorLabel: safeCreatorLabel(showcaseRow.creatorName),
      features: (showcaseRow.projectSpec?.features ?? []).slice(0, 4),
      previewUrl: managedPublishUrls(showcaseRow.subdomain).previewPath,
      filesJson,
    };
  }

  const tpl = getPersianStarterTemplate(slug);
  return tpl ? templateToSourceView(tpl) : null;
}

export interface CloneProjectForRemixResult {
  id: string;
  slug: string;
  workspaceId: string;
  remixedFromId: string | null;
  fileCount: number;
  redirectUrl: string;
}

/**
 * Clones a public project or Persian starter template into the authenticated user's workspace,
 * preserving `files_json` and `remixed_from_id` with 0 AI tokens spent.
 */
export async function cloneProjectForRemix(input: {
  user: Pick<schema.User, "id" | "name">;
  slug: string;
  customName?: string;
}): Promise<CloneProjectForRemixResult> {
  const source = await resolveRemixSourceBySlug(input.slug);
  if (!source) {
    throw new HttpError(404, "پروژه یا قالب عمومی موردنظر برای ریمیکس یافت نشد.");
  }

  const fileEntries = Object.entries(source.filesJson);
  if (fileEntries.length === 0) {
    throw new HttpError(400, "این پروژه فایل قابل کپی ندارد.");
  }

  const projectName = (input.customName?.trim() || `${source.title} (کپی)`).slice(0, 60);
  const projectSlug = `${slugify(projectName)}-${Date.now().toString(36).slice(-4)}`;
  const generatedFiles = fileEntries.map(([path, content]) => ({ path, content }));

  return withTransaction(async (tx) => {
    const workspaceId = await ensurePersonalWorkspaceInTx(tx, input.user.id, input.user.name);

    const [created] = await tx
      .insert(schema.projects)
      .values({
        userId: input.user.id,
        workspaceId,
        name: projectName,
        slug: projectSlug,
        idea: source.tagline,
        kind: "website",
        template: "web",
        needsCloud: false,
        hosting: "none",
        aiProvider: "managed",
        status: "generated",
        filesJson: source.filesJson,
        isPublic: false,
        remixedFromId: source.projectId,
      })
      .returning();

    const [gen] = await tx
      .insert(schema.generationJobs)
      .values({
        projectId: created!.id,
        kind: "code",
        provider: "remix",
        model: "remix-clone",
        status: "succeeded",
        files: generatedFiles,
        aiFiles: generatedFiles,
        libraries: [],
        warnings: [],
        notes: `کپی‌شده از ${source.slug}`,
        finishedAt: new Date(),
      })
      .returning();

    await tx
      .update(schema.projects)
      .set({ currentGenerationId: gen!.id, updatedAt: new Date() })
      .where(eq(schema.projects.id, created!.id));

    if (source.projectId) {
      await tx.execute(sql`
        UPDATE managed_publishes
        SET remix_count = remix_count + 1
        WHERE project_id = ${source.projectId}::uuid
      `);
    }

    return {
      id: created!.id,
      slug: created!.slug,
      workspaceId,
      remixedFromId: source.projectId,
      fileCount: generatedFiles.length,
      redirectUrl: `/projects/${created!.id}`,
    };
  });
}

export interface RemixPublishRewardResult {
  awarded: boolean;
  reason: "awarded" | "not_found" | "not_a_remix" | "source_missing" | "self_remix" | "already_awarded";
  creditsAwarded: number;
  creatorWorkspaceId: string | null;
}

/**
 * Triggered when a remixed project is published.
 * Atomically awards `+2.00` credits (`reason: 'remix_reward'`, `bucket: 'topup'`) to the
 * original creator's workspace ONCE per remixed project.
 * Self-remixing (same user or same workspace) strictly awards 0 credits.
 */
export async function grantRemixPublishReward(remixedProjectId: string): Promise<RemixPublishRewardResult> {
  return withTransaction(async (tx) => {
    const [remixed] = await executeRows<{
      id: string;
      user_id: string;
      workspace_id: string | null;
      remixed_from_id: string | null;
      remix_reward_granted_at: string | Date | null;
    }>(
      tx,
      sql`
        SELECT id, user_id, workspace_id, remixed_from_id, remix_reward_granted_at
        FROM projects
        WHERE id = ${remixedProjectId}::uuid
        FOR UPDATE
      `,
    );

    if (!remixed) {
      return { awarded: false, reason: "not_found", creditsAwarded: 0, creatorWorkspaceId: null };
    }
    if (!remixed.remixed_from_id) {
      return { awarded: false, reason: "not_a_remix", creditsAwarded: 0, creatorWorkspaceId: null };
    }
    if (remixed.remix_reward_granted_at) {
      return { awarded: false, reason: "already_awarded", creditsAwarded: 0, creatorWorkspaceId: null };
    }

    const [source] = await executeRows<{
      id: string;
      user_id: string;
      workspace_id: string | null;
    }>(
      tx,
      sql`
        SELECT id, user_id, workspace_id
        FROM projects
        WHERE id = ${remixed.remixed_from_id}::uuid
      `,
    );

    if (!source) {
      return { awarded: false, reason: "source_missing", creditsAwarded: 0, creatorWorkspaceId: null };
    }

    // Strictly prevent self-remix reward farming (same user OR same workspace).
    if (
      source.user_id === remixed.user_id ||
      (source.workspace_id && remixed.workspace_id && source.workspace_id === remixed.workspace_id)
    ) {
      return { awarded: false, reason: "self_remix", creditsAwarded: 0, creatorWorkspaceId: source.workspace_id };
    }

    const creatorWorkspaceId = source.workspace_id ?? (await ensurePersonalWorkspaceInTx(tx, source.user_id));

    if (remixed.workspace_id && creatorWorkspaceId === remixed.workspace_id) {
      return { awarded: false, reason: "self_remix", creditsAwarded: 0, creatorWorkspaceId };
    }

    const grant = await applyCreditGrantInTx(tx, {
      workspaceId: creatorWorkspaceId,
      amount: REMIX_REWARD_CREDITS,
      bucket: "topup",
      reason: "remix_reward",
      referenceId: `remix_publish:${remixed.id}`,
    });

    await tx.execute(sql`
      UPDATE projects
      SET remix_reward_granted_at = COALESCE(remix_reward_granted_at, now()),
          updated_at = now()
      WHERE id = ${remixed.id}::uuid
    `);

    if (!grant.applied) {
      return {
        awarded: false,
        reason: "already_awarded",
        creditsAwarded: 0,
        creatorWorkspaceId,
      };
    }

    return {
      awarded: true,
      reason: "awarded",
      creditsAwarded: REMIX_REWARD_CREDITS,
      creatorWorkspaceId,
    };
  });
}
