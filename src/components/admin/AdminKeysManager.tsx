"use client";

import { useState } from "react";

export interface AdminKeysPayload {
  gateways: {
    zibal: {
      enabled: boolean;
      sandbox: boolean;
      hasMerchantId: boolean;
      merchantIdMasked: string;
      source: "db" | "env" | "none";
    };
    zarinpal: {
      enabled: boolean;
      sandbox: boolean;
      hasMerchantId: boolean;
      merchantIdMasked: string;
      source: "db" | "env" | "none";
    };
    oxapay: {
      enabled: boolean;
      usdToToman: number;
      hasMerchantApiKey: boolean;
      merchantApiKeyMasked: string;
      source: "db" | "env" | "none";
    };
  };
  ai: {
    gatewayKind: "litellm" | "arvan" | "direct";
    gatewayBaseUrl: string;
    fastModel: string;
    standardModel: string;
    premiumModel: string;
    hasGatewayApiKey: boolean;
    gatewayApiKeyMasked: string;
    hasAvalaiApiKey: boolean;
    avalaiApiKeyMasked: string;
    hasOpenrouterApiKey: boolean;
    openrouterApiKeyMasked: string;
    hasOpenaiApiKey: boolean;
    openaiApiKeyMasked: string;
    hasAnthropicApiKey: boolean;
    anthropicApiKeyMasked: string;
    hasGeminiApiKey: boolean;
    geminiApiKeyMasked: string;
  };
  storage: {
    s3Endpoint: string;
    s3Region: string;
    s3Bucket: string;
    s3PublicBaseUrl: string;
    hasS3AccessKeyId: boolean;
    s3AccessKeyIdMasked: string;
    hasS3SecretAccessKey: boolean;
    s3SecretAccessKeyMasked: string;
    s3Source: "db" | "env" | "none";
    sandpackBundlerUrl: string;
  };
}

function sourceBadge(source: "db" | "env" | "none") {
  if (source === "db") return "ذخیره‌شده در پنل (رمزنگاری‌شده)";
  if (source === "env") return "خوانده‌شده از فایل env سرور";
  return "تنظیم‌نشده";
}

