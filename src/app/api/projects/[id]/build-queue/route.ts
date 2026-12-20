import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, schema } from "@/lib/db";
import { env } from "@/lib/env";
import { HttpError, handleRoute } from "@/lib/http";
import { currentGeneration, getOwnedProject } from "@/lib/projects";
import { requireApiUser } from "@/lib/session";
import { scanProjectFiles } from "@/security/scanner";
import { enqueueAppBuild, type BuildPlanCode } from "@/workers/buildWorker";

export const dynamic = "force-dynamic";

/**
 * Enqueues an isolated ephemeral Docker build in the BullMQ `app-builds` queue.
 * Runs the Pre-Publish Security Gate synchronously first so unsafe builds fail fast.
 */
export async function POST(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const project = await getOwnedProject(user.id, id);

    if (!env.redisUrl()) {
      throw new HttpError(503, "صف ساخت ایزوله هنوز فعال نشده است (REDIS_URL تنظیم نشده است).");
    }

    const generation = await currentGeneration(project);
    const filesJson = project.filesJson ?? generation?.files ?? null;
    if (!filesJson || (Array.isArray(filesJson) && filesJson.length === 0)) {
      throw new HttpError(400, "ابتدا کد پروژه را تولید کنید تا امکان ساخت وجود داشته باشد.");
    }

    const scan = scanProjectFiles(filesJson);
    if (scan.blocked) {
      return NextResponse.json(
        {
          ok: false,
          error: "گیت امنیتی پیش از ساخت، موارد مسدودکننده در کد پروژه شناسایی کرد.",
          findings: scan.findings,
        },
        { status: 422 },
      );
    }

    let planCode: BuildPlanCode = "free";
    if (project.workspaceId) {
      const [ws] = await db()
        .select({ planCode: schema.workspaces.planCode })
        .from(schema.workspaces)
        .where(eq(schema.workspaces.id, project.workspaceId))
        .limit(1);
      if (ws?.planCode) {
        planCode = ws.planCode as BuildPlanCode;
      }
    }

    const jobId = randomUUID();
    const queued = await enqueueAppBuild({
      projectId: project.id,
      jobId,
      slug: project.slug,
      planCode,
      filesJson,
    });

    return NextResponse.json(
      {
        ok: true,
        queue: "app-builds",
        jobId: queued.jobId,
        priority: queued.priority,
        planCode,
      },
      { status: 202 },
    );
  });
}
