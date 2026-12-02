import { NextResponse } from "next/server";
import { adminPlanUpdateSchema, loadAdminUsers, setUserSubscriptionPlan } from "@/lib/admin/platform";
import { requirePricingAdmin } from "@/lib/ai/admin-pricing";
import { handleRoute, readJson } from "@/lib/http";
import { requireApiUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    requirePricingAdmin(user.id, user.email);
    const url = new URL(request.url);
    const q = url.searchParams.get("q") ?? "";
    const users = await loadAdminUsers(q);
    return NextResponse.json({ users }, { headers: { "Cache-Control": "no-store" } });
  });
}

export async function PATCH(request: Request) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    requirePricingAdmin(user.id, user.email);
    const body = await readJson(request, (v) => adminPlanUpdateSchema.parse(v));
    const result = await setUserSubscriptionPlan(body);
    return NextResponse.json({ ok: true, subscription: result });
  });
}
