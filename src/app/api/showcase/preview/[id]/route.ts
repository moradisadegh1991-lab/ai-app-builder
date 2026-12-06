import { MANAGED_SITE_SECURITY_HEADERS } from "@/lib/managed-hosting";
import { buildStarterKitPreview, isStarterKitId } from "@/lib/starter-kits";

/**
 * Public zero-auth interactive sandboxed preview for official curated Starter Kit showcases
 * embedded on `/showcase`. Served with strict CSP (`default-src 'none'`, no external scripts).
 */
export async function GET(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  if (!isStarterKitId(id)) {
    return new Response("Not found", { status: 404 });
  }

  const preview = await buildStarterKitPreview(id);
  if (!preview.ok || !preview.html) {
    return new Response("Preview unavailable", { status: 503 });
  }

  return new Response(preview.html, {
    status: 200,
    headers: {
      ...MANAGED_SITE_SECURITY_HEADERS,
      "cache-control": "public, max-age=300, stale-while-revalidate=600",
    },
  });
}
