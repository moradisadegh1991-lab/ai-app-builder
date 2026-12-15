import { NextResponse } from "next/server";
import { z } from "zod";
import { handleRoute, readJson } from "@/lib/http";
import { projectView, saveManualProjectFileEdit } from "@/lib/projects";
import { requireApiUser } from "@/lib/session";

const bodySchema = z.object({
  path: z.string().min(1).max(240),
  content: z.string().max(250_000),
});

export interface ProjectFilesContext {
  params: Promise<{ id: string }>;
}

/** Saves a manual in-browser file edit as a new versioned snapshot (zero AI token cost). */
export async function PATCH(request: Request, ctx: ProjectFilesContext) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const { path, content } = await readJson(request, (raw) => bodySchema.parse(raw));
    const updated = await saveManualProjectFileEdit(user.id, id, path, content);
    return NextResponse.json({ project: await projectView(updated) });
  });
}
