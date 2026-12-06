import { and, count, desc, eq, sql } from "drizzle-orm";
import { activePlan } from "./billing/subscription";
import { db, schema } from "./db";
import { HttpError } from "./http";
import { managedPublishUrls, validateSubdomain } from "./managed-hosting-domain";
import { enforce } from "./rate-limit";
import {
  isShowcaseCategory,
  type ShowcaseCategory,
  type ShowcaseItem,
} from "./showcase-shared";
import {
  buildStarterKitSpec,
  getStarterKit,
  isStarterKitId,
  renderStarterKitProject,
  STARTER_KIT_CATALOG,
} from "./starter-kits";
import { slugify } from "./templates";

export * from "./showcase-shared";

function safeHexColor(color: string | null | undefined): string {
  const raw = (color ?? "").trim();
  if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw;
  if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
    const [, r, g, b] = raw;
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return "#087a63";
}

function safeCreatorLabel(name: string | null | undefined): string {
  const cleaned = (name ?? "").trim();
  if (!cleaned) return "سازندهٔ Idea2App";
  // Show first name / display label only, never expose emails.
  if (cleaned.includes("@")) return "سازندهٔ Idea2App";
  return cleaned.slice(0, 28);
}

/**
 * Lists public showcase items: opted-in live community projects first (ordered by remixes & views),
 * followed by curated official Starter Kit showcases so the gallery is always rich and interactive.
 */
export async function listPublicShowcaseItems(options: {
  category?: string | null;
  kind?: "app" | "website" | null;
  query?: string | null;
  limit?: number;
} = {}): Promise<{ items: ShowcaseItem[]; stats: { totalShowcases: number; communityCount: number; totalRemixes: number; totalViews: number } }> {
  const limit = Math.min(Math.max(options.limit ?? 36, 1), 60);
  const fetchLimit = Math.max(limit * 3, 120);

  const rows = await db()
    .select({
      publishId: schema.managedPublishes.id,
      subdomain: schema.managedPublishes.subdomain,
      viewsCount: schema.managedPublishes.viewsCount,
      remixCount: schema.managedPublishes.remixCount,
      showcaseCategory: schema.managedPublishes.showcaseCategory,
      showcaseTagline: schema.managedPublishes.showcaseTagline,
      showcasePublishedAt: schema.managedPublishes.showcasePublishedAt,
      publishedAt: schema.managedPublishes.publishedAt,
      projectName: schema.projects.name,
      projectIdea: schema.projects.idea,
      projectKind: schema.projects.kind,
      projectTemplate: schema.projects.template,
      projectSpec: schema.projects.spec,
      creatorName: schema.users.name,
    })
    .from(schema.managedPublishes)
    .innerJoin(schema.projects, eq(schema.managedPublishes.projectId, schema.projects.id))
    .innerJoin(schema.users, eq(schema.projects.userId, schema.users.id))
    .where(
      and(
        eq(schema.managedPublishes.status, "live"),
        eq(schema.managedPublishes.showcaseEnabled, true),
      ),
    )
    .orderBy(desc(schema.managedPublishes.remixCount), desc(schema.managedPublishes.viewsCount))
    .limit(fetchLimit);

  const communityItems: ShowcaseItem[] = rows.map((row) => {
    const spec = row.projectSpec;
    const urls = managedPublishUrls(row.subdomain);
    const category: ShowcaseCategory = isShowcaseCategory(row.showcaseCategory)
      ? row.showcaseCategory
      : row.projectKind === "app"
        ? "mobile"
        : "business";
    const tagline =
      (row.showcaseTagline ?? "").trim() ||
      (spec?.summary ?? "").trim() ||
      row.projectIdea.slice(0, 140);

    return {
      key: `community:${row.subdomain}`,
      sourceType: "community",
      sourceId: row.subdomain,
      title: spec?.appName || row.projectName,
      tagline,
      category,
      kind: row.projectKind,
      template: row.projectTemplate,
      primaryColor: safeHexColor(spec?.primaryColor),
      designStyle: spec?.designStyle ?? null,
      screens: (spec?.screens ?? []).map((s) => s.name).slice(0, 5),
      features: (spec?.features ?? []).slice(0, 4),
      previewUrl: urls.previewPath,
      publicUrl: urls.url,
      creatorLabel: safeCreatorLabel(row.creatorName),
      viewsCount: row.viewsCount,
      remixCount: row.remixCount,
      badge: "ساختهٔ کاربران",
      ideaPrompt: row.projectIdea.slice(0, 800),
      publishedAt: (row.showcasePublishedAt ?? row.publishedAt).toISOString(),
    };
  });

  const officialItems: ShowcaseItem[] = STARTER_KIT_CATALOG.map((kit) => ({
    key: `starter-kit:${kit.id}`,
    sourceType: "starter-kit",
    sourceId: kit.id,
    title: kit.title,
    tagline: kit.subtitle,
    category: kit.category,
    kind: kit.kind,
    template: kit.defaultTemplate,
    primaryColor: kit.primaryColor,
    designStyle: kit.designStyle,
    screens: [...kit.screenNames],
    features: [...kit.highlights],
    previewUrl: `/api/showcase/preview/${kit.id}`,
    publicUrl: null,
    creatorLabel: "تیم Idea2App AI",
    viewsCount: 0,
    remixCount: 0,
    badge: kit.badge,
    ideaPrompt: kit.idea,
    publishedAt: null,
  }));

  const allItems = [...communityItems, ...officialItems];
  const stats = {
    totalShowcases: allItems.length,
    communityCount: communityItems.length,
    totalRemixes: communityItems.reduce((sum, item) => sum + item.remixCount, 0),
    totalViews: communityItems.reduce((sum, item) => sum + item.viewsCount, 0),
  };

  let filtered = allItems;
  if (options.category && options.category !== "all" && isShowcaseCategory(options.category)) {
    filtered = filtered.filter((item) => item.category === options.category);
  }
  if (options.kind === "app" || options.kind === "website") {
    filtered = filtered.filter((item) => item.kind === options.kind);
  }
  const q = (options.query ?? "").trim().toLowerCase();
  if (q) {
    filtered = filtered.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.tagline.toLowerCase().includes(q) ||
        item.features.some((f) => f.toLowerCase().includes(q)) ||
        item.screens.some((s) => s.toLowerCase().includes(q)),
    );
  }

  return { items: filtered.slice(0, limit), stats };
}

