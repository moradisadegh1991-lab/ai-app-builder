import { NextResponse } from "next/server";
import { serializeCustomDomain, verifyProjectCustomDomain } from "@/lib/custom-domains";
import { handleRoute } from "@/lib/http";
import { getOwnedProject, projectView } from "@/lib/projects";
import { requireApiUser } from "@/lib/session";

/** Checks live DNS TXT + CNAME/A records to verify ownership and activate a custom `.ir` / `.com` domain. */
export async function POST(
  _request: Request,
  ctx: { params: Promise<{ id: string; domainId: string }> },
) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const { id, domainId } = await ctx.params;
    const project = await getOwnedProject(user.id, id);
    const result = await verifyProjectCustomDomain(project, domainId);
    const fresh = await getOwnedProject(user.id, id);
    const view = await projectView(fresh);
    return NextResponse.json({
      verification: {
        status: result.domain.status,
        txtMatched: result.txtMatched,
        routingMatched: result.routingMatched,
        message: result.message,
      },
      domain: serializeCustomDomain(result.domain, view.managedPublish?.subdomain),
      project: view,
    });
  });
}
