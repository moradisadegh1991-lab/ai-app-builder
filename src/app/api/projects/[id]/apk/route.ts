import { readFile } from "node:fs/promises";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { HttpError, handleRoute } from "@/lib/http";
import { localApkFilePath } from "@/lib/local-apk-builder";
import { downloadApkUrl } from "@/lib/pipeline";
import { getOwnedProject, latestBuild } from "@/lib/projects";
import type { ProjectRouteContext } from "@/lib/route-helpers";
import { requireApiUser } from "@/lib/session";

/**
 * Streams an in-server compiled APK directly from disk (provider === "local"),
 * or redirects to a short-lived signed download URL for GitHub/managed builds.
 */
export async function GET(request: Request, ctx: ProjectRouteContext) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const project = await getOwnedProject(user.id, (await ctx.params).id);
    const buildId = new URL(request.url).searchParams.get("buildId");

    let build: schema.BuildJob | null = null;
    if (buildId) {
      if (!/^[0-9a-f-]{36}$/i.test(buildId)) throw new HttpError(404, "بیلد مورد نظر پیدا نشد.");
      const [found] = await db()
        .select()
        .from(schema.buildJobs)
        .where(and(eq(schema.buildJobs.id, buildId), eq(schema.buildJobs.projectId, project.id)))
        .limit(1);
      build = found ?? null;
    } else {
      build = await latestBuild(project.id);
    }

    if (build?.provider === "local") {
      if (build.conclusion !== "success") {
        throw new HttpError(404, "هنوز APK موفقی برای این بیلد ساخته نشده است.");
      }
      const filePath = localApkFilePath(build.id);
      let buf: Buffer;
      try {
        buf = await readFile(filePath);
      } catch {
        throw new HttpError(404, "فایل APK روی سرور پیدا نشد؛ لطفاً یک بار دیگر بیلد بگیرید.");
      }
      const rawName = build.apkName ?? `${project.slug}.apk`;
      const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, "-");
      return new Response(new Uint8Array(buf), {
        status: 200,
        headers: {
          "content-type": "application/vnd.android.package-archive",
          "content-disposition": `attachment; filename="${safeName}"`,
          "content-length": String(buf.length),
          "cache-control": "private, no-store",
        },
      });
    }

    const url = await downloadApkUrl(user, project, buildId);
    return NextResponse.redirect(url, { status: 302 });
  });
}
