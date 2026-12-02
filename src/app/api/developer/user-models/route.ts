import { NextResponse } from "next/server";
import { z } from "zod";
import { AGENT_ROLES, type AgentRole } from "@/lib/agents/contracts";
import { activePlan } from "@/lib/billing/subscription";
import { HttpError, handleRoute, readJson } from "@/lib/http";
import {
  estimateStageAndProject,
  getEffectiveUserAgentPairs,
  getPlatformConfig,
  isAdminOrDeveloper,
  savePlatformConfig,
} from "@/lib/platform/config";
import { requireApiUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const prefsSchema = z.object({
  pairs: z.partialRecord(
    z.enum(AGENT_ROLES),
    z.object({
      primary: z.string().trim().min(1).max(120),
      fallback: z.string().trim().min(1).max(120),
    }),
  ),
});

export async function GET() {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const { plan } = await activePlan(user.id);
    const cfg = getPlatformConfig();
    const privileged = isAdminOrDeveloper(user.email, user.id);
    const tier: "free" | "plus" | "pro" =
      privileged || plan.id === "pro" || plan.id === "max"
        ? "pro"
        : plan.id === "plus"
          ? "plus"
          : "free";

    const allowedModels = cfg.plans[tier === "pro" ? "pro" : tier].allowedModels;
    const pairs = getEffectiveUserAgentPairs(user.id, tier);
    const estimate = estimateStageAndProject(pairs, true);

    return NextResponse.json(
      {
        tier,
        canCustomize: tier !== "free",
        allowedModels,
        pairs,
        estimate,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  });
}

export async function PUT(request: Request) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const { plan } = await activePlan(user.id);
    const privileged = isAdminOrDeveloper(user.email, user.id);
    const tier: "free" | "plus" | "pro" =
      privileged || plan.id === "pro" || plan.id === "max"
        ? "pro"
        : plan.id === "plus"
          ? "plus"
          : "free";

    if (tier === "free") {
      throw new HttpError(403, "انتخاب مدل اصلی و پشتیبان برای هر ایجنت ویژه کاربران پلاس و حرفه‌ای است.");
    }

    const body = await readJson(request, (v) => prefsSchema.parse(v));
    const cfg = structuredClone(getPlatformConfig());
    const allowed = new Set(cfg.plans[tier === "pro" ? "pro" : tier].allowedModels);

    const existing = cfg.userAgentPrefs[user.id] ?? {};
    for (const role of AGENT_ROLES) {
      const pair = body.pairs[role as AgentRole];
      if (!pair) continue;
      if (!privileged && (!allowed.has(pair.primary) || !allowed.has(pair.fallback))) {
        throw new HttpError(403, `مدل انتخاب‌شده در سطح اشتراک «${plan.name}» مجاز نیست.`);
      }
      existing[role] = pair;
    }

    cfg.userAgentPrefs[user.id] = existing;
    savePlatformConfig(cfg);

    const effective = getEffectiveUserAgentPairs(user.id, tier);
    const estimate = estimateStageAndProject(effective, true);
    return NextResponse.json({ ok: true, pairs: effective, estimate });
  });
}