export function AdminKeysManager({ initial }: { initial: AdminKeysPayload }) {
  const [data, setData] = useState<AdminKeysPayload>(initial);
  const [saving, setSaving] = useState<"gateways" | "ai" | "storage" | "test-s3" | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Payment gateway form inputs
  const [zibalEnabled, setZibalEnabled] = useState(initial.gateways.zibal.enabled);
  const [zibalSandbox, setZibalSandbox] = useState(initial.gateways.zibal.sandbox);
  const [zibalMerchantId, setZibalMerchantId] = useState("");

  const [zarinpalEnabled, setZarinpalEnabled] = useState(initial.gateways.zarinpal.enabled);
  const [zarinpalSandbox, setZarinpalSandbox] = useState(initial.gateways.zarinpal.sandbox);
  const [zarinpalMerchantId, setZarinpalMerchantId] = useState("");

  const [oxapayEnabled, setOxapayEnabled] = useState(initial.gateways.oxapay.enabled);
  const [oxapayUsdToToman, setOxapayUsdToToman] = useState(initial.gateways.oxapay.usdToToman);
  const [oxapayKey, setOxapayKey] = useState("");

  // AI provider & model keys
  const [gatewayKind, setGatewayKind] = useState<"litellm" | "arvan" | "direct">(initial.ai.gatewayKind);
  const [gatewayBaseUrl, setGatewayBaseUrl] = useState(initial.ai.gatewayBaseUrl);
  const [gatewayApiKey, setGatewayApiKey] = useState("");
  const [fastModel, setFastModel] = useState(initial.ai.fastModel);
  const [standardModel, setStandardModel] = useState(initial.ai.standardModel);
  const [premiumModel, setPremiumModel] = useState(initial.ai.premiumModel);
  const [avalaiApiKey, setAvalaiApiKey] = useState("");
  const [openrouterApiKey, setOpenrouterApiKey] = useState("");
  const [openaiApiKey, setOpenaiApiKey] = useState("");
  const [anthropicApiKey, setAnthropicApiKey] = useState("");
  const [geminiApiKey, setGeminiApiKey] = useState("");

  // S3 object storage & live preview bundler settings
  const [s3Endpoint, setS3Endpoint] = useState(initial.storage.s3Endpoint);
  const [s3Region, setS3Region] = useState(initial.storage.s3Region);
  const [s3Bucket, setS3Bucket] = useState(initial.storage.s3Bucket);
  const [s3PublicBaseUrl, setS3PublicBaseUrl] = useState(initial.storage.s3PublicBaseUrl);
  const [s3AccessKeyId, setS3AccessKeyId] = useState("");
  const [s3SecretAccessKey, setS3SecretAccessKey] = useState("");
  const [sandpackBundlerUrl, setSandpackBundlerUrl] = useState(initial.storage.sandpackBundlerUrl);

  async function saveStorageSettings(extra?: { clearAccess?: boolean; clearSecret?: boolean }) {
    setSaving("storage");
    setNotice(null);
    try {
      const res = await fetch("/api/admin/keys", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          storage: {
            s3Endpoint: s3Endpoint.trim(),
            s3Region: s3Region.trim() || "ir-thr-at1",
            s3Bucket: s3Bucket.trim(),
            s3PublicBaseUrl: s3PublicBaseUrl.trim(),
            s3AccessKeyId: s3AccessKeyId.trim() || undefined,
            clearS3AccessKeyId: extra?.clearAccess,
            s3SecretAccessKey: s3SecretAccessKey.trim() || undefined,
            clearS3SecretAccessKey: extra?.clearSecret,
            sandpackBundlerUrl: sandpackBundlerUrl.trim(),
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "ذخیره تنظیمات S3 ناموفق بود.");
      setData(json);
      setS3AccessKeyId("");
      setS3SecretAccessKey("");
      setNotice({ ok: true, text: "تنظیمات فضای ذخیره‌سازی S3 و سرور پیش‌نمایش زنده با رمزنگاری ذخیره شد." });
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : "خطا در ذخیره تنظیمات S3" });
    } finally {
      setSaving(null);
    }
  }

  async function testS3Connection() {
    setSaving("test-s3");
    setNotice(null);
    try {
      const res = await fetch("/api/admin/keys", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "test-s3" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "تست اتصال S3 ناموفق بود.");
      setNotice({ ok: true, text: json.message || "اتصال به فضای ذخیره‌سازی S3 با موفقیت تأیید شد." });
    } catch (err) {
      setNotice({ ok: false, text: err instanceof Error ? err.message : "خطا در تست اتصال S3" });
    } finally {
      setSaving(null);
    }
  }

  async function saveGateways(extra?: {
    clearZibal?: boolean;
    clearZarinpal?: boolean;
    clearOxapay?: boolean;
  }) {
    setSaving("gateways");
    setNotice(null);
    try {
      const res = await fetch("/api/admin/keys", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          gateways: {
            zibal: {
              enabled: zibalEnabled,
              sandbox: zibalSandbox,
              merchantId: zibalMerchantId.trim() || undefined,
              clearMerchantId: extra?.clearZibal,
            },
            zarinpal: {
              enabled: zarinpalEnabled,
              sandbox: zarinpalSandbox,
              merchantId: zarinpalMerchantId.trim() || undefined,
              clearMerchantId: extra?.clearZarinpal,
            },
            oxapay: {
              enabled: oxapayEnabled,
              usdToToman: Number(oxapayUsdToToman) || 85_000,
              merchantApiKey: oxapayKey.trim() || undefined,
              clearMerchantApiKey: extra?.clearOxapay,
            },
          },
        }),
      });
      const json = (await res.json()) as AdminKeysPayload & { error?: string };
      if (!res.ok) throw new Error(json.error ?? "ذخیره تنظیمات درگاه‌ها ناموفق بود.");
      setData({ gateways: json.gateways, ai: json.ai, storage: json.storage });
      setZibalMerchantId("");
      setZarinpalMerchantId("");
      setOxapayKey("");
      setNotice({ ok: true, text: "کلیدها و تنظیمات درگاه‌های پرداخت با رمزنگاری AES-256-GCM ذخیره و بلافاصله فعال شدند." });
    } catch (err) {
      setNotice({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(null);
    }
  }

  async function saveAiKeys(clearField?: string) {
    setSaving("ai");
    setNotice(null);
    try {
      const res = await fetch("/api/admin/keys", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ai: {
            gatewayKind,
            gatewayBaseUrl: gatewayBaseUrl.trim(),
            gatewayApiKey: gatewayApiKey.trim() || undefined,
            clearGatewayApiKey: clearField === "gatewayApiKey",
            fastModel: fastModel.trim() || "tier-fast",
            standardModel: standardModel.trim() || "tier-standard",
            premiumModel: premiumModel.trim() || "tier-premium",
            avalaiApiKey: avalaiApiKey.trim() || undefined,
            clearAvalaiApiKey: clearField === "avalaiApiKey",
            openrouterApiKey: openrouterApiKey.trim() || undefined,
            clearOpenrouterApiKey: clearField === "openrouterApiKey",
            openaiApiKey: openaiApiKey.trim() || undefined,
            clearOpenaiApiKey: clearField === "openaiApiKey",
            anthropicApiKey: anthropicApiKey.trim() || undefined,
            clearAnthropicApiKey: clearField === "anthropicApiKey",
            geminiApiKey: geminiApiKey.trim() || undefined,
            clearGeminiApiKey: clearField === "geminiApiKey",
          },
        }),
      });
      const json = (await res.json()) as AdminKeysPayload & { error?: string };
      if (!res.ok) throw new Error(json.error ?? "ذخیره کلیدهای هوش مصنوعی ناموفق بود.");
      setData({ gateways: json.gateways, ai: json.ai, storage: json.storage });
      setGatewayApiKey("");
      setAvalaiApiKey("");
      setOpenrouterApiKey("");
      setOpenaiApiKey("");
      setAnthropicApiKey("");
      setGeminiApiKey("");
      setNotice({ ok: true, text: "کلیدهای API و اسلاگ مدل‌های هوش مصنوعی با موفقیت ذخیره و فعال شدند." });
    } catch (err) {
      setNotice({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(null);
    }
  }

  return (
    <div dir="rtl" className="space-y-6 text-start">
      {notice ? (
        <div
          className={`rounded-2xl border px-4 py-3 text-xs font-semibold ${
            notice.ok
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/30 bg-rose-500/10 text-rose-300"
          }`}
        >
          {notice.text}
        </div>
      ) : null}

      {/* SECTION 1: Payment Gateways */}
      <section className="rounded-3xl border border-line bg-surface p-6 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="eyebrow">مدیریت درگاه‌های پرداخت</span>
            <h2 className="mt-1 text-lg font-black text-fg">کلیدهای درگاه زیبال، زرین‌پال و OxaPay</h2>
            <p className="mt-1 text-xs text-muted">
              تمامی کلیدها با الگوریتم AES-256-GCM در پایگاه‌داده رمزنگاری می‌شوند و بلافاصله بدون نیاز به ری‌استارت سرور در صفحه شارژ فعال می‌گردند.
            </p>
          </div>
          <button
            type="button"
            disabled={saving !== null}
            onClick={() => saveGateways()}
            className="btn-primary btn-sm"
          >
            {saving === "gateways" ? "در حال ذخیره..." : "ذخیره تنظیمات درگاه‌ها"}
          </button>
        </div>

        <div className="mt-5 grid gap-4 lg:grid-cols-3">
          {/* Zibal */}
          <div className="space-y-3 rounded-2xl border border-line bg-surface-2 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-fg">درگاه زیبال (شاپرک)</h3>
              <span className="text-[10px] text-muted">{sourceBadge(data.gateways.zibal.source)}</span>
            </div>
            <label className="flex items-center gap-2 text-xs text-fg-2">
              <input type="checkbox" checked={zibalEnabled} onChange={(e) => setZibalEnabled(e.target.checked)} />
              فعال بودن درگاه زیبال
            </label>
            <label className="flex items-center gap-2 text-xs text-fg-2">
              <input type="checkbox" checked={zibalSandbox} onChange={(e) => setZibalSandbox(e.target.checked)} />
              حالت آزمایشی (سندباکس — merchant: zibal)
            </label>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">شناسه پذیرنده (ZIBAL_MERCHANT_ID)</label>
              <input
                type="password"
                dir="ltr"
                value={zibalMerchantId}
                onChange={(e) => setZibalMerchantId(e.target.value)}
                placeholder={data.gateways.zibal.hasMerchantId ? `تنظیم‌شده (${data.gateways.zibal.merchantIdMasked})` : "کلید پذیرنده زیبال را وارد کنید"}
                className="input w-full text-xs"
              />
            </div>
            {data.gateways.zibal.source === "db" ? (
              <button
                type="button"
                onClick={() => saveGateways({ clearZibal: true })}
                className="text-[11px] font-semibold text-rose-400 hover:underline"
              >
                حذف کلید ذخیره‌شده
              </button>
            ) : null}
          </div>

          {/* Zarinpal */}
          <div className="space-y-3 rounded-2xl border border-line bg-surface-2 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-fg">درگاه زرین‌پال (شاپرک)</h3>
              <span className="text-[10px] text-muted">{sourceBadge(data.gateways.zarinpal.source)}</span>
            </div>
            <label className="flex items-center gap-2 text-xs text-fg-2">
              <input type="checkbox" checked={zarinpalEnabled} onChange={(e) => setZarinpalEnabled(e.target.checked)} />
              فعال بودن درگاه زرین‌پال
            </label>
            <label className="flex items-center gap-2 text-xs text-fg-2">
              <input type="checkbox" checked={zarinpalSandbox} onChange={(e) => setZarinpalSandbox(e.target.checked)} />
              حالت آزمایشی (Sandbox)
            </label>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">شناسه پذیرنده (ZARINPAL_MERCHANT_ID)</label>
              <input
                type="password"
                dir="ltr"
                value={zarinpalMerchantId}
                onChange={(e) => setZarinpalMerchantId(e.target.value)}
                placeholder={data.gateways.zarinpal.hasMerchantId ? `تنظیم‌شده (${data.gateways.zarinpal.merchantIdMasked})` : "UUID پذیرنده زرین‌پال"}
                className="input w-full text-xs"
              />
            </div>
            {data.gateways.zarinpal.source === "db" ? (
              <button
                type="button"
                onClick={() => saveGateways({ clearZarinpal: true })}
                className="text-[11px] font-semibold text-rose-400 hover:underline"
              >
                حذف کلید ذخیره‌شده
              </button>
            ) : null}
          </div>

          {/* OxaPay */}
          <div className="space-y-3 rounded-2xl border border-line bg-surface-2 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-fg">OxaPay (تتر USDT)</h3>
              <span className="text-[10px] text-muted">{sourceBadge(data.gateways.oxapay.source)}</span>
            </div>
            <label className="flex items-center gap-2 text-xs text-fg-2">
              <input type="checkbox" checked={oxapayEnabled} onChange={(e) => setOxapayEnabled(e.target.checked)} />
              فعال بودن درگاه بین‌المللی OxaPay
            </label>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">نرخ تبدیل تتر (تومان به ازای ۱ USDT)</label>
              <input
                type="number"
                dir="ltr"
                min={10000}
                step={1000}
                value={oxapayUsdToToman}
                onChange={(e) => setOxapayUsdToToman(Number(e.target.value))}
                className="input w-full text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-muted">کلید API پذیرنده (OXAPAY_MERCHANT_API_KEY)</label>
              <input
                type="password"
                dir="ltr"
                value={oxapayKey}
                onChange={(e) => setOxapayKey(e.target.value)}
                placeholder={data.gateways.oxapay.hasMerchantApiKey ? `تنظیم‌شده (${data.gateways.oxapay.merchantApiKeyMasked})` : "Merchant API Key"}
                className="input w-full text-xs"
              />
            </div>
            {data.gateways.oxapay.source === "db" ? (
              <button
                type="button"
                onClick={() => saveGateways({ clearOxapay: true })}
                className="text-[11px] font-semibold text-rose-400 hover:underline"
              >
                حذف کلید ذخیره‌شده
              </button>
            ) : null}
          </div>
        </div>
      </section>

      {/* SECTION 2: AI Gateway & Model API Keys */}
      <section className="rounded-3xl border border-line bg-surface p-6 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="eyebrow">مدیریت درگاه و کلیدهای مدل‌های هوش مصنوعی</span>
            <h2 className="mt-1 text-lg font-black text-fg">تنظیمات درگاه AI، اسلاگ مدل‌ها و کلیدهای API</h2>
            <p className="mt-1 text-xs text-muted">
              هر زمان بخواهید درگاه جدیدی متصل کنید یا اسلاگ مدل‌های سریع/استاندارد/پرمیوم یا کلید API ارائه‌دهندگان را تغییر دهید، از این بخش اقدام کنید.
            </p>
          </div>
          <button
            type="button"
            disabled={saving !== null}
            onClick={() => saveAiKeys()}
            className="btn-primary btn-sm"
          >
            {saving === "ai" ? "در حال ذخیره..." : "ذخیره کلیدهای هوش مصنوعی"}
          </button>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-fg">نوع درگاه هوش مصنوعی</label>
            <select
              value={gatewayKind}
              onChange={(e) => setGatewayKind(e.target.value as "litellm" | "arvan" | "direct")}
              className="input w-full text-xs"
            >
              <option value="litellm">LiteLLM Proxy (پیشنهادی)</option>
              <option value="arvan">درگاه مدیریت‌شده (OpenAI-Compatible)</option>
              <option value="direct">اتصال مستقیم به ارائه‌دهنده (Direct API)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-fg">نشانی پایه درگاه (Base URL)</label>
            <input
              type="url"
              dir="ltr"
              value={gatewayBaseUrl}
              onChange={(e) => setGatewayBaseUrl(e.target.value)}
              placeholder="http://127.0.0.1:4000/v1"
              className="input w-full text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-fg">کلید API درگاه اصلی</label>
            <input
              type="password"
              dir="ltr"
              value={gatewayApiKey}
              onChange={(e) => setGatewayApiKey(e.target.value)}
              placeholder={data.ai.hasGatewayApiKey ? `تنظیم‌شده (${data.ai.gatewayApiKeyMasked})` : "LITELLM_API_KEY / AI_GATEWAY_API_KEY"}
              className="input w-full text-xs"
            />
          </div>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-fg">اسلاگ مدل سریع (Fast Tier)</label>
            <input
              type="text"
              dir="ltr"
              value={fastModel}
              onChange={(e) => setFastModel(e.target.value)}
              className="input w-full text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-fg">اسلاگ مدل استاندارد (Standard Tier)</label>
            <input
              type="text"
              dir="ltr"
              value={standardModel}
              onChange={(e) => setStandardModel(e.target.value)}
              className="input w-full text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-fg">اسلاگ مدل پیشرفته (Premium Tier)</label>
            <input
              type="text"
              dir="ltr"
              value={premiumModel}
              onChange={(e) => setPremiumModel(e.target.value)}
              className="input w-full text-xs"
            />
          </div>
        </div>

        <div className="mt-5 grid gap-4 border-t border-line pt-5 md:grid-cols-2 lg:grid-cols-3">
          {[
            { label: "کلید AvalAI", value: avalaiApiKey, set: setAvalaiApiKey, has: data.ai.hasAvalaiApiKey, masked: data.ai.avalaiApiKeyMasked, clear: "avalaiApiKey" },
            { label: "کلید OpenRouter", value: openrouterApiKey, set: setOpenrouterApiKey, has: data.ai.hasOpenrouterApiKey, masked: data.ai.openrouterApiKeyMasked, clear: "openrouterApiKey" },
            { label: "کلید OpenAI", value: openaiApiKey, set: setOpenaiApiKey, has: data.ai.hasOpenaiApiKey, masked: data.ai.openaiApiKeyMasked, clear: "openaiApiKey" },
            { label: "کلید Anthropic", value: anthropicApiKey, set: setAnthropicApiKey, has: data.ai.hasAnthropicApiKey, masked: data.ai.anthropicApiKeyMasked, clear: "anthropicApiKey" },
            { label: "کلید Gemini", value: geminiApiKey, set: setGeminiApiKey, has: data.ai.hasGeminiApiKey, masked: data.ai.geminiApiKeyMasked, clear: "geminiApiKey" },
          ].map((item) => (
            <div key={item.clear} className="space-y-1.5 rounded-2xl border border-line bg-surface-2 p-3.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-fg">{item.label}</label>
                {item.has ? (
                  <button
                    type="button"
                    onClick={() => saveAiKeys(item.clear)}
                    className="text-[10px] font-semibold text-rose-400 hover:underline"
                  >
                    حذف
                  </button>
                ) : null}
              </div>
              <input
                type="password"
                dir="ltr"
                value={item.value}
                onChange={(e) => item.set(e.target.value)}
                placeholder={item.has ? `تنظیم‌شده (${item.masked})` : "کلید جدید را وارد کنید"}
                className="input w-full text-xs"
              />
            </div>
          ))}
        </div>
      </section>

      {/* SECTION 3: S3 Static Hosting & Live Preview Bundler */}
      <section className="rounded-3xl border border-line bg-surface p-6 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="eyebrow">انتشار استاتیک پروژه‌ها (S3 / CDN) و پیش‌نمایش زنده</span>
            <h2 className="mt-1 text-lg font-black text-fg">فضای ذخیره‌سازی S3 و ساب‌دامین پیش‌نمایش</h2>
            <p className="mt-1 text-xs text-muted">
              خروجی استاتیک پروژه‌ها (dist/) بدون مصرف پهنای باند سرور اصلی روی باکت S3 بارگذاری می‌شود. وضعیت فعلی کلیدها:{" "}
              <span className="font-semibold text-fg">{sourceBadge(data.storage.s3Source)}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving !== null}
              onClick={() => testS3Connection()}
              className="btn-secondary btn-sm"
            >
              {saving === "test-s3" ? "در حال تست اتصال..." : "تست اتصال زنده S3"}
            </button>
            <button
              type="button"
              disabled={saving !== null}
              onClick={() => saveStorageSettings()}
              className="btn-primary btn-sm"
            >
              {saving === "storage" ? "در حال ذخیره..." : "ذخیره تنظیمات S3 و پیش‌نمایش"}
            </button>
          </div>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-bold text-fg">نشانی S3 Endpoint</label>
            <input
              type="url"
              dir="ltr"
              value={s3Endpoint}
              onChange={(e) => setS3Endpoint(e.target.value)}
              placeholder="https://<account>.r2.cloudflarestorage.com"
              className="input w-full text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-fg">ناحیه (Region)</label>
            <input
              type="text"
              dir="ltr"
              value={s3Region}
              onChange={(e) => setS3Region(e.target.value)}
              placeholder="auto یا ir-thr-at1"
              className="input w-full text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-fg">نام باکت (Bucket)</label>
            <input
              type="text"
              dir="ltr"
              value={s3Bucket}
              onChange={(e) => setS3Bucket(e.target.value)}
              placeholder="ideaapp-sites"
              className="input w-full text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-fg">نشانی عمومی CDN / باکت</label>
            <input
              type="url"
              dir="ltr"
              value={s3PublicBaseUrl}
              onChange={(e) => setS3PublicBaseUrl(e.target.value)}
              placeholder="https://sites.anzanagenticai.ir"
              className="input w-full text-xs"
            />
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-bold text-fg">S3 Access Key ID</label>
              {data.storage.hasS3AccessKeyId ? (
                <button
                  type="button"
                  onClick={() => saveStorageSettings({ clearAccess: true })}
                  className="text-[10px] font-semibold text-rose-400 hover:underline"
                >
                  حذف
                </button>
              ) : null}
            </div>
            <input
              type="password"
              dir="ltr"
              value={s3AccessKeyId}
              onChange={(e) => setS3AccessKeyId(e.target.value)}
              placeholder={data.storage.hasS3AccessKeyId ? `تنظیم‌شده (${data.storage.s3AccessKeyIdMasked})` : "Access Key ID"}
              className="input w-full text-xs"
            />
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-bold text-fg">S3 Secret Access Key</label>
              {data.storage.hasS3SecretAccessKey ? (
                <button
                  type="button"
                  onClick={() => saveStorageSettings({ clearSecret: true })}
                  className="text-[10px] font-semibold text-rose-400 hover:underline"
                >
                  حذف
                </button>
              ) : null}
            </div>
            <input
              type="password"
              dir="ltr"
              value={s3SecretAccessKey}
              onChange={(e) => setS3SecretAccessKey(e.target.value)}
              placeholder={data.storage.hasS3SecretAccessKey ? `تنظیم‌شده (${data.storage.s3SecretAccessKeyMasked})` : "Secret Access Key"}
              className="input w-full text-xs"
            />
          </div>
        </div>

        <div className="mt-4 border-t border-line pt-4">
          <label className="mb-1 block text-xs font-bold text-fg">
            نشانی سرور پیش‌نمایش زنده (Self-Hosted Sandpack Bundler)
          </label>
          <input
            type="url"
            dir="ltr"
            value={sandpackBundlerUrl}
            onChange={(e) => setSandpackBundlerUrl(e.target.value)}
            placeholder="https://bundler.anzanagenticai.ir"
            className="input w-full max-w-xl text-xs"
          />
          <p className="mt-1.5 text-[11px] text-muted">
            مسیریابی Caddy روی سرور برای <span dir="ltr" className="font-mono">bundler.anzanagenticai.ir</span> آماده است؛ پس از ثبت رکورد DNS نوع A به آی‌پی سرور، گواهی HTTPS به‌صورت خودکار صادر می‌شود.
          </p>
        </div>
      </section>
    </div>
  );
}
