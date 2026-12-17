import { NextResponse } from "next/server";
import { z } from "zod";
import {
  CRYPTO_NETWORKS,
  configuredCryptoNetworks,
  createCryptoOrder,
  resolvedRuntimeCryptoState,
  tokenPackPrice,
} from "@/lib/billing/crypto-payments";
import { validateWalletTopupAmount } from "@/lib/billing/wallet";
import { env } from "@/lib/env";
import { HttpError, handleRoute, readJson } from "@/lib/http";
import { getPlatformConfig, hasFeatureAccess } from "@/lib/platform/config";
import { requireApiUser } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Crypto payment (all regions): the user submits a TX hash; an administrator verifies it on-chain. */
const submitOrderSchema = z.object({
  kind: z.enum(["plan", "topup", "wallet"]),
  plan: z.enum(["plus", "pro", "max"]).optional(),
  tokens: z.number().int().optional(),
  amountToman: z.number().int().optional(),
  network: z.enum(CRYPTO_NETWORKS),
  txHash: z
    .string()
    .trim()
    .min(8, "شناسه تراکنش (TX Hash) معتبر وارد کنید.")
    .max(180)
    .regex(/^[A-Za-z0-9:_-]+$/, "شناسه تراکنش (TX Hash) معتبر وارد کنید."),
});

export async function POST(request: Request) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const body = await readJson(request, (v) => submitOrderSchema.parse(v));
    const cfg = getPlatformConfig();
    const runtime = await resolvedRuntimeCryptoState().catch(() => null);
    const activeNetworks = runtime ? runtime.networks : configuredCryptoNetworks(cfg);

    if (!activeNetworks.includes(body.network)) {
      throw new HttpError(400, `پرداخت با شبکه ${body.network} در حال حاضر فعال نیست.`);
    }
    if (body.kind === "topup" && !hasFeatureAccess(user.email, "extraTokenPurchase", user.id)) {
      throw new HttpError(403, "خرید بسته توکن اضافی برای سطح کاربری شما غیرفعال شده است.");
    }

    let amountUsdCents: number;
    let amountToman: number;
    if (body.kind === "plan") {
      if (!body.plan) throw new HttpError(400, "طرح موردنظر را انتخاب کنید.");
      const planCfg = cfg.plans[body.plan];
      amountUsdCents = Math.round(planCfg.priceUsd * 100);
      amountToman = planCfg.priceToman;
    } else if (body.kind === "wallet") {
      amountToman = validateWalletTopupAmount(body.amountToman ?? 0);
      const rate = runtime?.settings.crypto.usdToToman ?? (env.usdToToman() || 65_000);
      amountUsdCents = Math.max(100, Math.round((amountToman / rate) * 100));
    } else {
      const price = tokenPackPrice(cfg, body.tokens ?? 0);
      amountUsdCents = price.usdCents;
      amountToman = price.toman;
    }

    const id = await createCryptoOrder({
      userId: user.id,
      kind: body.kind,
      plan: body.plan,
      tokens: body.tokens,
      network: body.network,
      txHash: body.txHash,
      amountUsdCents,
      amountToman,
    });
    return NextResponse.json({ ok: true, order: { id, status: "pending" } }, { status: 201 });
  });
}
