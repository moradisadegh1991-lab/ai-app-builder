import { NextResponse } from "next/server";
import { z } from "zod";
import { handleRoute, readJson } from "@/lib/http";
import { requireApiUser } from "@/lib/session";
import { remixShowcaseIntoProject } from "@/lib/showcase";

const remixBodySchema = z.object({
  sourceType: z.enum(["community", "starter-kit"]),
  sourceId: z.string().trim().min(2).max(60),
  customName: z.string().trim().max(60).optional(),
  customIdea: z.string().trim().max(5000).optional(),
});

/**
 * 1-Click Social Remix ("شبیه این بساز"): clones a public community showcase or official Starter Kit
 * directly into the authenticated user's workspace in ~1 second (0 AI tokens).
 */
export async function POST(request: Request) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const body = await readJson(request, (raw) => remixBodySchema.parse(raw));
    const result = await remixShowcaseIntoProject(user, body);
    return NextResponse.json(
      {
        id: result.id,
        remixed: result.remixed,
        redirectUrl: `/projects/${result.id}`,
      },
      { status: 201 },
    );
  });
}
