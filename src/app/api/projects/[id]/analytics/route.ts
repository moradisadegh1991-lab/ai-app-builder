import { NextResponse } from "next/server";
import { handleRoute } from "@/lib/http";
import { getProjectAnalyticsSummary } from "@/lib/project-analytics";
import { getOwnedProject } from "@/lib/projects";
import type { ProjectRouteContext } from "@/lib/route-helpers";
import { requireApiUser } from "@/lib/session";

/** Returns built-in analytics (pageviews, unique visitors, forms, orders, revenue, daily trend) for an owned project. */
export async function GET(request: Request, ctx: ProjectRouteContext) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const project = await getOwnedProject(user.id, id);
    const daysParam = Number(new URL(request.url).searchParams.get("days") ?? "14");
    const analytics = await getProjectAnalyticsSummary(
      project.id,
      Number.isFinite(daysParam) ? daysParam : 14,
    );
    return NextResponse.json({ analytics });
  });
}
