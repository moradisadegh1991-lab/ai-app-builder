import { NextResponse } from "next/server";
import { loadDeveloperOverview } from "@/lib/developer/dashboard";
import { handleRoute } from "@/lib/http";
import { requireApiUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const overview = await loadDeveloperOverview(user.id);
    return NextResponse.json({ overview }, { headers: { "Cache-Control": "no-store" } });
  });
}