/**
 * Updates a project owner's opt-in Public Showcase settings on their managed publish record.
 * Requires the site to be currently live when enabling showcase visibility.
 */
export async function updateProjectShowcaseSettings(
  project: schema.Project,
  input: {
    enabled: boolean;
    category?: ShowcaseCategory;
    tagline?: string;
  },
): Promise<schema.ManagedPublish> {
  const [existing] = await db()
    .select()
    .from(schema.managedPublishes)
    .where(eq(schema.managedPublishes.projectId, project.id))
    .limit(1);

  if (!existing) {
    throw new HttpError(400, "ابتدا پروژه را با ۱ کلیک روی ساب‌دامین رایگان منتشر کنید؛ سپس می‌توانید آن را در گالری عمومی نمایش دهید.");
  }

  if (input.enabled && existing.status !== "live") {
    throw new HttpError(400, "برای نمایش در گالری عمومی، وضعیت انتشار پروژه باید «آنلاین» باشد.");
  }

  const nextCategory =
    input.category && isShowcaseCategory(input.category)
      ? input.category
      : isShowcaseCategory(existing.showcaseCategory)
        ? (existing.showcaseCategory as ShowcaseCategory)
        : project.kind === "app"
          ? "mobile"
          : "business";

  const nextTagline =
    input.tagline !== undefined
      ? input.tagline.trim().slice(0, 180) || null
      : existing.showcaseTagline;

  const now = new Date();
  const [updated] = await db()
    .update(schema.managedPublishes)
    .set({
      showcaseEnabled: input.enabled,
      showcaseCategory: nextCategory,
      showcaseTagline: nextTagline,
      showcasePublishedAt: input.enabled ? existing.showcasePublishedAt ?? now : existing.showcasePublishedAt,
      updatedAt: now,
    })
    .where(eq(schema.managedPublishes.id, existing.id))
    .returning();

  return updated!;
}

/**
 * Clones a public showcase item (either an opted-in live community project or an official Starter Kit)
 * into the authenticated user's own workspace with 0 AI tokens in ~1 second ("شبیه این بساز").
 * Strictly verifies that community sources are both `live` AND `showcaseEnabled === true`.
 */
