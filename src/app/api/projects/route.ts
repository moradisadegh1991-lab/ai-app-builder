import { count, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { AI_PROVIDERS } from "@/lib/ai";
import { db, schema } from "@/lib/db";
import { attachmentsSchema } from "@/lib/attachments";
import { activePlan } from "@/lib/billing/subscription";
import { consumeFreeTrialProductAtomic } from "@/lib/billing/free-trial";
import { HttpError, handleRoute, readJson } from "@/lib/http";
import { enforce } from "@/lib/rate-limit";
import { requireApiUser } from "@/lib/session";
import {
  buildStarterKitSpec,
  getStarterKit,
  renderStarterKitProject,
  STARTER_KIT_IDS,
} from "@/lib/starter-kits";
import { slugify } from "@/lib/templates";

const createSchema = z
  .object({
    idea: z.string().trim().min(15, "ایده را کمی کامل‌تر توضیح دهید.").max(5000),
    attachments: attachmentsSchema.default([]),
    kind: z.enum(["app", "website"]),
    // Apps: Capacitor or Expo. Websites always use the web template.
    template: z.enum(["capacitor", "expo"]).default("capacitor"),
    // Apps only: false = runs only on the phone, true = needs a server/cloud.
    needsCloud: z.boolean().default(false),
    hosting: z.enum(["none", "vps", "vercel"]),
    vpsProvider: z.enum(["own", "oracle", "gcp", "aws"]).optional(),
    aiProvider: z.enum(AI_PROVIDERS),
    name: z.string().trim().max(60).optional(),
    starterKitId: z.enum(STARTER_KIT_IDS).optional(),
  })
  .superRefine((value, ctx) => {
    const online = value.kind === "website" || value.needsCloud;
    if (!online && value.hosting !== "none") {
      ctx.addIssue({ code: "custom", path: ["hosting"], message: "اپ محلی به سرور نیاز ندارد." });
    }
    if (value.hosting === "vps" && !value.vpsProvider) {
      ctx.addIssue({ code: "custom", path: ["vpsProvider"], message: "نوع VPS را انتخاب کنید." });
    }
  });

export async function GET() {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const projects = await db()
      .select({
        id: schema.projects.id,
        name: schema.projects.name,
        status: schema.projects.status,
        template: schema.projects.template,
        kind: schema.projects.kind,
        githubRepo: schema.projects.githubRepo,
        updatedAt: schema.projects.updatedAt,
      })
      .from(schema.projects)
      .where(eq(schema.projects.userId, user.id))
      .orderBy(desc(schema.projects.updatedAt));
    return NextResponse.json({ projects });
  });
}

export async function POST(request: Request) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const body = await readJson(request, (v) => createSchema.parse(v));
    const { plan, isDeveloper } = await activePlan(user.id);
    if (!isDeveloper) {
      await enforce("project-create", user.id, 20, 3600, "ساخت پروژه");
    }
    if (!isDeveloper && plan.id === "free") {
      // Atomic 1-product / 7-day free trial enforcement (SELECT ... FOR UPDATE).
      // Persists on users table so deleting projects never resets the free quota.
      await consumeFreeTrialProductAtomic(user.id);
    } else if (plan.maxProjects !== null) {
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
    const starterKit = body.starterKitId ? getStarterKit(body.starterKitId) : null;
    const name = body.name || starterKit?.spec.appName || (body.kind === "website" ? "سایت جدید" : "اپ جدید");
    const effectiveTemplate = body.kind === "website" ? "web" : body.template;
    // Persian names slugify to nothing, so fall back to a short random suffix.
    const slug = `${slugify(body.name ?? starterKit?.id ?? "", "app")}-${Math.random().toString(36).slice(2, 7)}`;

    if (starterKit) {
      const spec = buildStarterKitSpec(starterKit, {
        appName: body.name,
        customIdea: body.idea,
        needsBackend: body.kind === "app" ? body.needsCloud : false,
      });

      // For web & capacitor, immediately render + compiler-verify the real Starter Kit so
      // the user lands directly on a working Live Preview in ~1 second (0 AI tokens),
      // ready for instant 1-click AI Remix customization.
      if (effectiveTemplate !== "expo") {
        const verified = renderStarterKitProject(starterKit, {
          slug,
          template: effectiveTemplate,
          spec,
        });
        if (verified.verification.status === "passed" && verified.rendered) {
          const [project] = await db()
            .insert(schema.projects)
            .values({
              userId: user.id,
              name: spec.appName,
              slug,
              idea: body.idea,
              attachments: body.attachments.length ? body.attachments : null,
              kind: body.kind,
              template: effectiveTemplate,
              needsCloud: body.kind === "website" || body.needsCloud,
              hosting: body.hosting,
              vpsProvider: body.hosting === "vps" ? body.vpsProvider : null,
              aiProvider: body.aiProvider,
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
              model: `starter-kit:${starterKit.id}`,
              status: "succeeded",
              files: verified.rendered.files,
              aiFiles: verified.aiFiles,
              libraries: verified.libraries,
              warnings: verified.rendered.warnings,
              notes: `ساخت فوری از تمپلیت واقعی و تست‌شدهٔ «${starterKit.title}» — آمادهٔ پیش‌نمایش زنده و شخصی‌سازی هوشمند (Remix).`,
              finishedAt: new Date(),
            })
            .returning({ id: schema.generationJobs.id });

          await db()
            .update(schema.projects)
            .set({ currentGenerationId: job!.id })
            .where(eq(schema.projects.id, project!.id));

          return NextResponse.json({ id: project!.id, remixed: true }, { status: 201 });
        }
      }

      // Fallback (e.g. Expo native target): seed the structured spec so AI can generate directly from it.
      const [project] = await db()
        .insert(schema.projects)
        .values({
          userId: user.id,
          name: spec.appName,
          slug,
          idea: body.idea,
          attachments: body.attachments.length ? body.attachments : null,
          kind: body.kind,
          template: effectiveTemplate,
          needsCloud: body.kind === "website" || body.needsCloud,
          hosting: body.hosting,
          vpsProvider: body.hosting === "vps" ? body.vpsProvider : null,
          aiProvider: body.aiProvider,
          status: "spec_ready",
          spec,
        })
        .returning({ id: schema.projects.id });
      return NextResponse.json({ id: project!.id, remixed: false }, { status: 201 });
    }

    const [project] = await db()
      .insert(schema.projects)
      .values({
        userId: user.id,
        name,
        slug,
        idea: body.idea,
        attachments: body.attachments.length ? body.attachments : null,
        kind: body.kind,
        template: effectiveTemplate,
        needsCloud: body.kind === "website" || body.needsCloud,
        hosting: body.hosting,
        vpsProvider: body.hosting === "vps" ? body.vpsProvider : null,
        aiProvider: body.aiProvider,
      })
      .returning({ id: schema.projects.id });
    return NextResponse.json({ id: project!.id }, { status: 201 });
  });
}
