import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePricingAdmin } from "@/lib/ai/admin-pricing";
import { handleRoute, HttpError, readJson } from "@/lib/http";
import {
  getRuntimeAiGatewaySettings,
  getRuntimeMultiGatewaySettings,
  saveRuntimeAiGatewaySettings,
  saveRuntimeMultiGatewaySettings,
} from "@/lib/platform/settings-store";
import { requireApiUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const keysUpdateSchema = z.object({
  gateways: z
    .object({
      zibal: z.object({
        enabled: z.boolean(),
        sandbox: z.boolean(),
        merchantId: z.string().trim().max(160).optional(),
        clearMerchantId: z.boolean().optional(),
      }),
      zarinpal: z.object({
        enabled: z.boolean(),
        sandbox: z.boolean(),
        merchantId: z.string().trim().max(160).optional(),
        clearMerchantId: z.boolean().optional(),
      }),
      oxapay: z.object({
        enabled: z.boolean(),
        usdToToman: z.number().int().min(10_000).max(50_000_000),
        merchantApiKey: z.string().trim().max(240).optional(),
        clearMerchantApiKey: z.boolean().optional(),
      }),
    })
    .optional(),
  ai: z
    .object({
      gatewayKind: z.enum(["litellm", "arvan", "direct"]),
      gatewayBaseUrl: z.string().trim().max(300),
      gatewayApiKey: z.string().trim().max(300).optional(),
      clearGatewayApiKey: z.boolean().optional(),
      fastModel: z.string().trim().max(120),
      standardModel: z.string().trim().max(120),
      premiumModel: z.string().trim().max(120),
      avalaiApiKey: z.string().trim().max(300).optional(),
      clearAvalaiApiKey: z.boolean().optional(),
      openrouterApiKey: z.string().trim().max(300).optional(),
      clearOpenrouterApiKey: z.boolean().optional(),
      openaiApiKey: z.string().trim().max(300).optional(),
      clearOpenaiApiKey: z.boolean().optional(),
      anthropicApiKey: z.string().trim().max(300).optional(),
      clearAnthropicApiKey: z.boolean().optional(),
      geminiApiKey: z.string().trim().max(300).optional(),
      clearGeminiApiKey: z.boolean().optional(),
    })
    .optional(),
});

function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    throw new HttpError(403, "مبدأ درخواست مجاز نیست.");
  }
}

function serializeKeysPayload(
  gw: Awaited<ReturnType<typeof getRuntimeMultiGatewaySettings>>,
  ai: Awaited<ReturnType<typeof getRuntimeAiGatewaySettings>>,
) {
  return {
    gateways: {
      zibal: {
        enabled: gw.zibal.enabled,
        sandbox: gw.zibal.sandbox,
        hasMerchantId: gw.zibal.hasMerchantId,
        merchantIdMasked: gw.zibal.merchantIdMasked,
        source: gw.zibal.source,
      },
      zarinpal: {
        enabled: gw.zarinpal.enabled,
        sandbox: gw.zarinpal.sandbox,
        hasMerchantId: gw.zarinpal.hasMerchantId,
        merchantIdMasked: gw.zarinpal.merchantIdMasked,
        source: gw.zarinpal.source,
      },
      oxapay: {
        enabled: gw.oxapay.enabled,
        usdToToman: gw.oxapay.usdToToman,
        hasMerchantApiKey: gw.oxapay.hasMerchantApiKey,
        merchantApiKeyMasked: gw.oxapay.merchantApiKeyMasked,
        source: gw.oxapay.source,
      },
    },
    ai: {
      gatewayKind: ai.gatewayKind,
      gatewayBaseUrl: ai.gatewayBaseUrl,
      fastModel: ai.fastModel,
      standardModel: ai.standardModel,
      premiumModel: ai.premiumModel,
      hasGatewayApiKey: ai.hasGatewayApiKey,
      gatewayApiKeyMasked: ai.gatewayApiKeyMasked,
      hasAvalaiApiKey: ai.hasAvalaiApiKey,
      avalaiApiKeyMasked: ai.avalaiApiKeyMasked,
      hasOpenrouterApiKey: ai.hasOpenrouterApiKey,
      openrouterApiKeyMasked: ai.openrouterApiKeyMasked,
      hasOpenaiApiKey: ai.hasOpenaiApiKey,
      openaiApiKeyMasked: ai.openaiApiKeyMasked,
      hasAnthropicApiKey: ai.hasAnthropicApiKey,
      anthropicApiKeyMasked: ai.anthropicApiKeyMasked,
      hasGeminiApiKey: ai.hasGeminiApiKey,
      geminiApiKeyMasked: ai.geminiApiKeyMasked,
    },
  };
}

export async function GET() {
  return handleRoute(async () => {
    const user = await requireApiUser();
    requirePricingAdmin(user.id, user.email);
    const [gw, ai] = await Promise.all([
      getRuntimeMultiGatewaySettings(),
      getRuntimeAiGatewaySettings(),
    ]);
    return NextResponse.json(serializeKeysPayload(gw, ai), {
      headers: { "Cache-Control": "no-store" },
    });
  });
}

export async function PUT(request: Request) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const user = await requireApiUser();
    requirePricingAdmin(user.id, user.email);
    const body = await readJson(request, (raw) => keysUpdateSchema.parse(raw));

    if (body.ai?.gatewayBaseUrl) {
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(body.ai.gatewayBaseUrl);
      } catch {
        throw new HttpError(400, "نشانی درگاه هوش مصنوعی (Base URL) معتبر نیست.");
      }
      if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
        throw new HttpError(400, "نشانی درگاه هوش مصنوعی باید با http یا https شروع شود.");
      }
    }

    const [gw, ai] = await Promise.all([
      body.gateways
        ? saveRuntimeMultiGatewaySettings(user.id, body.gateways)
        : getRuntimeMultiGatewaySettings(),
      body.ai
        ? saveRuntimeAiGatewaySettings(user.id, body.ai)
        : getRuntimeAiGatewaySettings(),
    ]);

    return NextResponse.json({
      ok: true,
      ...serializeKeysPayload(gw, ai),
    });
  });
}
