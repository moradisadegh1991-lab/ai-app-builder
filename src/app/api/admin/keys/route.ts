import { HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePricingAdmin } from "@/lib/ai/admin-pricing";
import { handleRoute, HttpError, readJson } from "@/lib/http";
import {
  getRuntimeAiGatewaySettings,
  getRuntimeMultiGatewaySettings,
  getRuntimeStoragePreviewSettings,
  saveRuntimeAiGatewaySettings,
  saveRuntimeMultiGatewaySettings,
  saveRuntimeStoragePreviewSettings,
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
  storage: z
    .object({
      s3Endpoint: z.string().trim().max(300),
      s3Region: z.string().trim().max(80),
      s3Bucket: z.string().trim().max(160),
      s3PublicBaseUrl: z.string().trim().max(300),
      s3AccessKeyId: z.string().trim().max(240).optional(),
      clearS3AccessKeyId: z.boolean().optional(),
      s3SecretAccessKey: z.string().trim().max(240).optional(),
      clearS3SecretAccessKey: z.boolean().optional(),
      sandpackBundlerUrl: z.string().trim().max(300),
    })
    .optional(),
});

const keysActionSchema = z.object({
  action: z.enum(["test-s3"]),
});

function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    throw new HttpError(403, "مبدأ درخواست مجاز نیست.");
  }
}

function assertHttpUrl(value: string, label: string) {
  if (!value) return;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new HttpError(400, `${label} معتبر نیست.`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new HttpError(400, `${label} باید با http یا https شروع شود.`);
  }
}

function serializeKeysPayload(
  gw: Awaited<ReturnType<typeof getRuntimeMultiGatewaySettings>>,
  ai: Awaited<ReturnType<typeof getRuntimeAiGatewaySettings>>,
  storage: Awaited<ReturnType<typeof getRuntimeStoragePreviewSettings>>,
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
    storage: {
      s3Endpoint: storage.s3Endpoint,
      s3Region: storage.s3Region,
      s3Bucket: storage.s3Bucket,
      s3PublicBaseUrl: storage.s3PublicBaseUrl,
      hasS3AccessKeyId: storage.hasS3AccessKeyId,
      s3AccessKeyIdMasked: storage.s3AccessKeyIdMasked,
      hasS3SecretAccessKey: storage.hasS3SecretAccessKey,
      s3SecretAccessKeyMasked: storage.s3SecretAccessKeyMasked,
      s3Source: storage.s3Source,
      sandpackBundlerUrl: storage.sandpackBundlerUrl,
    },
  };
}

export async function GET() {
  return handleRoute(async () => {
    const user = await requireApiUser();
    requirePricingAdmin(user.id, user.email);
    const [gw, ai, storage] = await Promise.all([
      getRuntimeMultiGatewaySettings(),
      getRuntimeAiGatewaySettings(),
      getRuntimeStoragePreviewSettings(),
    ]);
    return NextResponse.json(serializeKeysPayload(gw, ai, storage), {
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
      assertHttpUrl(body.ai.gatewayBaseUrl, "نشانی درگاه هوش مصنوعی (Base URL)");
    }
    if (body.storage) {
      assertHttpUrl(body.storage.s3Endpoint, "نشانی S3 Endpoint");
      assertHttpUrl(body.storage.s3PublicBaseUrl, "نشانی عمومی CDN / باکت S3");
      assertHttpUrl(body.storage.sandpackBundlerUrl, "نشانی سرور پیش‌نمایش زنده (Bundler URL)");
    }

    const [gw, ai, storage] = await Promise.all([
      body.gateways
        ? saveRuntimeMultiGatewaySettings(user.id, body.gateways)
        : getRuntimeMultiGatewaySettings(),
      body.ai
        ? saveRuntimeAiGatewaySettings(user.id, body.ai)
        : getRuntimeAiGatewaySettings(),
      body.storage
        ? saveRuntimeStoragePreviewSettings(user.id, body.storage)
        : getRuntimeStoragePreviewSettings(),
    ]);

    return NextResponse.json({
      ok: true,
      ...serializeKeysPayload(gw, ai, storage),
    });
  });
}

export async function POST(request: Request) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const user = await requireApiUser();
    requirePricingAdmin(user.id, user.email);
    const body = await readJson(request, (raw) => keysActionSchema.parse(raw));

    if (body.action === "test-s3") {
      const storage = await getRuntimeStoragePreviewSettings(true);
      if (!storage.s3Bucket || !storage.s3AccessKeyId || !storage.s3SecretAccessKey) {
        throw new HttpError(
          400,
          "تنظیمات S3 کامل نیست. لطفاً نام باکت، Access Key و Secret Key را ذخیره کرده و سپس تست اتصال را اجرا کنید.",
        );
      }

      const client = new S3Client({
        region: storage.s3Region || "ir-thr-at1",
        ...(storage.s3Endpoint ? { endpoint: storage.s3Endpoint, forcePathStyle: true } : {}),
        credentials: {
          accessKeyId: storage.s3AccessKeyId,
          secretAccessKey: storage.s3SecretAccessKey,
        },
      });

      const startedAt = Date.now();
      try {
        await client.send(new HeadBucketCommand({ Bucket: storage.s3Bucket }));
        const latencyMs = Date.now() - startedAt;
        return NextResponse.json({
          ok: true,
          bucket: storage.s3Bucket,
          endpoint: storage.s3Endpoint || "AWS S3 Default",
          latencyMs,
          message: `اتصال به باکت «${storage.s3Bucket}» با موفقیت برقرار شد (${latencyMs} میلی‌ثانیه).`,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "خطای نامشخص در اتصال به S3";
        throw new HttpError(502, `اتصال به فضای ذخیره‌سازی S3 ناموفق بود: ${msg}`);
      }
    }

    throw new HttpError(400, "عملیات درخواستی معتبر نیست.");
  });
}
