"use client";

import Link from "next/link";
import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { formatDisplayMoney, type DisplayCurrency } from "@/lib/billing/currency";
import type { BillingRegion, CryptoNetwork } from "@/lib/billing/region";
import type { HostingCycle } from "@/lib/hosting-plans";
import { formatLocalizedDateTime, formatLocalizedNumber, pickLang } from "@/lib/i18n";
import type { PaymentGatewayConfig } from "@/lib/platform/shared";
import type { ProjectView } from "@/lib/projects";
import { Icon } from "../ui/Icon";
import { Section } from "./parts";

export interface HostingBillingContext {
  currency: DisplayCurrency;
  usdToTomanRate: number;
  region: BillingRegion;
  zarinpalAvailable: boolean;
  cryptoNetworks: CryptoNetwork[];
  paymentGateways?: PaymentGatewayConfig;
  walletBalanceToman: number;
}

const DEFAULT_BILLING_CONTEXT: HostingBillingContext = {
  currency: "IRT",
  usdToTomanRate: 65_000,
  region: "IR",
  zarinpalAvailable: false,
  cryptoNetworks: [],
  walletBalanceToman: 0,
};

export function DeliveryAndHostingPanel({
  project,
  disabled = false,
  billing = DEFAULT_BILLING_CONTEXT,
  onProjectUpdate,
}: {
  project: ProjectView;
  disabled?: boolean;
  billing?: HostingBillingContext;
  onProjectUpdate: (next: ProjectView) => void;
}) {
  const { lang } = useLanguage();
  const hasCode = Boolean(project.generation?.files?.length) && project.generation?.kind !== "spec";
  const settlement = project.settlement;
  const hostingSub = project.hostingSubscription;
  const plans = hostingSub?.plans ?? [];

  const [zipBusy, setZipBusy] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);

  const [selectedCycle, setSelectedCycle] = useState<HostingCycle>(hostingSub?.cycle ?? "monthly");
  const [payMethod, setPayMethod] = useState<"wallet" | "zarinpal" | "crypto">("wallet");
  const [network, setNetwork] = useState<CryptoNetwork>(billing.cryptoNetworks[0] ?? "USDT-TRC20");
  const [txHash, setTxHash] = useState("");
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutFeedback, setCheckoutFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const selectedPlan = plans.find((p) => p.cycle === selectedCycle) ?? plans[0];

  async function downloadProjectZip() {
    if (!hasCode || zipBusy) return;
    setZipBusy(true);
    setZipError(null);
    try {
      const response = await fetch(`/api/projects/${project.id}/export-zip`, { method: "GET" });
      if (!response.ok) {
        const err = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          err.error ??
            pickLang(
              lang,
              "امکان دریافت فایل ZIP در حال حاضر وجود ندارد.",
              "تعذر تنزيل ملف ZIP حالياً.",
              "Unable to export project ZIP right now.",
            ),
        );
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      try {
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `${project.slug || "idea2app-project"}-source.zip`;
        anchor.click();
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch (error) {
      setZipError(error instanceof Error ? error.message : "خطا در دانلود فایل ZIP.");
    } finally {
      setZipBusy(false);
    }
  }

  async function submitHostingCheckout() {
    if (checkoutBusy || disabled || !selectedPlan) return;
    setCheckoutBusy(true);
    setCheckoutFeedback(null);
    try {
      const response = await fetch(`/api/projects/${project.id}/hosting/checkout`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          cycle: selectedPlan.cycle,
          method: payMethod,
          ...(payMethod === "crypto" ? { network, txHash: txHash.trim() } : {}),
        }),
      });
      const json = (await response.json().catch(() => ({}))) as {
        error?: string;
        redirectUrl?: string;
        project?: ProjectView;
        order?: { id: string };
      };
      if (!response.ok) {
        throw new Error(
          json.error ??
            pickLang(
              lang,
              "پرداخت استقرار ناموفق بود.",
              "فشلت عملية دفع الاستضافة.",
              "Hosting checkout failed.",
            ),
        );
      }
      if (json.redirectUrl) {
        window.location.href = json.redirectUrl;
        return;
      }
      if (json.project) {
        onProjectUpdate(json.project);
      }
      if (payMethod === "crypto") {
        setTxHash("");
        setCheckoutFeedback({
          ok: true,
          text: pickLang(
            lang,
            "شناسه تراکنش ثبت شد؛ پس از تأیید مالی، استقرار زیردامنه فعال می‌شود.",
            "تم إرسال معرف المعاملة؛ سيتم تفعيل الاستضافة فور التحقق.",
            "Transaction submitted; subdomain hosting activates once verified.",
          ),
        });
      } else {
        setCheckoutFeedback({
          ok: true,
          text: pickLang(
            lang,
            "دورهٔ استقرار زیردامنه با موفقیت فعال و تمدید شد.",
            "تم تفعيل وتجديد باقة استضافة النطاق الفرعي بنجاح.",
            "Managed subdomain hosting activated successfully.",
          ),
        });
      }
    } catch (error) {
      setCheckoutFeedback({
        ok: false,
        text: error instanceof Error ? error.message : "خطا در پردازش پرداخت.",
      });
    } finally {
      setCheckoutBusy(false);
    }
  }

  const walletAddress =
    billing.paymentGateways?.crypto
      ? (network === "USDT-TRC20"
          ? billing.paymentGateways.crypto.usdtTrc20Address
          : network === "TON"
            ? billing.paymentGateways.crypto.tonAddress
            : billing.paymentGateways.crypto.btcAddress
        ).trim()
      : "";

  return (
    <div className="flex flex-col gap-5">
      {/* 1. Post-Settlement ZIP Export Card */}
      <Section
        icon="download"
        title={pickLang(lang, "دریافت کامل سورس پروژه (ZIP)", "تنزيل الكود المصدري الكامل (ZIP)", "Export Full Project (ZIP)")}
        description={pickLang(
          lang,
          "پس از تسویه حساب پروژه، می‌توانید بستهٔ کامل و آمادهٔ اجرای سورس‌کد را به‌صورت فایل ZIP دریافت کنید.",
          "بعد تسوية حساب المشروع، يمكنك تنزيل الحزمة الكاملة الجاهزة للتشغيل بصيغة ZIP.",
          "Once the project is settled, download the complete runnable source archive as a ZIP file.",
        )}
        actions={
          <span className={`badge ${settlement?.settled ? "badge-success" : "badge-warning"}`}>
            {settlement?.settled
              ? pickLang(lang, "تسویه‌شده", "مكتمل التسوية", "Settled")
              : pickLang(lang, "نیازمند تسویه", "بحاجة إلى تسوية", "Settlement Required")}
          </span>
        }
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-xs leading-6 text-fg-2">
            {!hasCode ? (
              <span>
                {pickLang(
                  lang,
                  "ابتدا کد پروژه را در بخش «کد پروژه» تولید کنید.",
                  "قم بتوليد كود المشروع أولاً في قسم «الكود».",
                  "Generate project code first in the Code Studio.",
                )}
              </span>
            ) : settlement && !settlement.settled ? (
              <span className="text-warning-fg">
                {settlement.reason ??
                  pickLang(
                    lang,
                    "برای فعال‌سازی دانلود فایل ZIP، تسویه حساب مالی پروژه را تکمیل کنید.",
                    "أكمل التسوية المالية للمشروع لتفعيل تنزيل ملف ZIP.",
                    "Complete financial settlement to unlock ZIP export.",
                  )}
              </span>
            ) : (
              <span>
                {pickLang(
                  lang,
                  "فایل ZIP شامل تمامی کدهای تولیدشده، ساختار کامل پروژه و راهنمای اجرا است.",
                  "يتضمن ملف ZIP جميع الملفات المُولّدة وبنية المشروع الكاملة.",
                  "Archive includes all generated source files, dependencies, and setup instructions.",
                )}
              </span>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {settlement && !settlement.settled && (
              <Link href={`/projects/${project.id}/finance`} className="btn-secondary btn-sm">
                {pickLang(lang, "مشاهده صورتحساب", "عرض الفاتورة", "View Settlement")}
              </Link>
            )}
            <button
              type="button"
              className="btn-primary btn-sm"
              disabled={!hasCode || !settlement?.settled || zipBusy}
              onClick={() => void downloadProjectZip()}
            >
              <Icon name="download" size={14} />
              {zipBusy
                ? pickLang(lang, "در حال آماده‌سازی...", "جارٍ التجهيز...", "Preparing ZIP...")
                : pickLang(lang, "دانلود پروژه (ZIP)", "تنزيل المشروع (ZIP)", "Download ZIP")}
            </button>
          </div>
        </div>
        {zipError && (
          <div className="alert alert-danger mt-3 text-xs">{zipError}</div>
        )}
      </Section>

      {/* 2. Managed Subdomain Hosting Plans (Monthly / Quarterly / Semi-Annual / Annual) */}
      {project.template !== "expo" && (
        <Section
          icon="globe"
          title={pickLang(
            lang,
            "استقرار روی زیردامنهٔ پلتفرم",
            "الاستضافة على النطاق الفرعي للمنصة",
            "Platform Subdomain Hosting",
          )}
          description={pickLang(
            lang,
            "با انتخاب یکی از دوره‌های میزبانی زیر، وب‌اپ یا سرویس شما با گواهی HTTPS روی زیردامنهٔ اختصاصی پلتفرم فعال می‌ماند.",
            "اختر إحدى باقات الاستضافة لتشغيل مشروعك على نطاق فرعي مع شهادة HTTPS.",
            "Choose a hosting period to deploy and keep your app live over HTTPS on a managed subdomain.",
          )}
          actions={
            hostingSub?.exempt ? (
              <span className="badge badge-brand">
                {pickLang(lang, "دسترسی ویژهٔ مدیر", "صلاحية إدارية", "Admin Access")}
              </span>
            ) : hostingSub?.active ? (
              <span className="badge badge-success badge-dot">
                {pickLang(
                  lang,
                  `فعال · ${formatLocalizedNumber(hostingSub.daysRemaining, lang)} روز باقی‌مانده`,
                  `نشط · متبقٍّ ${formatLocalizedNumber(hostingSub.daysRemaining, lang)} يوماً`,
                  `Active · ${hostingSub.daysRemaining}d left`,
                )}
              </span>
            ) : (
              <span className="badge badge-warning">
                {pickLang(lang, "غیرفعال", "غير مفعّل", "Inactive")}
              </span>
            )
          }
        >
          {hostingSub?.active && hostingSub.expiresAt && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-success-line/70 bg-success-soft/45 px-3.5 py-2.5 text-xs text-success-fg">
              <span>
                {pickLang(
                  lang,
                  `اعتبار فعلی استقرار تا ${formatLocalizedDateTime(hostingSub.expiresAt, lang)} فعال است.`,
                  `تنتهي صلاحية الاستضافة الحالية في ${formatLocalizedDateTime(hostingSub.expiresAt, lang)}.`,
                  `Current hosting subscription active until ${formatLocalizedDateTime(hostingSub.expiresAt, lang)}.`,
                )}
              </span>
              <span className="font-semibold">
                {pickLang(lang, "تمدید زودهنگام به اعتبار فعلی اضافه می‌شود", "التمديد المبكر يُضاف إلى المدة الحالية", "Renewals extend current expiry")}
              </span>
            </div>
          )}

          {!hostingSub?.exempt && plans.length > 0 && (
            <div className="space-y-4">
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {plans.map((plan) => {
                  const selected = selectedCycle === plan.cycle;
                  const badge = pickLang(lang, plan.badgeFa ?? "", plan.badgeAr ?? "", plan.badgeEn ?? "");
                  return (
                    <button
                      key={plan.cycle}
                      type="button"
                      onClick={() => setSelectedCycle(plan.cycle)}
                      className={`flex flex-col items-start gap-1 rounded-2xl border p-3.5 text-start transition ${
                        selected
                          ? "border-primary bg-primary-soft/60 ring-2 ring-primary-line/40"
                          : "border-line bg-surface-2 hover:border-line-strong"
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-fg">
                          {pickLang(lang, plan.labelFa, plan.labelAr, plan.labelEn)}
                        </span>
                        {badge && <span className="badge badge-brand !px-2 !py-0 !text-[10px]">{badge}</span>}
                      </div>
                      <span className="mt-1 text-sm font-black text-primary">
                        {formatDisplayMoney(plan.priceToman, billing.currency, billing.usdToTomanRate, lang)}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-muted">
                  {pickLang(lang, "روش پرداخت:", "طريقة الدفع:", "Payment method:")}
                </span>
                <button
                  type="button"
                  onClick={() => setPayMethod("wallet")}
                  className={`btn-sm rounded-xl border ${
                    payMethod === "wallet" ? "border-primary bg-primary-soft text-primary" : "border-line bg-surface text-fg-2"
                  }`}
                >
                  {pickLang(
                    lang,
                    `کیف پول (${formatDisplayMoney(billing.walletBalanceToman, billing.currency, billing.usdToTomanRate, lang)})`,
                    `المحفظة (${formatDisplayMoney(billing.walletBalanceToman, billing.currency, billing.usdToTomanRate, lang)})`,
                    `Wallet (${formatDisplayMoney(billing.walletBalanceToman, billing.currency, billing.usdToTomanRate, lang)})`,
                  )}
                </button>
                {billing.region === "IR" && billing.zarinpalAvailable && (
                  <button
                    type="button"
                    onClick={() => setPayMethod("zarinpal")}
                    className={`btn-sm rounded-xl border ${
                      payMethod === "zarinpal" ? "border-primary bg-primary-soft text-primary" : "border-line bg-surface text-fg-2"
                    }`}
                  >
                    {pickLang(lang, "درگاه بانکی شتاب", "البوابة البنكية", "Bank Gateway")}
                  </button>
                )}
                {billing.cryptoNetworks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPayMethod("crypto")}
                    className={`btn-sm rounded-xl border ${
                      payMethod === "crypto" ? "border-primary bg-primary-soft text-primary" : "border-line bg-surface text-fg-2"
                    }`}
                  >
                    {pickLang(lang, "ارز دیجیتال", "العملات الرقمية", "Crypto")}
                  </button>
                )}
              </div>

              {payMethod === "crypto" && billing.cryptoNetworks.length > 0 && (
                <div className="space-y-2.5 rounded-2xl border border-line bg-surface-2 p-3.5 text-xs">
                  <div className="flex flex-wrap gap-2">
                    {billing.cryptoNetworks.map((net) => (
                      <button
                        key={net}
                        type="button"
                        onClick={() => setNetwork(net)}
                        className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-bold ${
                          network === net ? "border-primary bg-primary-soft text-primary" : "border-line bg-surface text-muted"
                        }`}
                      >
                        {net}
                      </button>
                    ))}
                  </div>
                  {walletAddress && (
                    <div className="rounded-xl border border-line bg-surface px-3 py-2 font-mono text-[11px]" dir="ltr">
                      {walletAddress}
                    </div>
                  )}
                  <input
                    type="text"
                    dir="ltr"
                    className="input font-mono text-xs"
                    placeholder={pickLang(lang, "شناسه تراکنش (TX Hash) را وارد کنید...", "أدخل معرف المعاملة (TX Hash)...", "Enter TX Hash...")}
                    value={txHash}
                    onChange={(e) => setTxHash(e.target.value)}
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-muted">
                  {settlement && !settlement.settled
                    ? pickLang(
                        lang,
                        "برای فعال‌سازی استقرار، ابتدا تسویه حساب پروژه را تکمیل کنید.",
                        "أكمل تسوية المشروع أولاً لتفعيل الاستضافة.",
                        "Complete project settlement first to activate hosting.",
                      )
                    : pickLang(
                        lang,
                        "پس از پرداخت موفق، انتشار روی زیردامنه بلافاصله فعال می‌شود.",
                        "بعد الدفع بنجاح، يتاح النشر على النطاق الفرعي فوراً.",
                        "Subdomain publishing unlocks immediately once payment succeeds.",
                      )}
                </p>
                <button
                  type="button"
                  className="btn-primary btn-sm"
                  disabled={
                    checkoutBusy ||
                    disabled ||
                    (settlement ? !settlement.settled : false) ||
                    (payMethod === "crypto" && txHash.trim().length < 8)
                  }
                  onClick={() => void submitHostingCheckout()}
                >
                  {checkoutBusy
                    ? pickLang(lang, "در حال پردازش...", "جارٍ التنفيذ...", "Processing...")
                    : hostingSub?.active
                      ? pickLang(lang, "تمدید استقرار زیردامنه", "تمديد الاستضافة", "Extend Hosting")
                      : pickLang(lang, "پرداخت و فعال‌سازی استقرار", "الدفع وتفعيل الاستضافة", "Pay & Activate Hosting")}
                </button>
              </div>

              {checkoutFeedback && (
                <div
                  className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                    checkoutFeedback.ok
                      ? "border-success-line bg-success-soft text-success-fg"
                      : "border-danger-line bg-danger-soft text-danger-fg"
                  }`}
                >
                  {checkoutFeedback.text}
                </div>
              )}
            </div>
          )}
        </Section>
      )}
    </div>
  );
}
