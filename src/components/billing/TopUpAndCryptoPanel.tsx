"use client";

import { useState } from "react";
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

const TOKEN_PACKS = [
  { tokens: 100_000, labelFa: "۱۰۰ هزار توکن", labelAr: "١٠٠ ألف توكن", labelEn: "100K Tokens" },
  { tokens: 500_000, labelFa: "۵۰۰ هزار توکن", labelAr: "٥٠٠ ألف توكن", labelEn: "500K Tokens" },
  { tokens: 1_000_000, labelFa: "۱ میلیون توکن", labelAr: "١ مليون توكن", labelEn: "1M Tokens" },
];

const PAID_PLAN_IDS = ["plus", "pro", "max"] as const;

export function TopUpAndCryptoPanel({
  payments,
  extraTokenPricing,
  signedIn,
  plans = DEFAULT_DYNAMIC_PLANS,
}: {
  payments: PaymentGatewayConfig;
  extraTokenPricing: { tomanPer100k: number; usdPer100k: number };
  signedIn: boolean;
  plans?: Record<PlanId, DynamicPlanConfig>;
}) {
  const { lang } = useLanguage();
  const [kind, setKind] = useState<"topup" | "plan">("topup");
  const [tokens, setTokens] = useState(500_000);
  const [plan, setPlan] = useState<"plus" | "pro" | "max">("plus");
  const [network, setNetwork] = useState<"USDT-TRC20" | "TON" | "BTC">("USDT-TRC20");
  const [txHash, setTxHash] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const units = tokens / 100_000;
  const topupToman = Math.round(units * extraTokenPricing.tomanPer100k);
  const topupUsd = Number((units * extraTokenPricing.usdPer100k).toFixed(2));
  const selectedPlanCfg = plans[plan] ?? DEFAULT_DYNAMIC_PLANS[plan];

  const walletAddress =
    network === "USDT-TRC20"
      ? payments.crypto.usdtTrc20Address
      : network === "TON"
        ? payments.crypto.tonAddress
        : payments.crypto.btcAddress;
  const walletConfigured = Boolean(walletAddress.trim());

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
            {lang === "fa"
              ? `کاربران فارسی می‌توانند از ${payments.bankGateway.name} یا انتقال ارز دیجیتال استفاده کنند.`
              : lang === "ar"
                ? "يمكن للمستخدمين العرب الدفع مباشرة عبر العملات الرقمية (USDT TRC20 / TON / BTC)."
                : "International users can pay seamlessly via Cryptocurrency (USDT TRC20 / TON / BTC)."}
          </p>
        </div>

        <div className="segmented" role="group">
          <button type="button" aria-pressed={kind === "topup"} onClick={() => setKind("topup")}>
            {lang === "en" ? "Extra Token Pack" : lang === "ar" ? "شراء توكن إضافي" : "خرید توکن اضافی"}
          </button>
          <button type="button" aria-pressed={kind === "plan"} onClick={() => setKind("plan")}>
            {lang === "en" ? "Plan via Crypto" : lang === "ar" ? "تفعيل باقة بالكريبتو" : "خرید طرح با رمزارز"}
          </button>
        </div>
      </div>

      {kind === "topup" ? (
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
                  {lang === "fa" ? formatLocalizedToman(pToman, lang) : formatLocalizedUsd(pUsd, lang)}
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
                {cfg.priceToman > 0 && lang === "fa" && (
                  <div className="text-[11px] text-muted">{formatLocalizedToman(cfg.priceToman, lang)}</div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Crypto Transfer Box */}
      {payments.crypto.enabled && (
        <form onSubmit={submitCrypto} className="mt-5 rounded-2xl border border-line bg-surface-2 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-fg">
              {lang === "en" ? "Crypto Transfer Details" : lang === "ar" ? "تفاصيل التحويل بالعملات الرقمية" : "مشخصات انتقال ارز دیجیتال"}
            </span>
            <div className="flex gap-1.5" dir="ltr">
              {(["USDT-TRC20", "TON", "BTC"] as const).map((net) => (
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
                : lang === "en"
                  ? `Submit ($${kind === "topup" ? topupUsd : selectedPlanCfg.priceUsd})`
                  : lang === "ar"
                    ? `تأكيد التحويل ($${kind === "topup" ? topupUsd : selectedPlanCfg.priceUsd})`
                    : `ثبت تراکنش (${
                        kind === "topup"
                          ? formatLocalizedToman(topupToman, lang)
                          : `${localizedPlanMeta(plan, lang, selectedPlanCfg.name).name} · $${selectedPlanCfg.priceUsd}`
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
    </section>
  );
}
