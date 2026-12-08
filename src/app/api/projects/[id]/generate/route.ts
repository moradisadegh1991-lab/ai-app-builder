import { z } from "zod";
import { AI_PROVIDERS } from "@/lib/ai";
import { buildQualityProfileSchema, runOverridesSchema } from "@/lib/agents/contracts";
import { readJson } from "@/lib/http";
import { enqueueFreshCodeRun } from "@/lib/workflows/queue";
import { projectRoute, type ProjectRouteContext } from "@/lib/route-helpers";

export const maxDuration = 300;

const bodySchema = z.object({
  provider: z.enum(AI_PROVIDERS).optional(),
  qualityProfile: buildQualityProfileSchema.optional(),
  runOverrides: runOverridesSchema.optional(),
});

export async function POST(request: Request, ctx: ProjectRouteContext) {
  return projectRoute(
    ctx,
    async (user, project) => {
      const body = await readJson(request, (v) => bodySchema.parse(v));
      return enqueueFreshCodeRun(user, project, {
        provider: body.provider,
        qualityProfile: body.qualityProfile,
        runOverrides: body.runOverrides,
      });
    },
    { status: 202 },
  );
}
