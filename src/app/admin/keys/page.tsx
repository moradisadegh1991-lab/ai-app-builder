import { redirect } from "next/navigation";
import { Header } from "@/components/Header";
import { AdminKeysManager } from "@/components/admin/AdminKeysManager";
import { AdminNav } from "@/components/admin/AdminNav";
import { isPricingAdmin } from "@/lib/ai/admin-pricing";
import {
  getRuntimeAiGatewaySettings,
  getRuntimeMultiGatewaySettings,
  getRuntimeStoragePreviewSettings,
} from "@/lib/platform/settings-store";
import { requirePageUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AdminKeysPage() {
  const user = await requirePageUser();
  if (!isPricingAdmin(user.id, user.email)) {
    redirect("/dashboard");
  }

  const [gw, ai, storage] = await Promise.all([
    getRuntimeMultiGatewaySettings(true),
    getRuntimeAiGatewaySettings(true),
    getRuntimeStoragePreviewSettings(true),
  ]);

  return (
    <div className="min-h-dvh">
      <Header user={user} />
      <main id="main-content" className="page-container space-y-6 py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-black text-fg">کلیدهای درگاه پرداخت و مدل‌های هوش مصنوعی</h1>
            <p className="mt-1 text-xs text-muted">
              تغییر لحظه‌ای کلیدهای زیبال، زرین‌پال، OxaPay، LiteLLM و ارائه‌دهندگان هوش مصنوعی با ذخیره‌سازی رمزنگاری‌شده.
            </p>
          </div>
          <AdminNav />
        </div>

        <AdminKeysManager
          initial={{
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
          }}
        />
      </main>
    </div>
  );
}
