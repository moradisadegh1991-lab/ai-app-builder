import { NextResponse } from "next/server";
import { isAdaptiveModelRoutingEnabled, parseAdaptiveModelAllowlist } from "@/lib/ai/adaptive-routing";
import { applyEmpiricalCalibration, buildAdvisorReport } from "@/lib/ai/build-advisor";
import { loadAdvisorCalibrationStats } from "@/lib/ai/build-advisor-calibration";
import { handleRoute } from "@/lib/http";
import { getOwnedProject } from "@/lib/projects";
import type { ProjectRouteContext } from "@/lib/route-helpers";
import { requireApiUser } from "@/lib/session";

/**
 * Read-only, zero-token-cost endpoint returning complexity analysis and 4 budget/quality
 * build profiles with token ranges, Toman cost estimates, and empirically calibrated quality fit.
 */
export async function GET(request: Request, ctx: ProjectRouteContext) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const project = await getOwnedProject(user.id, (await ctx.params).id);
    const url = new URL(request.url);
    const kind = url.searchParams.get("kind") === "spec" ? "spec" : "code";

    const stagedBackend = isAdaptiveModelRoutingEnabled();
    const routingEnabled = stagedBackend && process.env.AI_GATEWAY_KIND === "arvan" && parseAdaptiveModelAllowlist().length > 0;

    const baseReport = buildAdvisorReport(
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
      { stagedBackend },
    );

    const historicalStats = await loadAdvisorCalibrationStats(kind, baseReport.complexity.level);
    const report = applyEmpiricalCalibration(baseReport, historicalStats);

    return NextResponse.json({ ...report, routingEnabled }, { headers: { "cache-control": "private, no-store" } });
  });
}
