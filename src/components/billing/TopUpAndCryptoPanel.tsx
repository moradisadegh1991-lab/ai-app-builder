"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { PlanId } from "@/lib/db/schema";
import {
  formatLocalizedToman,
  formatLocalizedUsd,
  localizedPlanMeta,
} from "@/lib/i18n";
import {
  DEFAULT_DYNAMIC_PLANS,
  type DynamicPlanConfig,
  type PaymentGatewayConfig,
} from "@/lib/platform/shared";
import { useLanguage } from "@/components/LanguageProvider";
import { Icon } from "@/components/ui/Icon";
import { BILLING_REGION_COOKIE, type BillingRegion, type CryptoNetwork } from "@/lib/billing/region";
import { formatLocalizedUsdt, type DisplayCurrency } from "@/lib/billing/currency";

const TOKEN_PACKS = [
  { tokens: 100_000, labelFa: "۱۰۰ هزار توکن", labelAr: "١٠٠ ألف توكن", labelEn: "100K Tokens" },
  { tokens: 500_000, labelFa: "۵۰۰ هزار توکن", labelAr: "٥٠٠ ألف توكن", labelEn: "500K Tokens" },
  { tokens: 1_000_000, labelFa: "۱ میلیون توکن", labelAr: "١ مليون توكن", labelEn: "1M Tokens" },
];

const WALLET_PRESETS_TOMAN = [100_000, 300_000, 1_000_000, 3_000_000] as const;

const PAID_PLAN_IDS = ["plus", "pro", "max"] as const;

/**
 * Token packs and crypto checkout. Users in Iran can pay through the bank gateway
 * (Zarinpal) or crypto; users outside Iran pay with crypto only.
 */
