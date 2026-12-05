import { NextResponse } from "next/server";
import { z } from "zod";
import { handleRoute, readJson } from "@/lib/http";
import { ANALYTICS_EVENT_TYPES, ingestPublicAnalyticsEvent } from "@/lib/project-analytics";
import { clientKey, enforce } from "@/lib/rate-limit";

const eventSchema = z.object({
  subdomain: z.string().trim().max(60).optional(),
  projectId: z.string().trim().max(60).optional(),
  type: z.enum(ANALYTICS_EVENT_TYPES),
  path: z.string().trim().max(160).optional(),
  label: z.string().trim().max(160).optional(),
  amountToman: z.number().nonnegative().max(10_000_000_000).optional(),
});

/**
 * Public first-party analytics beacon receiver for live published sites (`*.idea2app.ir` & custom domains).
 * Tracks form submissions, orders/bookings, CTA clicks, and SPA pageviews without storing raw IPs or cookies.
 */
export async function POST(request: Request) {
  return handleRoute(async () => {
    await enforce("analytics", clientKey(request), 60, 60, "ثبت رویداد آمار");
    const payload = await readJson(request, (raw) => eventSchema.parse(raw));
    await ingestPublicAnalyticsEvent(payload, request);
    return NextResponse.json({ ok: true }, { status: 202 });
  });
}
