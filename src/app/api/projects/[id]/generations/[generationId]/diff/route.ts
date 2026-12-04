import { NextResponse } from "next/server";
import { handleRoute } from "@/lib/http";
import { projectGenerationDiff } from "@/lib/projects";
import { requireApiUser } from "@/lib/session";

export async function GET(
  request: Request,
  ctx: { params: Promise<{ id: string; generationId: string }> },
) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const { id, generationId } = await ctx.params;
    const url = new URL(request.url);
    const baseId = url.searchParams.get("baseId");
    const result = await projectGenerationDiff(user.id, id, generationId, baseId);
    return NextResponse.json(result, {
      headers: { "cache-control": "no-store" },
    });
  });
}
