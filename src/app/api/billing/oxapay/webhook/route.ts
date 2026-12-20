import { NextResponse } from "next/server";
import { handleOxaPayWebhook } from "@/billing/oxapay";
import { handleRoute } from "@/lib/http";

export async function POST(request: Request) {
  return handleRoute(async () => {
    const rawBody = await request.text();
    const hmacHeader = request.headers.get("hmac");
    const result = await handleOxaPayWebhook({
      rawBody,
      hmacHeader,
    });
    return NextResponse.json({
      ok: result.ok,
      status: result.status,
      alreadyProcessed: result.alreadyProcessed,
    });
  });
}
