import { NextResponse, type NextRequest } from "next/server";
import { verifyZibalPayment } from "@/billing/zibal";
import { env } from "@/lib/env";

export async function GET(request: NextRequest) {
  const trackId = request.nextUrl.searchParams.get("trackId") ?? "";
  const success = request.nextUrl.searchParams.get("success") ?? "0";
  const result = trackId
    ? await verifyZibalPayment({ trackId, success }).catch(() => ({
        ok: false,
        status: "failed" as const,
      }))
    : { ok: false, status: "failed" as const };
  return NextResponse.redirect(`${env.appUrl()}/pricing?payment=${result.status}&gateway=zibal`);
}
