import { NextResponse } from "next/server";
import { getProjectSettlementStatus } from "@/lib/billing/project-settlement";
import { HttpError, handleRoute } from "@/lib/http";
import { currentGeneration, getOwnedProject } from "@/lib/projects";
import { requireApiUser } from "@/lib/session";
import { buildZipBuffer } from "@/lib/zip";

export const dynamic = "force-dynamic";

/**
 * Exports the complete runnable project source archive as a standard `.zip` file,
 * strictly gated on financial settlement (`getProjectSettlementStatus`).
 */
export async function GET(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const project = await getOwnedProject(user.id, id);
    const generation = await currentGeneration(project);

    const hasCode = Boolean(generation?.files?.length);
    if (!hasCode || !generation?.files?.length) {
      throw new HttpError(400, "ابتدا کد پروژه را تولید کنید تا امکان دریافت فایل ZIP فراهم شود.");
    }

    const settlement = await getProjectSettlementStatus(user.id, user.email, project.id, hasCode);
    if (!settlement.settled) {
      throw new HttpError(
        402,
        settlement.reason ?? "برای دریافت فایل کامل پروژه (ZIP)، ابتدا تسویه حساب پروژه را تکمیل کنید.",
      );
    }

    const zipBuffer = buildZipBuffer(
      generation.files.map((f) => ({
        path: f.path,
        content: f.content,
      })),
    );

    const safeSlug =
      (project.slug || "idea2app-project")
        .replace(/[^a-zA-Z0-9._-]+/g, "-")
        .replace(/^-+|-+$/g, "") || "idea2app-project";

    return new NextResponse(new Uint8Array(zipBuffer), {
      status: 200,
      headers: {
        "content-type": "application/zip",
        "content-disposition": `attachment; filename="${safeSlug}-source.zip"`,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  });
}
