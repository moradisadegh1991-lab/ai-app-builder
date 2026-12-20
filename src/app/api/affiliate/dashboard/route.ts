import { NextResponse } from "next/server";
import { getAffiliateDashboardSummary } from "@/growth/affiliate";
import { handleRoute } from "@/lib/http";
import { requireApiUser } from "@/lib/session";

/**
 * GET /api/affiliate/dashboard
 * Returns the authenticated user's referral link, total signups, and pending/paid commissions.
 */
export async function GET() {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const summary = await getAffiliateDashboardSummary(user.id);
    return NextResponse.json(summary);
  });
}
