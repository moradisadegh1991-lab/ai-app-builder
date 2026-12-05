import { startManagedApkBuild } from "@/lib/managed-apk";
import { projectRoute, type ProjectRouteContext } from "@/lib/route-helpers";

export const maxDuration = 60;

/**
 * Starts a Managed Cloud APK Build on Idea2App's platform infrastructure without
 * requiring the user to connect a personal GitHub account. Subject to plan quotas.
 */
export async function POST(_request: Request, ctx: ProjectRouteContext) {
  return projectRoute(ctx, (user, project) => startManagedApkBuild(user, project), {
    mutation: true,
    status: 202,
  });
}
