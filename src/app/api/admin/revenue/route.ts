import { NextResponse } from "next/server";
import { requirePricingAdmin } from "@/lib/ai/admin-pricing";
import { formatRevenueCsv, loadRevenueDashboard } from "@/lib/billing/revenue-analytics";
import { handleRoute } from "@/lib/http";
import { requireApiUser } from "@/lib/session";

export async function GET(request: Request) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    requirePricingAdmin(user.id, user.email);
    const url = new URL(request.url);
    const daysParam = Number(url.searchParams.get("days") ?? "30");
    const windowDays = Number.isFinite(daysParam) ? Math.min(365, Math.max(7, Math.trunc(daysParam))) : 30;
    const metrics = await loadRevenueDashboard(windowDays);

    if (url.searchParams.get("format") === "csv") {
      const csv = formatRevenueCsv(metrics);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="idea2app-ledger-${windowDays}d.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }

    return NextResponse.json({ metrics }, { headers: { "Cache-Control": "no-store" } });
  });
}