export async function remixShowcaseIntoProject(
  user: schema.User,
  input: {
    sourceType: "community" | "starter-kit";
    sourceId: string;
    customName?: string;
    customIdea?: string;
  },
): Promise<{ id: string; remixed: boolean }> {
  const { plan, isDeveloper } = await activePlan(user.id);
  if (!isDeveloper) {
    await enforce("project-create", user.id, 20, 3600, "ساخت و ریمیکس پروژه");
  }
  if (plan.maxProjects !== null) {
    const [row] = await db()
      .select({ value: count() })
      .from(schema.projects)
      .where(eq(schema.projects.userId, user.id));
    if ((row?.value ?? 0) >= plan.maxProjects) {
      throw new HttpError(
        403,
        `طرح «${plan.name}» حداکثر ${plan.maxProjects.toLocaleString("fa-IR")} پروژه دارد. یک پروژه را حذف کنید یا طرح را ارتقا دهید.`,
      );
    }
  }

  if (input.sourceType === "starter-kit") {
    if (!isStarterKitId(input.sourceId)) {
      throw new HttpError(404, "نمونه‌کار مورد نظر پیدا نشد.");
    }
    const kit = getStarterKit(input.sourceId)!;
    const spec = buildStarterKitSpec(kit, {
      appName: input.customName?.trim() || kit.spec.appName,
      customIdea: input.customIdea?.trim() || kit.idea,
      needsBackend: false,
    });
    const slug = `${slugify(input.customName ?? kit.id, "app")}-${Math.random().toString(36).slice(2, 7)}`;
    const verified = renderStarterKitProject(kit, {
      slug,
      template: kit.defaultTemplate,
      spec,
    });

    if (verified.verification.status !== "passed" || !verified.rendered) {
      throw new HttpError(500, "آماده‌سازی نسخهٔ ریمیکس ناموفق بود.");
    }

    const [project] = await db()
      .insert(schema.projects)
      .values({
        userId: user.id,
        name: spec.appName,
        slug,
        idea: input.customIdea?.trim() || kit.idea,
        kind: kit.kind,
        template: kit.defaultTemplate,
        needsCloud: kit.kind === "website",
        hosting: kit.kind === "website" ? "vercel" : "none",
        aiProvider: "openai",
        status: "generated",
        spec,
        specApprovedAt: new Date(),
      })
      .returning({ id: schema.projects.id });

    const [job] = await db()
      .insert(schema.generationJobs)
      .values({
        projectId: project!.id,
        kind: "code",
        provider: "starter-kit",
        model: `starter-kit:${kit.id}`,
        status: "succeeded",
        files: verified.rendered.files,
        aiFiles: verified.aiFiles,
        libraries: verified.libraries,
        warnings: verified.rendered.warnings,
        notes: `ریمیکس فوری از گالری نمونه‌کارها («${kit.title}») — آمادهٔ شخصی‌سازی هوشمند.`,
        finishedAt: new Date(),
      })
      .returning({ id: schema.generationJobs.id });

    await db()
      .update(schema.projects)
      .set({ currentGenerationId: job!.id })
      .where(eq(schema.projects.id, project!.id));

    return { id: project!.id, remixed: true };
  }

  // Community Showcase Remix: strictly verify public opt-in & live status.
  const subCheck = validateSubdomain(input.sourceId);
  if (!subCheck.ok) {
    throw new HttpError(404, "نمونه‌کار مورد نظر پیدا نشد.");
  }

  const [source] = await db()
    .select({
      publishId: schema.managedPublishes.id,
      subdomain: schema.managedPublishes.subdomain,
      generationId: schema.managedPublishes.generationId,
      projectName: schema.projects.name,
      projectSlug: schema.projects.slug,
      projectIdea: schema.projects.idea,
      projectKind: schema.projects.kind,
      projectTemplate: schema.projects.template,
      projectSpec: schema.projects.spec,
      files: schema.generationJobs.files,
      aiFiles: schema.generationJobs.aiFiles,
      libraries: schema.generationJobs.libraries,
      warnings: schema.generationJobs.warnings,
    })
    .from(schema.managedPublishes)
    .innerJoin(schema.projects, eq(schema.managedPublishes.projectId, schema.projects.id))
    .innerJoin(schema.generationJobs, eq(schema.managedPublishes.generationId, schema.generationJobs.id))
    .where(
      and(
        eq(schema.managedPublishes.subdomain, subCheck.subdomain),
        eq(schema.managedPublishes.status, "live"),
        eq(schema.managedPublishes.showcaseEnabled, true),
      ),
    )
    .limit(1);

  if (!source || !source.files?.length) {
    throw new HttpError(404, "این نمونه‌کار در گالری عمومی فعال نیست یا قابل ریمیکس نیست.");
  }

  const clonedName = (input.customName?.trim() || `${source.projectName} (نسخهٔ من)`).slice(0, 60);
  const clonedIdea = (input.customIdea?.trim() || source.projectIdea).slice(0, 5000);
  const slug = `${slugify(clonedName, source.projectSlug || "remix")}-${Math.random().toString(36).slice(2, 7)}`;
  const clonedSpec = source.projectSpec
    ? { ...source.projectSpec, appName: clonedName }
    : null;

  const [newProject] = await db()
    .insert(schema.projects)
    .values({
      userId: user.id,
      name: clonedName,
      slug,
      idea: clonedIdea,
      kind: source.projectKind,
      template: source.projectTemplate,
      needsCloud: source.projectKind === "website",
      hosting: source.projectKind === "website" ? "vercel" : "none",
      aiProvider: "openai",
      status: "generated",
      spec: clonedSpec,
      specApprovedAt: new Date(),
    })
    .returning({ id: schema.projects.id });

  const [newJob] = await db()
    .insert(schema.generationJobs)
    .values({
      projectId: newProject!.id,
      kind: "code",
      provider: "showcase-remix",
      model: `showcase-remix:${source.subdomain}`,
      status: "succeeded",
      files: source.files,
      aiFiles: source.aiFiles ?? source.files,
      libraries: source.libraries ?? [],
      warnings: source.warnings ?? [],
      notes: `ریمیکس اجتماعی از نمونه‌کار «${source.projectName}» — آمادهٔ شخصی‌سازی با هوش مصنوعی.`,
      finishedAt: new Date(),
    })
    .returning({ id: schema.generationJobs.id });

  await Promise.all([
    db()
      .update(schema.projects)
      .set({ currentGenerationId: newJob!.id })
      .where(eq(schema.projects.id, newProject!.id)),
    db()
      .update(schema.managedPublishes)
      .set({ remixCount: sql`${schema.managedPublishes.remixCount} + 1` })
      .where(eq(schema.managedPublishes.id, source.publishId)),
  ]);

  return { id: newProject!.id, remixed: true };
}
