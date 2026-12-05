import { NextResponse } from "next/server";
import { z } from "zod";
import {
  addProjectCustomDomain,
  listProjectCustomDomains,
  serializeCustomDomain,
} from "@/lib/custom-domains";
import { handleRoute, readJson } from "@/lib/http";
import { getOwnedProject, projectManagedPublish, projectView } from "@/lib/projects";
import type { ProjectRouteContext } from "@/lib/route-helpers";
import { requireApiUser } from "@/lib/session";

const createDomainSchema = z.object({
  domain: z.string().trim().min(3).max(255),
});

/** Lists attached custom `.ir` / `.com` domains for an owned project. */
export async function GET(_request: Request, ctx: ProjectRouteContext) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const project = await getOwnedProject(user.id, id);
    const pub = await projectManagedPublish(project.id);
    const domains = await listProjectCustomDomains(project.id, pub?.subdomain);
    return NextResponse.json({ domains });
  });
}

/** Attaches a new custom `.ir` / `.com` domain to the project and returns its DNS verification records. */
export async function POST(request: Request, ctx: ProjectRouteContext) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const project = await getOwnedProject(user.id, id);
    const body = await readJson(request, (raw) => createDomainSchema.parse(raw));
    const record = await addProjectCustomDomain(project, body.domain);
    const fresh = await getOwnedProject(user.id, id);
    const view = await projectView(fresh);
    return NextResponse.json(
      {
        domain: serializeCustomDomain(record, view.managedPublish?.subdomain),
        project: view,
      },
      { status: 201 },
    );
  });
}
