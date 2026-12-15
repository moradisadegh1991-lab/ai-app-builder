import { NextResponse } from "next/server";
import { z } from "zod";
import { startCheckout } from "@/lib/billing/payments";
import { BILLING_REGION_COOKIE, resolveBillingRegion } from "@/lib/billing/region";
import { HttpError, handleRoute, readJson } from "@/lib/http";
import { normalizeLang, LANG_COOKIE_NAME } from "@/lib/i18n";
import { requireApiUser } from "@/lib/session";

// Bank-gateway checkout is offered to users in Iran; users abroad pay with crypto (/api/billing/topup).
const bodySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("plan"), plan: z.enum(["plus", "pro", "max"]), gateway: z.literal("zarinpal") }),
  z.object({ kind: z.literal("topup"), tokens: z.number().int(), gateway: z.literal("zarinpal") }),
  z.object({ kind: z.literal("wallet"), amountToman: z.number().int(), gateway: z.literal("zarinpal") }),
]);

function cookieValue(request: Request, name: string) {
  const match = request.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return match ? decodeURIComponent(match[1]!) : null;
}

export async function POST(request: Request) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const raw = await readJson(request, (v) => v as Record<string, unknown>);
    // Older clients sent only { plan, gateway }.
    const body = bodySchema.parse(raw && typeof raw === "object" && !("kind" in raw) ? { kind: "plan", ...raw } : raw);
    const region = resolveBillingRegion(
      cookieValue(request, BILLING_REGION_COOKIE),
      normalizeLang(cookieValue(request, LANG_COOKIE_NAME) ?? undefined),
    );
    if (region !== "IR") {
      throw new HttpError(400, "پرداخت با درگاه بانکی فقط برای کاربران داخل ایران است؛ لطفاً با رمزارز پرداخت کنید.");
    }
    const redirectUrl = await startCheckout(
      user,
      body.kind === "plan"
        ? { kind: "plan", plan: body.plan }
        : body.kind === "wallet"
          ? { kind: "wallet", amountToman: body.amountToman }
          : { kind: "topup", tokens: body.tokens },
      body.gateway,
    );
    return NextResponse.json({ redirectUrl });
  });
}
