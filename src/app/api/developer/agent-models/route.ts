import { NextResponse } from "next/server";
import { isPricingAdmin, requirePricingAdmin } from "@/lib/ai/admin-pricing";
import { agentModelOverridesSchema, listAgentModelConfigs, saveAgentModelOverrides } from "@/lib/ai/agent-models";
import { handleRoute, readJson } from "@/lib/http";
import { requireApiUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const config = listAgentModelConfigs();
    return NextResponse.json(
      { config, canEdit: isPricingAdmin(user.id) },
      { headers: { "Cache-Control": "no-store" } },
    );
  });
}

export async function PUT(request: Request) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    requirePricingAdmin(user.id);
    const body = await readJson(request, (v) => agentModelOverridesSchema.parse(v));
    saveAgentModelOverrides(body.overrides);
    const config = listAgentModelConfigs();
    return NextResponse.json({ ok: true, config });
  });
}
