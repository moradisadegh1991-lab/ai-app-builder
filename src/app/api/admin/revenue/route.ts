import { NextResponse } from "next/server";
import { requirePricingAdmin } from "@/lib/ai/admin-pricing";
import { loadRevenueDashboard } from "@/lib/billing/revenue-analytics";
import { handleRoute } from "@/lib/http";
import { requireApiUser } from "@/lib/session";

export async function GET(request: Request) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    requirePricingAdmin(user.id);
    const url = new URL(request.url);
    const daysParam = Number(url.searchParams.get("days") ?? "30");
    const windowDays = Number.isFinite(daysParam) ? Math.min(365, Math.max(7, Math.trunc(daysParam))) : 30;
    const metrics = await loadRevenueDashboard(windowDays);
    return NextResponse.json({ metrics }, { headers: { "Cache-Control": "no-store" } });
  });
}
