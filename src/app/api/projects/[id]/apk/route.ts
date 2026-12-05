import { NextResponse } from "next/server";
import { handleRoute } from "@/lib/http";
import { downloadApkUrl } from "@/lib/pipeline";
import { getOwnedProject } from "@/lib/projects";
import type { ProjectRouteContext } from "@/lib/route-helpers";
import { requireApiUser } from "@/lib/session";

/**
 * Redirects to a short-lived signed download URL, so private user repos and
 * platform-managed cloud APK build repos both work without exposing any token.
 */
export async function GET(request: Request, ctx: ProjectRouteContext) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const project = await getOwnedProject(user.id, (await ctx.params).id);
    const buildId = new URL(request.url).searchParams.get("buildId");
    const url = await downloadApkUrl(user, project, buildId);
    return NextResponse.redirect(url, { status: 302 });
  });
}
