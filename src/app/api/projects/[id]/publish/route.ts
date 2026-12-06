import { NextResponse } from "next/server";
import { z } from "zod";
import { HttpError, handleRoute, readJson } from "@/lib/http";
import {
  managedPublishUrls,
  publishProjectToManagedSubdomain,
  unpublishManagedSite,
} from "@/lib/managed-hosting";
import { currentGeneration, getOwnedProject, projectView } from "@/lib/projects";
import { requireApiUser } from "@/lib/session";
import { updateProjectShowcaseSettings, type ShowcaseCategory } from "@/lib/showcase";

const publishBodySchema = z.object({
  subdomain: z.string().trim().max(60).optional(),
});

const showcasePatchSchema = z.object({
  enabled: z.boolean(),
  category: z.enum(["commerce", "booking", "business", "mobile", "content"]).optional(),
  tagline: z.string().trim().max(180).optional(),
});

/** Publishes or updates the project's active code snapshot immediately on a managed `*.idea2app.ir` subdomain. */
export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const project = await getOwnedProject(user.id, id);

    const generation = await currentGeneration(project);
    if (!generation) {
      throw new HttpError(400, "ابتدا کد پروژه را بسازید؛ سپس با ۱ کلیک منتشر کنید.");
    }

    let subdomain: string | undefined;
    const contentLength = request.headers.get("content-length");
    if (contentLength !== "0") {
      const text = await request.text();
      if (text.trim()) {
        const parsed = publishBodySchema.parse(JSON.parse(text));
        subdomain = parsed.subdomain;
      }
    }

    const record = await publishProjectToManagedSubdomain(project, generation, subdomain);
    const urls = managedPublishUrls(record.subdomain);
    const fresh = await getOwnedProject(user.id, id);

    return NextResponse.json({
      publish: {
        subdomain: record.subdomain,
        status: record.status,
        url: urls.url,
        previewPath: urls.previewPath,
        generationId: record.generationId,
        bundledBytes: record.bundledBytes,
        viewsCount: record.viewsCount,
        publishedAt: record.publishedAt.toISOString(),
      },
      project: await projectView(fresh),
    });
  });
}

/** Unpublishes the project's managed subdomain (stops serving publicly while keeping the subdomain reserved). */
export async function DELETE(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const project = await getOwnedProject(user.id, id);
    await unpublishManagedSite(project.id);
    const fresh = await getOwnedProject(user.id, id);
    return NextResponse.json({ project: await projectView(fresh) });
  });
}

/** Toggles Public Showcase Gallery visibility ("نمایش در گالری عمومی نمونه‌کارها") for a live published project. */
export async function PATCH(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const project = await getOwnedProject(user.id, id);
    const body = await readJson(request, (raw) => showcasePatchSchema.parse(raw));
    await updateProjectShowcaseSettings(project, {
      enabled: body.enabled,
      category: body.category as ShowcaseCategory | undefined,
      tagline: body.tagline,
    });
    const fresh = await getOwnedProject(user.id, id);
    return NextResponse.json({ project: await projectView(fresh) });
  });
}
