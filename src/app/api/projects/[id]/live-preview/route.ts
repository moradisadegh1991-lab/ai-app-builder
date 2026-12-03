import { NextResponse } from "next/server";
import { handleRoute } from "@/lib/http";
import { buildLivePreviewHtml } from "@/lib/preview/bundle";
import { currentGeneration, getOwnedProject } from "@/lib/projects";
import type { ProjectRouteContext } from "@/lib/route-helpers";
import { requireApiUser } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * Compiles the project's active generated React/Tailwind code in-memory into an
 * isolated, zero-CDN HTML document for `<iframe sandbox="allow-scripts" srcDoc={...} />`.
 */
export async function GET(_request: Request, ctx: ProjectRouteContext) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const project = await getOwnedProject(user.id, id);
    const generation = await currentGeneration(project);

    if (!generation?.files?.length) {
      return NextResponse.json(
        { ok: false, reason: "no-files", warnings: [], generationId: null },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }

    const result = await buildLivePreviewHtml({
      files: generation.files,
      spec: project.spec,
      template: project.template,
      slug: project.slug,
    });

    return NextResponse.json(
      {
        ...result,
        generationId: generation.id,
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      },
    );
  });
}
