import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { healAndVerifyProject } from "@/lib/agents/verifier";
import { AI_PROVIDERS } from "@/lib/ai";
import {
  buildAiWiringInstruction,
  BUSINESS_MODULE_IDS,
  getBusinessModuleMeta,
  normalizeBusinessModules,
} from "@/lib/business-modules";
import { db, schema } from "@/lib/db";
import { HttpError, handleRoute, readJson } from "@/lib/http";
import { currentGeneration, getOwnedProject, projectView, updateProject } from "@/lib/projects";
import { requireApiUser } from "@/lib/session";
import { appSpecSchema } from "@/lib/spec";
import { templateLockedPaths } from "@/lib/templates";
import { assertProjectIdle, enqueueWorkflow } from "@/lib/workflows/queue";

export const maxDuration = 300;

const bodySchema = z.object({
  modules: z.array(z.enum(BUSINESS_MODULE_IDS)).max(BUSINESS_MODULE_IDS.length),
  applyWithAi: z.boolean().default(false),
  provider: z.enum(AI_PROVIDERS).optional(),
});

/**
 * Installs or updates Plug-and-Play Business Modules (P2-3) on a project:
 * - Instant mode (default, 0 AI tokens): deterministically injects verified module files,
 *   SEO metadata/robots/sitemap, and records a new restorable generation snapshot.
 * - AI wire-up mode (`applyWithAi: true`): installs the modules and enqueues a targeted AI edit
 *   to connect buttons, forms, and drawers directly into the app's screens.
 */
export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const project = await getOwnedProject(user.id, id);
    await assertProjectIdle(project.id);

    if (!project.spec) {
      throw new HttpError(400, "ابتدا نقشهٔ نیازمندی‌های پروژه را بسازید.");
    }

    const body = await readJson(request, (v) => bodySchema.parse(v));
    const previousModules = normalizeBusinessModules(project.spec.businessModules);
    const nextModules = normalizeBusinessModules(body.modules);
    const newlyAdded = nextModules.filter((m) => !previousModules.includes(m));
    const nextSpec = appSpecSchema.parse({
      ...project.spec,
      businessModules: nextModules,
    });

    const generation = await currentGeneration(project);

    // Pre-generation project: persist selection on AppSpec so Stage 2 builds with these modules.
    if (!generation || !generation.aiFiles?.length) {
      const updated = await updateProject(project.id, { spec: nextSpec });
      return NextResponse.json({
        mode: "spec-only",
        modules: nextModules,
        project: await projectView(updated),
      });
    }

    // Post-generation project: immediately re-render + compiler-verify with updated business modules.
    const existingLibraries = generation.libraries ?? [];
    const lockedPaths = new Set(
      templateLockedPaths(project.template, project.slug, nextSpec, existingLibraries),
    );
    const verified = healAndVerifyProject({
      template: project.template,
      slug: project.slug,
      spec: nextSpec,
      aiFiles: generation.aiFiles,
      libraries: existingLibraries,
      lockedPaths,
    });

    if (!verified.rendered || verified.verification.status !== "passed") {
      throw new HttpError(
        422,
        "به‌روزرسانی خودکار فایل‌های ماژول با ساختار فعلی کد تداخل داشت؛ از گزینهٔ «اتصال هوشمند با AI» استفاده کنید.",
      );
    }

    const activeTitles = nextModules.map((m) => getBusinessModuleMeta(m).title);
    const notes =
      activeTitles.length > 0
        ? `ماژول‌های کسب‌وکار نصب و تأیید شدند: ${activeTitles.join("، ")}.`
        : "ماژول‌های کسب‌وکار از پروژه غیرفعال شدند.";

    const [job] = await db()
      .insert(schema.generationJobs)
      .values({
        projectId: project.id,
        kind: "edit",
        provider: "business-modules",
        model: nextModules.length ? `modules:${nextModules.join(",")}` : "modules:none",
        status: "succeeded",
        files: verified.rendered.files,
        aiFiles: verified.aiFiles,
        libraries: verified.libraries,
        warnings: verified.rendered.warnings,
        notes,
        finishedAt: new Date(),
      })
      .returning({ id: schema.generationJobs.id });

    await db()
      .update(schema.projects)
      .set({
        spec: nextSpec,
        currentGenerationId: job!.id,
        status: "generated",
        lastError: null,
        updatedAt: new Date(),
      })
      .where(eq(schema.projects.id, project.id));

    const refreshed = await getOwnedProject(user.id, project.id);

    if (body.applyWithAi && nextModules.length > 0) {
      const targetModules = newlyAdded.length > 0 ? newlyAdded : nextModules;
      await enqueueWorkflow(user, refreshed, {
        kind: "edit",
        provider: body.provider ?? (project.aiProvider as "openai" | "anthropic" | "gemini"),
        instruction: buildAiWiringInstruction(targetModules),
      });
      const withWorkflow = await getOwnedProject(user.id, project.id);
      return NextResponse.json(
        {
          mode: "ai",
          modules: nextModules,
          generationId: job!.id,
          project: await projectView(withWorkflow),
        },
        { status: 202 },
      );
    }

    return NextResponse.json({
      mode: "instant",
      modules: nextModules,
      generationId: job!.id,
      project: await projectView(refreshed),
    });
  });
}
