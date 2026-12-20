import { and, eq, ne, sql } from "drizzle-orm";
import { generateBrandAssets, svgToDataUri } from "./brand-assets";
import { db, schema } from "./db";
import { env } from "./env";
import { HttpError } from "./http";
import * as github from "./integrations/github";
import { getIntegration } from "./integrations/store";
import {
  managedHostingDomain,
  managedPublishUrls,
  normalizeSubdomain,
  validateSubdomain,
} from "./managed-hosting-domain";
import { buildLivePreviewHtml } from "./preview/bundle";
import { buildAnalyticsTrackerCode } from "./project-analytics";
import { scanProjectFiles } from "@/security/scanner";
import type { AppSpec } from "./spec";
import type { GeneratedFile } from "./templates/types";

export {
  DEFAULT_MANAGED_DOMAIN,
  extractSubdomainFromHost,
  managedHostingDomain,
  managedPublishUrls,
  normalizeSubdomain,
  RESERVED_SUBDOMAINS,
  validateSubdomain,
} from "./managed-hosting-domain";

function escapeHtmlAttr(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Strict response headers used when serving published sites publicly on `*.idea2app.ir` or `/sites/[subdomain]`. */
export const MANAGED_SITE_SECURITY_HEADERS: Record<string, string> = {
  "content-type": "text/html; charset=utf-8",
  "content-security-policy":
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cache-control": "public, max-age=30, stale-while-revalidate=60",
};

/**
 * Compiles a project's current generated source into a standalone, zero-CDN, CSP-hardened HTML bundle
 * enriched with Brand Favicon, OpenGraph metadata, and theme-color for instant managed hosting.
 */
export async function buildManagedPublishHtml(input: {
  template: schema.AppTemplate;
  slug: string;
  subdomain: string;
  spec: AppSpec | null;
  files: GeneratedFile[];
}): Promise<{ ok: true; html: string; bundledBytes: number } | { ok: false; error: string }> {
  if (input.template === "expo") {
    return {
      ok: false,
      error: "پروژه‌های بومی Expo برای نصب به‌صورت فایل اندروید APK هستند و روی ساب‌دامین وب منتشر نمی‌شوند.",
    };
  }

  const securityScan = scanProjectFiles(input.files);
  if (securityScan.blocked) {
    const firstIssues = securityScan.findings
      .filter((f) => f.severity === "block")
      .slice(0, 3)
      .map((f) => `${f.file}:${f.line} (${f.message})`)
      .join(" | ");
    return {
      ok: false,
      error: `انتشار توسط گیت امنیتی مسدود شد: ${firstIssues}`,
    };
  }

  const compiled = await buildLivePreviewHtml({
    template: input.template,
    slug: input.slug,
    spec: input.spec,
    files: input.files,
  });

  if (!compiled.ok || !compiled.html) {
    return {
      ok: false,
      error: compiled.error ?? "کامپایل بستهٔ انتشار فوری ناموفق بود.",
    };
  }

  const spec = input.spec;
  const urls = managedPublishUrls(input.subdomain);
  const title = escapeHtmlAttr(spec?.appName ?? input.slug);
  const description = escapeHtmlAttr((spec?.summary ?? "").slice(0, 160));
  const themeColor = spec?.primaryColor ?? "#087a63";

  let headExtras = `    <meta name="theme-color" content="${escapeHtmlAttr(themeColor)}" />
    <meta name="description" content="${description}" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:url" content="${escapeHtmlAttr(urls.url)}/" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
`;

  if (spec) {
    const brand = generateBrandAssets(spec);
    const faviconUri = svgToDataUri(brand.iconSvg);
    headExtras += `    <link rel="icon" type="image/svg+xml" href="${faviconUri}" />\n`;
  }

  let html = compiled.html.includes("</head>")
    ? compiled.html.replace("</head>", `${headExtras}  </head>`)
    : compiled.html;

  const trackerCode = buildAnalyticsTrackerCode(input.subdomain);
  const closeScriptIdx = html.lastIndexOf("</script>");
  if (closeScriptIdx !== -1) {
    html = `${html.slice(0, closeScriptIdx)}\n${trackerCode}\n${html.slice(closeScriptIdx)}`;
  }

  // Subtle organic PLG badge linking back to the Public Showcase Gallery ("شبیه این بساز").
  const showcaseHref = `https://${managedHostingDomain()}/showcase`;
  const plgBadge = `<a href="${escapeHtmlAttr(showcaseHref)}" target="_blank" rel="noopener noreferrer" style="position:fixed;left:12px;bottom:12px;z-index:2147483000;display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border-radius:999px;background:rgba(15,23,42,.88);color:#fff;font:600 11px/1.2 Tahoma,system-ui,sans-serif;text-decoration:none;box-shadow:0 6px 18px rgba(15,23,42,.22);border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(6px)">ساخته‌شده با Idea2App AI · شبیه این بساز</a>`;
  if (html.includes("</body>")) {
    html = html.replace("</body>", `${plgBadge}\n  </body>`);
  }

  return {
    ok: true,
    html,
    bundledBytes: Buffer.byteLength(html, "utf8"),
  };
}

/** Suggests a valid default subdomain derived from the project's slug. */
export function defaultSubdomainForProject(slug: string, projectId: string): string {
  const check = validateSubdomain(slug);
  if (check.ok) return check.subdomain;
  const fallback = normalizeSubdomain(`app-${projectId.slice(0, 8)}`);
  return fallback.length >= 3 ? fallback : `app-${projectId.replace(/-/g, "").slice(0, 8)}`;
}

/** Publishes or updates a project's current code snapshot on its managed `*.idea2app.ir` subdomain. */
export async function publishProjectToManagedSubdomain(
  project: schema.Project,
  generation: schema.GenerationJob,
  requestedSubdomain?: string,
): Promise<schema.ManagedPublish> {
  if (!generation.files?.length || generation.status !== "succeeded" || generation.kind === "spec") {
    throw new HttpError(400, "ابتدا کد پروژه را بسازید؛ سپس با ۱ کلیک منتشر کنید.");
  }

  const [existingForProject] = await db()
    .select()
    .from(schema.managedPublishes)
    .where(eq(schema.managedPublishes.projectId, project.id))
    .limit(1);

  const rawTarget = requestedSubdomain?.trim()
    ? requestedSubdomain.trim()
    : existingForProject?.subdomain ?? defaultSubdomainForProject(project.slug, project.id);

  const validation = validateSubdomain(rawTarget);
  if (!validation.ok) {
    throw new HttpError(400, validation.error);
  }
  const subdomain = validation.subdomain;

  // Ensure another project doesn't already own this subdomain
  const [conflict] = await db()
    .select({ id: schema.managedPublishes.id })
    .from(schema.managedPublishes)
    .where(
      and(
        eq(schema.managedPublishes.subdomain, subdomain),
        ne(schema.managedPublishes.projectId, project.id),
      ),
    )
    .limit(1);

  if (conflict) {
    throw new HttpError(
      409,
      `ساب‌دامین «${subdomain}.${managedHostingDomain()}» قبلاً توسط پروژهٔ دیگری ثبت شده است؛ نام دیگری انتخاب کنید.`,
    );
  }

  const built = await buildManagedPublishHtml({
    template: project.template,
    slug: project.slug,
    subdomain,
    spec: project.spec,
    files: generation.files,
  });
  if (!built.ok) {
    throw new HttpError(422, built.error);
  }

  const now = new Date();
  let result: schema.ManagedPublish;
  if (existingForProject) {
    const [updated] = await db()
      .update(schema.managedPublishes)
      .set({
        generationId: generation.id,
        subdomain,
        status: "live",
        html: built.html,
        bundledBytes: built.bundledBytes,
        publishedAt: now,
        updatedAt: now,
      })
      .where(eq(schema.managedPublishes.id, existingForProject.id))
      .returning();
    result = updated!;
  } else {
    const [inserted] = await db()
      .insert(schema.managedPublishes)
      .values({
        projectId: project.id,
        generationId: generation.id,
        subdomain,
        status: "live",
        html: built.html,
        bundledBytes: built.bundledBytes,
        publishedAt: now,
        updatedAt: now,
      })
      .returning();
    result = inserted!;
  }

  // Auto-wire online Android app builds to their newly published managed subdomain.
  if (project.kind === "app" && project.spec?.needsBackend) {
    const liveUrl = managedPublishUrls(result.subdomain).url;
    await syncAppBackendUrlToBuildRepos(project, liveUrl).catch(() => undefined);
  }

  return result;
}

/**
 * Resolves the authoritative live backend URL for an online mobile app:
 * 1. Verified custom domain (`https://<domain>`)
 * 2. Live managed platform subdomain (`https://<subdomain>.<managedHostingDomain>`)
 * 3. Online VPS agent URL
 * 4. Legacy deployment URL (for older rows)
 */
export async function resolveProjectBackendUrl(projectId: string): Promise<string | null> {
  const [[customDomain], [managedPublish], [agent], [deployment]] = await Promise.all([
    db()
      .select({ domain: schema.customDomains.domain })
      .from(schema.customDomains)
      .where(and(eq(schema.customDomains.projectId, projectId), eq(schema.customDomains.status, "verified")))
      .limit(1)
      .catch(() => []),
    db()
      .select({ subdomain: schema.managedPublishes.subdomain, status: schema.managedPublishes.status })
      .from(schema.managedPublishes)
      .where(eq(schema.managedPublishes.projectId, projectId))
      .limit(1)
      .catch(() => []),
    db()
      .select()
      .from(schema.vpsAgents)
      .where(eq(schema.vpsAgents.projectId, projectId))
      .limit(1)
      .catch(() => []),
    db()
      .select()
      .from(schema.deployments)
      .where(eq(schema.deployments.projectId, projectId))
      .limit(1)
      .catch(() => []),
  ]);

  if (customDomain?.domain) {
    return `https://${customDomain.domain}`;
  }
  if (managedPublish?.status === "live" && managedPublish.subdomain) {
    return managedPublishUrls(managedPublish.subdomain).url;
  }
  if (agent?.status === "online" && agent.url && /^https?:\/\//.test(agent.url)) {
    return agent.url;
  }
  if (deployment?.status === "ready" && deployment.url && /^https?:\/\//.test(deployment.url)) {
    return deployment.url;
  }
  return null;
}

/** Best-effort sync of `API_URL` into linked Android APK build repositories (managed and/or personal). */
export async function syncAppBackendUrlToBuildRepos(project: schema.Project, backendUrl: string): Promise<void> {
  const managedToken = env.managedApkGithubToken()?.trim();
  if (managedToken && project.managedBuildOwner && project.managedBuildRepo) {
    await github
      .setRepositoryVariable(managedToken, project.managedBuildOwner, project.managedBuildRepo, "API_URL", backendUrl)
      .catch(() => undefined);
  }
  if (project.githubOwner && project.githubRepo) {
    const gh = await getIntegration(project.userId, "github").catch(() => null);
    if (gh?.secret) {
      await github
        .setRepositoryVariable(gh.secret, project.githubOwner, project.githubRepo, "API_URL", backendUrl)
        .catch(() => undefined);
    }
  }
}

/** Takes a managed publish offline (returns 404 publicly) while keeping the subdomain reserved for the owner. */
export async function unpublishManagedSite(projectId: string): Promise<boolean> {
  const rows = await db()
    .update(schema.managedPublishes)
    .set({ status: "unpublished", updatedAt: new Date() })
    .where(eq(schema.managedPublishes.projectId, projectId))
    .returning({ id: schema.managedPublishes.id });
  return rows.length > 0;
}

export async function loadManagedSiteStatus(
  subdomain: string,
): Promise<{ status: "live"; site: schema.ManagedPublish } | { status: "expired" } | { status: "not_found" }> {
  const check = validateSubdomain(subdomain);
  if (!check.ok) return { status: "not_found" };

  const [existing] = await db()
    .select()
    .from(schema.managedPublishes)
    .where(
      and(
        eq(schema.managedPublishes.subdomain, check.subdomain),
        eq(schema.managedPublishes.status, "live"),
      ),
    )
    .limit(1);

  if (!existing) return { status: "not_found" };

  const [sub] = await db()
    .select({ expiresAt: schema.projectHostingSubscriptions.expiresAt })
    .from(schema.projectHostingSubscriptions)
    .where(eq(schema.projectHostingSubscriptions.projectId, existing.projectId))
    .limit(1)
    .catch(() => []);

  const effectiveExpiry = sub?.expiresAt ?? existing.hostingExpiresAt ?? null;
  if (effectiveExpiry && effectiveExpiry.getTime() <= Date.now()) {
    return { status: "expired" };
  }

  const [site] = await db()
    .update(schema.managedPublishes)
    .set({ viewsCount: sql`${schema.managedPublishes.viewsCount} + 1` })
    .where(eq(schema.managedPublishes.id, existing.id))
    .returning();

  return site ? { status: "live", site } : { status: "not_found" };
}

/** Loads a live published site by subdomain and atomically increments its view counter. */
export async function loadLiveManagedSite(subdomain: string): Promise<schema.ManagedPublish | null> {
  const res = await loadManagedSiteStatus(subdomain);
  return res.status === "live" ? res.site : null;
}