export function TopUpAndCryptoPanel({
  payments,
  extraTokenPricing,
  signedIn,
  plans = DEFAULT_DYNAMIC_PLANS,
  region = "IR",
  currency,
  zarinpalAvailable = false,
  zibalAvailable = false,
  oxapayAvailable = false,
  cryptoNetworks = [],
  usdToTomanRate,
}: {
  payments: PaymentGatewayConfig;
  extraTokenPricing: { tomanPer100k: number; usdPer100k: number };
  signedIn: boolean;
  plans?: Record<PlanId, DynamicPlanConfig>;
  region?: BillingRegion;
  currency?: DisplayCurrency;
  zarinpalAvailable?: boolean;
  zibalAvailable?: boolean;
  oxapayAvailable?: boolean;
  cryptoNetworks?: CryptoNetwork[];
  usdToTomanRate?: number;
}) {
  const { lang } = useLanguage();
  const router = useRouter();
  const inIran = region === "IR";
  const showUsdtPrimary = currency ? currency === "USDT" : !inIran;
  const bankEnabled = inIran && zarinpalAvailable;
  const [bankBusy, setBankBusy] = useState<"zarinpal" | "zibal" | "oxapay" | null>(null);
  const [kind, setKind] = useState<"wallet" | "topup" | "plan">("wallet");
  const [walletToman, setWalletToman] = useState(300_000);
  const [tokens, setTokens] = useState(500_000);
  const [plan, setPlan] = useState<"plus" | "pro" | "max">("plus");
  const [network, setNetwork] = useState<CryptoNetwork>(cryptoNetworks[0] ?? "USDT-TRC20");
  const [txHash, setTxHash] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const units = tokens / 100_000;
  const topupToman = Math.round(units * extraTokenPricing.tomanPer100k);
  const topupUsd = Number((units * extraTokenPricing.usdPer100k).toFixed(2));
  const usdRateApprox =
    usdToTomanRate && usdToTomanRate >= 1_000
      ? usdToTomanRate
      : extraTokenPricing.usdPer100k > 0
        ? Math.max(10_000, Math.round(extraTokenPricing.tomanPer100k / extraTokenPricing.usdPer100k))
        : 65_000;
  const walletUsd = Number(Math.max(1, walletToman / usdRateApprox).toFixed(2));
  const selectedPlanCfg = plans[plan] ?? DEFAULT_DYNAMIC_PLANS[plan];

  const walletAddress = (
    network === "USDT-TRC20"
      ? payments.crypto.usdtTrc20Address
      : network === "TON"
        ? payments.crypto.tonAddress
        : payments.crypto.btcAddress
  ).trim();
  const walletConfigured = cryptoNetworks.includes(network) && Boolean(walletAddress);

  function chooseRegion(next: BillingRegion) {
    document.cookie = `${BILLING_REGION_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  }

  async function payWithBank() {
    setBankBusy("zarinpal");
    setResult(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          kind === "wallet"
            ? { kind: "wallet", amountToman: walletToman, gateway: "zarinpal" }
            : { kind: "topup", tokens, gateway: "zarinpal" },
        ),
      });
      const json = (await res.json()) as { redirectUrl?: string; error?: string };
      if (!res.ok || !json.redirectUrl) throw new Error(json.error ?? "اتصال به درگاه پرداخت ناموفق بود.");
      window.location.href = json.redirectUrl;
    } catch (err) {
      setResult({ ok: false, text: (err as Error).message });
      setBankBusy(null);
    }
  }

  function resolveWorkspacePackCode(): "starter" | "pro" | "agency" | "topup_100" {
    if (kind === "plan") {
      if (plan === "max") return "agency";
      if (plan === "pro") return "pro";
      return "starter";
    }
    return "topup_100";
  }

  async function payWithMultiGateway(gateway: "zibal" | "oxapay") {
    setBankBusy(gateway);
    setResult(null);
    try {
      const endpoint = gateway === "zibal" ? "/api/billing/zibal/request" : "/api/billing/oxapay/request";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ planOrPackCode: resolveWorkspacePackCode() }),
      });
      const json = (await res.json()) as { redirectUrl?: string; error?: string };
      if (!res.ok || !json.redirectUrl) {
        throw new Error(json.error ?? "اتصال به درگاه پرداخت ناموفق بود.");
      }
      window.location.href = json.redirectUrl;
    } catch (err) {
      setResult({ ok: false, text: (err as Error).message });
      setBankBusy(null);
    }
  }

  async function submitCrypto(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setResult(null);
    try {
      const res = await fetch("/api/billing/topup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind,
          tokens: kind === "topup" ? tokens : undefined,
          plan: kind === "plan" ? plan : undefined,
          amountToman: kind === "wallet" ? walletToman : undefined,
          network,
          txHash,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "ثبت تراکنش ناموفق بود.");
      setTxHash("");
      setResult({
        ok: true,
        text:
          lang === "en"
            ? "Transaction submitted! Your tokens or plan will activate immediately after verification."
            : lang === "ar"
              ? "تم إرسال المعاملة بنجاح! سيتم تفعيل رصيدك فور التحقق."
              : "تراکنش با موفقیت ثبت شد! پس از تأیید مدیر سیستم، سهمیه یا طرح شما بلافاصله فعال می‌شود.",
      });
    } catch (err) {
      setResult({ ok: false, text: (err as Error).message });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section id="topup" className="rounded-3xl border border-primary-line bg-surface p-6 shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="eyebrow">
            {lang === "en" ? "EXTRA TOKENS & CRYPTO CHECKOUT" : lang === "ar" ? "شراء توكن إضافي والدفع بالعملات الرقمية" : "خرید توکن اضافی و پرداخت ارز دیجیتال"}
          </span>
          <h2 className="mt-1 text-xl font-black text-fg">
            {lang === "en"
              ? "Need More Tokens? Top Up Instantly or Pay with Crypto"
              : lang === "ar"
                ? "هل نفد رصيدك؟ اشترِ توكن إضافي أو ادفع بالعملات الرقمية"
                : "سهمیه ساعتی یا هفتگی تمام شد؟ بسته توکن اضافی بخرید"}
          </h2>
          <p className="mt-1 text-xs leading-6 text-muted">
            {inIran
              ? lang === "en"
                ? "In Iran: pay with an Iranian bank card (Shetab) or crypto."
                : lang === "ar"
                  ? "داخل إيران: الدفع بالبطاقة المصرفية الإيرانية (شتاب) أو بالعملات الرقمية."
                  : "کاربران داخل ایران: پرداخت با کارت بانکی (شتاب) یا ارز دیجیتال."
              : lang === "en"
                ? "Outside Iran: pay with crypto (USDT TRC20 / TON / BTC)."
                : lang === "ar"
                  ? "خارج إيران: الدفع بالعملات الرقمية (USDT TRC20 / TON / BTC)."
                  : "کاربران خارج از ایران: فعلاً فقط پرداخت با ارز دیجیتال."}
          </p>
          <div className="segmented mt-2" role="group" aria-label="Billing region">
            <button type="button" aria-pressed={inIran} onClick={() => chooseRegion("IR")}>
              {lang === "en" ? "In Iran" : lang === "ar" ? "داخل إيران" : "داخل ایران"}
            </button>
            <button type="button" aria-pressed={!inIran} onClick={() => chooseRegion("INTL")}>
              {lang === "en" ? "Outside Iran" : lang === "ar" ? "خارج إيران" : "خارج از ایران"}
            </button>
          </div>
        </div>

        <div className="segmented" role="group">
          <button type="button" aria-pressed={kind === "wallet"} onClick={() => setKind("wallet")}>
            {lang === "en" ? "Charge Wallet" : lang === "ar" ? "شحن المحفظة" : "شارژ کیف پول"}
          </button>
          <button type="button" aria-pressed={kind === "topup"} onClick={() => setKind("topup")}>
            {lang === "en" ? "Extra Token Pack" : lang === "ar" ? "شراء توكن إضافي" : "بسته توکن اضافی"}
          </button>
          <button type="button" aria-pressed={kind === "plan"} onClick={() => setKind("plan")}>
            {lang === "en" ? "Plan via Crypto" : lang === "ar" ? "تفعيل باقة بالكريبتو" : "طرح با رمزارز"}
          </button>
        </div>
      </div>

      {kind === "wallet" ? (
        <div className="mt-5 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {WALLET_PRESETS_TOMAN.map((amt) => {
              const selected = walletToman === amt;
              const estUsd = Number(Math.max(1, amt / usdRateApprox).toFixed(2));
              return (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setWalletToman(amt)}
                  className={`rounded-2xl border p-4 text-start transition ${
                    selected ? "border-primary bg-primary-soft/50" : "border-line bg-surface-2 hover:border-primary-line"
                  }`}
                >
                  <div className="text-sm font-black text-fg">
                    {showUsdtPrimary ? formatLocalizedUsdt(estUsd, lang) : formatLocalizedToman(amt, lang)}
                  </div>
                  <div className="mt-1 text-[11px] text-muted" dir="ltr">
                    {showUsdtPrimary ? formatLocalizedToman(amt, lang) : `≈ $${estUsd} USDT`}
                  </div>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-xs">
            <label htmlFor="wallet-custom-toman" className="font-bold text-fg">
              {lang === "en" ? "Custom amount (Toman):" : lang === "ar" ? "مبلغ مخصّص (تومان):" : "مبلغ دلخواه (تومان):"}
            </label>
            <input
              id="wallet-custom-toman"
              type="number"
              min={50_000}
              max={100_000_000}
              step={50_000}
              value={walletToman}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (Number.isFinite(parsed) && parsed >= 0) setWalletToman(Math.round(parsed));
              }}
              className="input !min-h-8 w-44 text-xs font-bold"
              dir="ltr"
            />
            <span className="text-[11px] text-muted">
              {lang === "en" ? "(Min 50,000 Toman)" : lang === "ar" ? "(الحد الأدنى ٥٠ ألف تومان)" : "(حداقل ۵۰ هزار تومان)"}
            </span>
          </div>
        </div>
      ) : kind === "topup" ? (
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {TOKEN_PACKS.map((pack) => {
            const pToman = Math.round((pack.tokens / 100_000) * extraTokenPricing.tomanPer100k);
            const pUsd = Number(((pack.tokens / 100_000) * extraTokenPricing.usdPer100k).toFixed(2));
            const selected = tokens === pack.tokens;
            return (
              <button
                key={pack.tokens}
                type="button"
                onClick={() => setTokens(pack.tokens)}
                className={`rounded-2xl border p-4 text-start transition ${
                  selected ? "border-primary bg-primary-soft/50" : "border-line bg-surface-2 hover:border-primary-line"
                }`}
              >
                <div className="text-sm font-black text-fg">
                  {lang === "en" ? pack.labelEn : lang === "ar" ? pack.labelAr : pack.labelFa}
                </div>
                <div className="mt-1 text-base font-extrabold text-primary">
                  {showUsdtPrimary ? formatLocalizedUsdt(pUsd, lang) : formatLocalizedToman(pToman, lang)}
                </div>
                <div className="text-[11px] text-muted" dir="ltr">
                  ${pUsd} USDT
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {PAID_PLAN_IDS.map((p) => {
            const cfg = plans[p] ?? DEFAULT_DYNAMIC_PLANS[p];
            const meta = localizedPlanMeta(p, lang, cfg.name);
            const selected = plan === p;
            return (
              <button
                key={p}
                type="button"
                onClick={() => setPlan(p)}
                className={`rounded-2xl border p-4 text-start transition ${
                  selected ? "border-primary bg-primary-soft/50" : "border-line bg-surface-2 hover:border-primary-line"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-black text-fg">{meta.name}</span>
                  <span className="badge badge-brand text-[10px]" dir="ltr">
                    {p.toUpperCase()}
                  </span>
                </div>
                <div className="mt-1 text-base font-extrabold text-primary">
                  {formatLocalizedUsd(cfg.priceUsd, lang)}
                </div>
                {cfg.priceToman > 0 && inIran && (
                  <div className="text-[11px] text-muted">{formatLocalizedToman(cfg.priceToman, lang)}</div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Multi-Gateway RTL Payment Options (Zibal, Zarinpal, OxaPay USDT) */}
      <div dir="rtl" className="mt-5 space-y-3 rounded-2xl border border-line bg-surface-2 p-4 text-start">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-fg">انتخاب درگاه پرداخت</span>
          <span className="text-[11px] text-muted">
            مبلغ انتخابی: {formatLocalizedToman(kind === "wallet" ? walletToman : kind === "topup" ? topupToman : selectedPlanCfg.priceToman, lang)}
            {" · "}
            <span dir="ltr">≈ ${kind === "wallet" ? walletUsd : kind === "topup" ? topupUsd : selectedPlanCfg.priceUsd} USDT</span>
          </span>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {/* 1. Zibal (Shaparak) */}
          <div className={`flex flex-col justify-between rounded-2xl border p-4 ${zibalAvailable ? "border-line bg-surface" : "border-line/60 bg-surface/50 opacity-75"}`}>
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-fg">کارت بانکی (زیبال — شاپرک)</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${zibalAvailable ? "bg-emerald-500/15 text-emerald-400" : "bg-surface-2 text-muted"}`}>
                  {zibalAvailable ? "فعال" : "غیرفعال"}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-5 text-muted">
                {zibalAvailable
                  ? "پرداخت ریالی آنی با کلیه کارت‌های عضو شبکه شتاب و شارژ خودکار کیف پول."
                  : "درگاه زیبال در حال حاضر روی سرور پیکربندی نشده است."}
              </p>
            </div>
            <button
              type="button"
              className="btn-primary btn-sm mt-3 w-full"
              disabled={!signedIn || !zibalAvailable || bankBusy !== null}
              onClick={() => payWithMultiGateway("zibal")}
            >
              {bankBusy === "zibal" ? "در حال انتقال..." : signedIn ? "پرداخت با زیبال" : "برای پرداخت وارد شوید"}
            </button>
          </div>

          {/* 2. Zarinpal (Shaparak) */}
          <div className={`flex flex-col justify-between rounded-2xl border p-4 ${bankEnabled ? "border-line bg-surface" : "border-line/60 bg-surface/50 opacity-75"}`}>
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-fg">کارت بانکی (زرین‌پال — شاپرک)</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${bankEnabled ? "bg-emerald-500/15 text-emerald-400" : "bg-surface-2 text-muted"}`}>
                  {bankEnabled ? "فعال" : "غیرفعال"}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-5 text-muted">
                {bankEnabled
                  ? "پرداخت امن بانکی شاپرک با تایید آنی تراکنش و صدور فاکتور رسمی."
                  : !inIran
                    ? "برای پرداخت بانکی ایران، منطقه پرداخت را روی «داخل ایران» قرار دهید."
                    : "درگاه زرین‌پال در حال حاضر پیکربندی نشده است."}
              </p>
            </div>
            <button
              type="button"
              className="btn-primary btn-sm mt-3 w-full"
              disabled={!signedIn || !bankEnabled || bankBusy !== null || kind === "plan" || (kind === "wallet" && walletToman < 50_000)}
              onClick={payWithBank}
            >
              {bankBusy === "zarinpal"
                ? "در حال انتقال..."
                : !signedIn
                  ? "برای پرداخت وارد شوید"
                  : kind === "plan"
                    ? "از کارت طرح‌ها اقدام کنید"
                    : "پرداخت با زرین‌پال"}
            </button>
          </div>

          {/* 3. OxaPay International Crypto (USDT TON / TRC20) */}
          <div className={`flex flex-col justify-between rounded-2xl border p-4 ${oxapayAvailable ? "border-line bg-surface" : "border-line/60 bg-surface/50 opacity-75"}`}>
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-fg">پرداخت بین‌المللی / رمزارز (OxaPay)</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${oxapayAvailable ? "bg-emerald-500/15 text-emerald-400" : "bg-surface-2 text-muted"}`}>
                  {oxapayAvailable ? "فعال" : "غیرفعال"}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-5 text-muted">
                {oxapayAvailable
                  ? "پرداخت خودکار با تتر (USDT) روی شبکه‌های TON و TRC20 با شارژ آنی پس از تایید شبکه."
                  : "درگاه بین‌المللی OxaPay در حال حاضر پیکربندی نشده است."}
              </p>
            </div>
            <button
              type="button"
              className="btn-primary btn-sm mt-3 w-full"
              disabled={!signedIn || !oxapayAvailable || bankBusy !== null}
              onClick={() => payWithMultiGateway("oxapay")}
            >
              {bankBusy === "oxapay" ? "در حال ساخت فاکتور تتر..." : signedIn ? "پرداخت با تتر (USDT)" : "برای پرداخت وارد شوید"}
            </button>
          </div>
        </div>
      </div>

      {/* Crypto Transfer Box */}
      {cryptoNetworks.length === 0 && (!bankEnabled || kind === "plan") && (
        <p className="mt-5 rounded-2xl border border-line bg-surface-2 p-4 text-xs text-muted">
          {lang === "en"
            ? "Crypto payment is not available yet. Please check back soon."
            : lang === "ar"
              ? "الدفع بالعملات الرقمية غير متاح حالياً."
              : "پرداخت با ارز دیجیتال هنوز فعال نشده است؛ به‌زودی فعال می‌شود."}
        </p>
      )}
      {cryptoNetworks.length > 0 && (
        <form onSubmit={submitCrypto} className="mt-5 rounded-2xl border border-line bg-surface-2 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-fg">
              {lang === "en" ? "Crypto Transfer Details" : lang === "ar" ? "تفاصيل التحويل بالعملات الرقمية" : "مشخصات انتقال ارز دیجیتال"}
            </span>
            <div className="flex gap-1.5" dir="ltr">
              {cryptoNetworks.map((net) => (
                <button
                  key={net}
                  type="button"
                  onClick={() => setNetwork(net)}
                  className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-bold ${
                    network === net ? "border-primary bg-primary text-primary-fg" : "border-line bg-surface text-muted"
                  }`}
                >
                  {net}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2" dir="ltr">
            <code className="truncate font-mono text-xs text-fg">
              {walletConfigured
                ? walletAddress
                : lang === "en"
                  ? "Wallet not configured for this network"
                  : lang === "ar"
                    ? "لم يتم إعداد المحفظة لهذه الشبكة"
                    : "آدرس کیف‌پول برای این شبکه تنظیم نشده است"}
            </code>
            {walletConfigured && (
              <button
                type="button"
                className="btn-secondary btn-sm !min-h-7 !px-2.5 !text-[11px]"
                onClick={() => {
                  navigator.clipboard.writeText(walletAddress).then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  });
                }}
              >
                <Icon name={copied ? "check" : "copy"} size={12} />
                {copied
                  ? lang === "en"
                    ? "Copied"
                    : lang === "ar"
                      ? "تم النسخ"
                      : "کپی شد"
                  : lang === "en"
                    ? "Copy"
                    : lang === "ar"
                      ? "نسخ"
                      : "کپی"}
              </button>
            )}
          </div>

          <p className="mt-2 text-[11px] text-muted">
            {lang === "en" ? payments.crypto.noteEn : lang === "ar" ? payments.crypto.noteAr : payments.crypto.noteFa}
          </p>

          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              dir="ltr"
              required
              disabled={!signedIn || submitting || !walletConfigured}
              className="input flex-1 font-mono text-xs"
              placeholder={
                signedIn
                  ? lang === "en"
                    ? "Enter Transaction Hash (TX Hash)…"
                    : lang === "ar"
                      ? "أدخل معرف المعاملة (TX Hash)…"
                      : "شناسه تراکنش (TX Hash) را وارد کنید…"
                  : lang === "en"
                    ? "Sign in first to submit TX Hash"
                    : lang === "ar"
                      ? "سجّل الدخول أولاً لإرسال معرف المعاملة"
                      : "برای ثبت شناسه تراکنش ابتدا وارد شوید"
              }
              value={txHash}
              onChange={(e) => setTxHash(e.target.value)}
            />
            <button
              type="submit"
              className="btn-primary btn-sm shrink-0"
              disabled={!signedIn || submitting || !walletConfigured || !txHash.trim()}
            >
              {submitting
                ? "…"
                : `${lang === "en" ? "Submit" : lang === "ar" ? "تأكيد التحويل" : "ثبت تراکنش"} ($${
                    kind === "wallet" ? walletUsd : kind === "topup" ? topupUsd : selectedPlanCfg.priceUsd
                  })`}
            </button>
          </div>

          {result && (
            <div
              role="status"
              className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                result.ok
                  ? "border-success-line bg-success-soft text-success-fg"
                  : "border-danger-line bg-danger-soft text-danger-fg"
              }`}
            >
              {result.text}
            </div>
          )}
        </form>
      )}
      {result && cryptoNetworks.length === 0 && (
        <div role="status" className="mt-3 rounded-xl border border-danger-line bg-danger-soft px-3.5 py-2.5 text-xs font-semibold text-danger-fg">
          {result.text}
        </div>
      )}
    </section>
  );
}
