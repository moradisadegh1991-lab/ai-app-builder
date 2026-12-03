import { NextResponse } from "next/server";
import { handleRoute } from "@/lib/http";
import { projectView, restoreProjectGeneration } from "@/lib/projects";
import { requireApiUser } from "@/lib/session";

export interface RestoreGenerationContext {
  params: Promise<{ id: string; generationId: string }>;
}

/** Atomically restores a previous succeeded code snapshot as the project's active version (zero AI cost). */
export async function POST(_request: Request, ctx: RestoreGenerationContext) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const { id, generationId } = await ctx.params;
    const restored = await restoreProjectGeneration(user.id, id, generationId);
    return NextResponse.json({ project: await projectView(restored) });
  });
}
