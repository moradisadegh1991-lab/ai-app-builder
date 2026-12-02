import { NextResponse } from "next/server";
import { cancelAdminWorkflow, loadAdminWorkflows } from "@/lib/admin/platform";
import { requirePricingAdmin } from "@/lib/ai/admin-pricing";
import { HttpError, handleRoute } from "@/lib/http";
import { requireApiUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  return handleRoute(async () => {
    const user = await requireApiUser();
    requirePricingAdmin(user.id, user.email);
    const summary = await loadAdminWorkflows();
    return NextResponse.json({ summary }, { headers: { "Cache-Control": "no-store" } });
  });
}

export async function DELETE(request: Request) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    requirePricingAdmin(user.id, user.email);
    const url = new URL(request.url);
    const runId = url.searchParams.get("runId");
    if (!runId) throw new HttpError(400, "شناسه runId الزامی است.");
    const result = await cancelAdminWorkflow(runId);
    return NextResponse.json(result);
  });
}
