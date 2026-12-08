import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { HttpError, handleRoute, readJson } from "@/lib/http";
import { getPlatformConfig, hasFeatureAccess, savePlatformConfig } from "@/lib/platform/config";
import { requireApiUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const submitOrderSchema = z.object({
  kind: z.enum(["plan", "topup"]),
  plan: z.enum(["plus", "pro", "max"]).optional(),
  tokens: z.number().int().min(100_000).max(10_000_000).optional(),
  network: z.enum(["USDT-TRC20", "TON", "BTC"]),
  txHash: z.string().trim().min(8, "شناسه تراکنش (TX Hash) معتبر وارد کنید.").max(180),
});

export async function POST(request: Request) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const body = await readJson(request, (v) => submitOrderSchema.parse(v));
    const cfg = structuredClone(getPlatformConfig());

    if (!cfg.payments.crypto.enabled) {
      throw new HttpError(400, "پرداخت با ارز دیجیتال در حال حاضر غیرفعال است.");
    }

    if (body.kind === "topup" && !hasFeatureAccess(user.email, "extraTokenPurchase", user.id)) {
      throw new HttpError(403, "خرید بسته توکن اضافی برای سطح کاربری شما غیرفعال شده است.");
    }

    const walletAddress =
      body.network === "USDT-TRC20"
        ? cfg.payments.crypto.usdtTrc20Address
        : body.network === "TON"
          ? cfg.payments.crypto.tonAddress
          : cfg.payments.crypto.btcAddress;
    if (!walletAddress.trim()) {
      throw new HttpError(400, `آدرس کیف‌پول شبکه ${body.network} هنوز توسط مدیر سیستم تنظیم نشده است.`);
    }

    const normalizedHash = body.txHash.trim().toLowerCase();
    const duplicate = cfg.cryptoOrders.find(
      (o) => o.status !== "rejected" && o.txHash.trim().toLowerCase() === normalizedHash,
    );
    if (duplicate) {
      throw new HttpError(409, "این شناسه تراکنش (TX Hash) قبلاً ثبت شده است و امکان ثبت مجدد آن وجود ندارد.");
    }

    let amountToman = 0;
    let amountUsd = 0;

    if (body.kind === "plan") {
      if (!body.plan) throw new HttpError(400, "طرح موردنظر را انتخاب کنید.");
      const planCfg = cfg.plans[body.plan];
      amountToman = planCfg.priceToman;
      amountUsd = planCfg.priceUsd;
    } else {
      const tokens = body.tokens ?? 100_000;
      const units = tokens / 100_000;
      amountToman = Math.round(units * cfg.extraTokenPricing.tomanPer100k);
      amountUsd = Number((units * cfg.extraTokenPricing.usdPer100k).toFixed(2));
    }

    const order = {
      id: randomUUID(),
      userId: user.id,
      userEmail: user.email,
      kind: body.kind,
      plan: body.plan,
      tokens: body.kind === "topup" ? (body.tokens ?? 100_000) : undefined,
      amountUsd,
      amountToman,
      network: body.network,
      txHash: body.txHash.trim(),
      status: "pending" as const,
      createdAt: new Date().toISOString(),
    };

    cfg.cryptoOrders = [order, ...cfg.cryptoOrders].slice(0, 200);
    savePlatformConfig(cfg);

    return NextResponse.json({ ok: true, order }, { status: 201 });
  });
}
