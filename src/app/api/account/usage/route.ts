import { NextResponse, type NextRequest } from "next/server";
import {
  formatUserUsageCsv,
  loadUserUsageDashboard,
  normalizeUsageDays,
} from "@/lib/billing/usage-dashboard";
import { env } from "@/lib/env";
import { handleRoute } from "@/lib/http";
import { requireApiUser } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Returns the authenticated user's usage & cost dashboard as JSON or downloadable CSV. */
export async function GET(request: NextRequest) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const days = normalizeUsageDays(request.nextUrl.searchParams.get("days"));
    const format = request.nextUrl.searchParams.get("format");
    const data = await loadUserUsageDashboard(user.id, days);

    if (format === "csv") {
      const csv = formatUserUsageCsv(data.recentCalls, env.usdToToman());
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="idea2app-usage-${days}d.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }

    return NextResponse.json({ usage: data }, { headers: { "Cache-Control": "no-store" } });
  });
}
