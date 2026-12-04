import { NextResponse } from "next/server";
import { HttpError, handleRoute } from "@/lib/http";
import { requireApiUser } from "@/lib/session";
import { buildStarterKitPreview, getStarterKit, isStarterKitId } from "@/lib/starter-kits";

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    await requireApiUser();
    const { id } = await ctx.params;
    if (!isStarterKitId(id)) {
      throw new HttpError(404, "تمپلیت موردنظر پیدا نشد.");
    }
    const kit = getStarterKit(id)!;
    const preview = await buildStarterKitPreview(id);
    return NextResponse.json(
      {
        ok: preview.ok,
        id: kit.id,
        title: kit.title,
        kind: kit.kind,
        html: preview.html,
        warnings: preview.warnings,
        reason: preview.reason,
        error: preview.error,
      },
      { headers: { "cache-control": "private, max-age=300" } },
    );
  });
}
