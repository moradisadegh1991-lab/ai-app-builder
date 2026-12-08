import { NextResponse } from "next/server";
import { isAdaptiveModelRoutingEnabled } from "@/lib/ai/adaptive-routing";
import { buildAdvisorReport } from "@/lib/ai/build-advisor";
import { handleRoute } from "@/lib/http";
import { getOwnedProject } from "@/lib/projects";
import type { ProjectRouteContext } from "@/lib/route-helpers";
import { requireApiUser } from "@/lib/session";

/**
 * Read-only, zero-token-cost endpoint returning complexity analysis and 4 budget/quality
 * build profiles with token ranges, Toman cost estimates, and calibrated quality fit.
 */
export async function GET(request: Request, ctx: ProjectRouteContext) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const project = await getOwnedProject(user.id, (await ctx.params).id);
    const url = new URL(request.url);
    const kind = url.searchParams.get("kind") === "spec" ? "spec" : "code";

    const allowGptFlagship = /^(1|true)$/i.test(process.env.AI_ADVISOR_ALLOW_GPT_FLAGSHIP?.trim() ?? "");
    const stagedBackend = isAdaptiveModelRoutingEnabled();

    const report = buildAdvisorReport(
      {
        kind,
        idea: project.idea,
        spec: project.spec,
        textLength: project.idea.length,
        screens: project.spec?.screens.length ?? 1,
        needsBackend: project.spec?.needsBackend ?? project.needsCloud ?? false,
        attachments: project.attachments?.length ?? 0,
        template: project.template,
      },
      { allowGptFlagship, stagedBackend },
    );

    return NextResponse.json(report, { headers: { "cache-control": "private, no-store" } });
  });
}
