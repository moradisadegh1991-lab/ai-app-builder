import { NextResponse, type NextRequest } from "next/server";
import { verifyZarinpalCallback } from "@/billing/zarinpal";
import { env } from "@/lib/env";

export async function GET(request: NextRequest) {
  const authority = request.nextUrl.searchParams.get("Authority") ?? "";
  const status = request.nextUrl.searchParams.get("Status") ?? "";
  const result = authority
    ? await verifyZarinpalCallback({ authority, status }).catch(() => ({
        ok: false,
        status: "failed" as const,
      }))
    : { ok: false, status: "failed" as const };
  return NextResponse.redirect(`${env.appUrl()}/pricing?payment=${result.status}`);
}
