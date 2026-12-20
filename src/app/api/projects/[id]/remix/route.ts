import { NextResponse } from "next/server";
import { z } from "zod";
import { cloneProjectForRemix } from "@/growth/remix";
import { handleRoute } from "@/lib/http";
import { requireApiUser } from "@/lib/session";

const bodySchema = z.object({
  customName: z.string().trim().max(60).optional(),
});

/**
 * POST /api/projects/[slug]/remix
 * Routed under `[id]` to match sibling `/api/projects/[id]/*` dynamic segments in Next.js.
 * Clones a public project or Persian starter template's `files_json` into the
 * authenticated user's workspace and records `remixed_from_id`.
 */
export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const { id: slug } = await ctx.params;

    let customName: string | undefined;
    const rawText = await request.text().catch(() => "");
    if (rawText.trim()) {
      const parsed = bodySchema.parse(JSON.parse(rawText));
      customName = parsed.customName;
    }

    const result = await cloneProjectForRemix({
      user,
      slug,
      customName,
    });

    return NextResponse.json(result, { status: 201 });
  });
}
