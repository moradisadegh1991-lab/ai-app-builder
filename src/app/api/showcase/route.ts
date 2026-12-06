import { NextResponse } from "next/server";
import { handleRoute } from "@/lib/http";
import { listPublicShowcaseItems } from "@/lib/showcase";

export const dynamic = "force-dynamic";

/** Public zero-auth JSON catalog of community & official Idea2App AI showcases. */
export async function GET(request: Request) {
  return handleRoute(async () => {
    const url = new URL(request.url);
    const category = url.searchParams.get("category");
    const kindParam = url.searchParams.get("kind");
    const kind = kindParam === "app" || kindParam === "website" ? kindParam : null;
    const query = url.searchParams.get("q");
    const limitParam = Number(url.searchParams.get("limit") ?? "36");
    const data = await listPublicShowcaseItems({
      category,
      kind,
      query,
      limit: Number.isFinite(limitParam) ? limitParam : 36,
    });
    return NextResponse.json(data, {
      headers: { "cache-control": "public, max-age=30, stale-while-revalidate=60" },
    });
  });
}
