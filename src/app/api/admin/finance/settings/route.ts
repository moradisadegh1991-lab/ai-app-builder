import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePricingAdmin } from "@/lib/ai/admin-pricing";
import { isPlausibleWalletAddress, listCryptoOrders } from "@/lib/billing/crypto-payments";
import { handleRoute, HttpError, readJson } from "@/lib/http";
import {
  getRuntimeHostingPrices,
  getRuntimePaymentSettings,
  saveRuntimeHostingPrices,
  saveRuntimePaymentSettings,
} from "@/lib/platform/settings-store";
import { requireApiUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const settingsUpdateSchema = z.object({
  bankGateway: z.object({
    enabled: z.boolean(),
    name: z.string().trim().min(2).max(120),
    provider: z.enum(["zarinpal", "custom"]),
    sandbox: z.boolean(),
    merchantHint: z.string().trim().max(200).optional().default(""),
  }),
  zarinpalMerchantId: z.string().trim().max(120).optional(),
  clearZarinpalMerchantId: z.boolean().optional(),
  crypto: z.object({
    enabled: z.boolean(),
    usdtTrc20Address: z.string().trim().max(160),
    tonAddress: z.string().trim().max(160),
    btcAddress: z.string().trim().max(160),
    usdToToman: z.number().int().min(1_000).max(50_000_000),
    noteFa: z.string().trim().max(400),
    noteAr: z.string().trim().max(400),
    noteEn: z.string().trim().max(400),
  }),
  hostingPrices: z.object({
    monthlyToman: z.number().int().min(10_000).max(500_000_000),
    quarterlyToman: z.number().int().min(10_000).max(500_000_000),
    semiannualToman: z.number().int().min(10_000).max(1_000_000_000),
    annualToman: z.number().int().min(10_000).max(2_000_000_000),
  }),
});

function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    throw new HttpError(403, "مبدأ درخواست مجاز نیست.");
  }
}

function serializeSettings(
  payment: Awaited<ReturnType<typeof getRuntimePaymentSettings>>,
  hostingPrices: Awaited<ReturnType<typeof getRuntimeHostingPrices>>,
) {
  return {
    bankGateway: payment.bankGateway,
    hasZarinpalMerchantId: payment.hasZarinpalMerchantId,
    zarinpalMerchantIdMasked: payment.zarinpalMerchantHint,
    crypto: payment.crypto,
    hostingPrices,
  };
}

export async function GET() {
  return handleRoute(async () => {
    const user = await requireApiUser();
    requirePricingAdmin(user.id, user.email);
    const [payment, hostingPrices, cryptoOrders] = await Promise.all([
      getRuntimePaymentSettings(),
      getRuntimeHostingPrices(),
      listCryptoOrders({ limit: 80 }).catch(() => []),
    ]);
    return NextResponse.json(
      {
        settings: serializeSettings(payment, hostingPrices),
        cryptoOrders,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  });
}

export async function PUT(request: Request) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const user = await requireApiUser();
    requirePricingAdmin(user.id, user.email);
    const input = await readJson(request, (value) => settingsUpdateSchema.parse(value));

    if (input.crypto.usdtTrc20Address && !isPlausibleWalletAddress("USDT-TRC20", input.crypto.usdtTrc20Address)) {
      throw new HttpError(400, "آدرس کیف پول USDT-TRC20 معتبر نیست (باید با T شروع شده و ۳۴ کاراکتر باشد).");
    }
    if (input.crypto.tonAddress && !isPlausibleWalletAddress("TON", input.crypto.tonAddress)) {
      throw new HttpError(400, "آدرس کیف پول TON معتبر نیست.");
    }
    if (input.crypto.btcAddress && !isPlausibleWalletAddress("BTC", input.crypto.btcAddress)) {
      throw new HttpError(400, "آدرس کیف پول BTC معتبر نیست.");
    }

    const [payment, hostingPrices] = await Promise.all([
      saveRuntimePaymentSettings(user.id, {
        bankGateway: {
          enabled: input.bankGateway.enabled,
          name: input.bankGateway.name,
          provider: input.bankGateway.provider,
          sandbox: input.bankGateway.sandbox,
          merchantHint: input.bankGateway.merchantHint,
        },
        crypto: input.crypto,
        zarinpalMerchantId: input.zarinpalMerchantId,
        clearZarinpalMerchantId: input.clearZarinpalMerchantId,
      }),
      saveRuntimeHostingPrices(user.id, input.hostingPrices),
    ]);

    return NextResponse.json({
      ok: true,
      settings: serializeSettings(payment, hostingPrices),
    });
  });
}
