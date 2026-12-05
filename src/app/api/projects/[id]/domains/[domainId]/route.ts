import { NextResponse } from "next/server";
import { removeProjectCustomDomain } from "@/lib/custom-domains";
import { HttpError, handleRoute } from "@/lib/http";
import { getOwnedProject, projectView } from "@/lib/projects";
import { requireApiUser } from "@/lib/session";

/** Removes an attached custom domain from the project. */
export async function DELETE(
  _request: Request,
  ctx: { params: Promise<{ id: string; domainId: string }> },
) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const { id, domainId } = await ctx.params;
    const project = await getOwnedProject(user.id, id);
    const removed = await removeProjectCustomDomain(project.id, domainId);
    if (!removed) throw new HttpError(404, "دامنهٔ مورد نظر پیدا نشد.");
    const fresh = await getOwnedProject(user.id, id);
    return NextResponse.json({ project: await projectView(fresh) });
  });
}
