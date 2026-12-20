"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useLanguage } from "@/components/LanguageProvider";
import { Icon } from "@/components/ui/Icon";
import { formatDisplayMoney, type DisplayCurrency } from "@/lib/billing/currency";
import type { ModelPricingTier } from "@/lib/billing/model-pricing";
import {
  estimateProjectPrice,
  ORDERED_PROJECT_PROFILES,
  PROJECT_PRICING_PROFILES,
  type HostingPlanPrices,
  type ProjectPricingProfileId,
} from "@/lib/billing/project-pricing";
import type { HostingCycle } from "@/lib/hosting-plans";
import { formatLocalizedNumber, formatLocalizedTokens, localizedPlanMeta, pickLang } from "@/lib/i18n";

export function ProjectPriceCalculator({
  currency,
  usdToTomanRate,
  hostingPrices,
  marginPercent,
  signedIn,
}: {
  currency: DisplayCurrency;
  usdToTomanRate: number | null;
  hostingPrices: HostingPlanPrices;
  marginPercent: number;
  signedIn: boolean;
}) {
  const { lang } = useLanguage();
  const [profileId, setProfileId] = useState<ProjectPricingProfileId>("business_web");
  const [modelTier, setModelTier] = useState<ModelPricingTier>("balanced");
  const [extraScreens, setExtraScreens] = useState(0);
  const [apkBuilds, setApkBuilds] = useState(1);
  const [hostingCycle, setHostingCycle] = useState<HostingCycle | "none">("none");

  const selectedProfile = PROJECT_PRICING_PROFILES[profileId];

  const estimate = useMemo(
    () =>
      estimateProjectPrice({
        profileId,
        extraScreens,
        modelTier,
        includeApkBuilds: selectedProfile.kind === "app" ? apkBuilds : 0,
        hostingCycle,
        usdToTomanRate,
        hostingPrices,
        marginPercent,
      }),
    [profileId, extraScreens, modelTier, selectedProfile.kind, apkBuilds, hostingCycle, usdToTomanRate, hostingPrices, marginPercent],
  );

  const recPlanName = localizedPlanMeta(estimate.recommendedPlan, lang).name;
  const money = (toman: number) => formatDisplayMoney(toman, currency, usdToTomanRate, lang);

  return (
    <section id="project-calculator" className="glass-card animate-fade-up p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <span className="eyebrow">
            {pickLang(
              lang,
              "محاسبه‌گر دقیق هزینه هر پروژه",
              "حاسبة التكلفة الدقيقة لكل مشروع",
              "ACCURATE PER-PROJECT COST CALCULATOR",
            )}
          </span>
          <h2 className="mt-1 text-xl font-black text-fg sm:text-2xl">
            {pickLang(
              lang,
              "قیمت واقعی پروژهٔ خود را پیش از شروع محاسبه کنید",
              "احسب التكلفة الحقيقية لمشروعك قبل البدء",
              "Calculate the Exact Cost of Your Project Before Building",
            )}
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-6 text-muted sm:text-sm">
            {pickLang(
              lang,
              "برآورد شفاف بر اساس مصرف واقعی توکن در استودیو، ساخت مستقیم APK روی سرور (بدون نیاز به GitHub) و دورهٔ دلخواه استقرار روی زیردامنه.",
              "تقدير شفاف يعتمد على الاستهلاك الفعلي للتوكن، بناء APK المباشر على الخادم ومدة استضافة النطاق الفرعي.",
              "Transparent breakdown grounded in real studio token usage, direct in-server APK builds (no GitHub needed), and optional managed subdomain hosting.",
            )}
          </p>
        </div>
        <span className="badge badge-success">
          {pickLang(
            lang,
            `صرفه‌جویی ${formatLocalizedNumber(estimate.savingsPercent, lang)}٪ نسبت به برون‌سپاری`,
            `توفير ${formatLocalizedNumber(estimate.savingsPercent, lang)}٪ مقارنة بالتطوير التقليدي`,
            `Save ${formatLocalizedNumber(estimate.savingsPercent, lang)}% vs. traditional agencies`,
          )}
        </span>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        {/* Left: Controls */}
        <div className="space-y-5">
          {/* Project Type */}
          <div>
            <div className="mb-2 text-xs font-bold text-fg-2">
              {pickLang(lang, "۱. نوع پروژه را انتخاب کنید", "١. اختر نوع المشروع", "1. Select Project Type")}
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {ORDERED_PROJECT_PROFILES.map((id) => {
                const p = PROJECT_PRICING_PROFILES[id];
                const active = profileId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setProfileId(id);
                      setApkBuilds(p.defaultApkBuilds);
                    }}
                    className={`rounded-2xl border p-3.5 text-start transition ${
                      active
                        ? "border-primary bg-primary-soft/55 shadow-xs"
                        : "border-line bg-surface-2/70 hover:border-primary-line"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-fg">
                        {pickLang(lang, p.labelFa, p.labelAr, p.labelEn)}
                      </span>
                      <Icon
                        name={p.kind === "app" ? "smartphone" : "globe"}
                        size={15}
                        className={active ? "text-primary" : "text-muted"}
                      />
                    </div>
                    <p className="mt-1 text-[11px] leading-5 text-muted">
                      {pickLang(lang, p.summaryFa, p.summaryAr, p.summaryEn)}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Model Tier */}
          <div>
            <div className="mb-2 text-xs font-bold text-fg-2">
              {pickLang(lang, "۲. سطح مدل هوش مصنوعی", "٢. مستوى نموذج الذكاء الاصطناعي", "2. AI Model Quality Tier")}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ["economy", "اقتصادی (سریع)", "اقتصادي", "Economy"],
                  ["balanced", "متعادل (پیشنهادی)", "متوازن", "Balanced"],
                  ["flagship", "پرچم‌دار (حداکثر دقت)", "رائد", "Flagship"],
                ] as const
              ).map(([tier, fa, ar, en]) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setModelTier(tier)}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                    modelTier === tier
                      ? "border-primary bg-primary text-primary-fg shadow-xs"
                      : "border-line bg-surface text-fg-2 hover:border-primary-line"
                  }`}
                >
                  {pickLang(lang, fa, ar, en)}
                </button>
              ))}
            </div>
          </div>

          {/* Extra Screens & APK Builds */}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="rounded-xl border border-line bg-surface-2/60 p-3.5 text-xs">
              <div className="flex items-center justify-between font-bold text-fg-2">
                <span>{pickLang(lang, "تعداد صفحات / نماهای پروژه", "عدد الصفحات / الشاشات", "Total Screens / Pages")}</span>
                <span className="font-black text-primary">
                  {formatLocalizedNumber(estimate.totalScreens, lang)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={12}
                value={extraScreens}
                onChange={(e) => setExtraScreens(Number(e.target.value))}
                className="mt-2.5 w-full accent-[var(--primary)]"
              />
              <div className="mt-1 flex justify-between text-[10px] text-muted">
                <span>{formatLocalizedNumber(selectedProfile.baseScreens, lang)} پایه</span>
                <span>+{formatLocalizedNumber(extraScreens, lang)} صفحه اضافه</span>
              </div>
            </label>

            {selectedProfile.kind === "app" ? (
              <label className="rounded-xl border border-line bg-surface-2/60 p-3.5 text-xs">
                <div className="flex items-center justify-between font-bold text-fg-2">
                  <span>{pickLang(lang, "تعداد بیلد مستقیم APK روی سرور", "عدد مرات بناء APK", "In-Server APK Builds")}</span>
                  <span className="font-black text-primary">{formatLocalizedNumber(apkBuilds, lang)}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  value={apkBuilds}
                  onChange={(e) => setApkBuilds(Number(e.target.value))}
                  className="mt-2.5 w-full accent-[var(--primary)]"
                />
                <div className="mt-1 text-[10px] text-muted">
                  {pickLang(lang, "بدون نیاز به GitHub · داخل سرور پلتفرم", "بدون الحاجة لـ GitHub", "Zero GitHub needed · native server build")}
                </div>
              </label>
            ) : (
              <div className="rounded-xl border border-line bg-surface-2/60 p-3.5 text-xs">
                <div className="font-bold text-fg-2">
                  {pickLang(lang, "تحویل سورس‌کد (ZIP)", "تسليم الشيفرة (ZIP)", "Source Code Delivery (ZIP)")}
                </div>
                <p className="mt-1.5 text-[11px] leading-5 text-muted">
                  {pickLang(
                    lang,
                    "دریافت بسته کامل و آماده اجرا (ZIP) پس از تسویه بدون هزینهٔ اضافه انجام می‌شود.",
                    "تنزيل حزمة ZIP الكاملة بعد التسوية مجاناً بدون رسوم إضافية.",
                    "Full runnable ZIP download is included after project settlement at $0 extra fee.",
                  )}
                </p>
              </div>
            )}
          </div>

          {/* Optional Subdomain Hosting */}
          <div>
            <div className="mb-2 text-xs font-bold text-fg-2">
              {pickLang(
                lang,
                "۳. استقرار روی زیردامنهٔ پلتفرم (اختیاری)",
                "٣. استضافة النطاق الفرعي للمنصة (اختياري)",
                "3. Managed Subdomain Hosting (Optional)",
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["none", "فقط دریافت ZIP / فایل", "تصدير ZIP فقط", "ZIP / APK only"],
                  ["monthly", "ماهیانه", "شهري", "Monthly"],
                  ["quarterly", "سه‌ماهه", "٣ أشهر", "Quarterly"],
                  ["semiannual", "شش‌ماهه", "٦ أشهر", "6 Months"],
                  ["annual", "سالیانه", "سنوي", "Annual"],
                ] as const
              ).map(([cycle, fa, ar, en]) => (
                <button
                  key={cycle}
                  type="button"
                  onClick={() => setHostingCycle(cycle)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                    hostingCycle === cycle
                      ? "border-primary bg-primary-soft text-primary-soft-fg"
                      : "border-line bg-surface text-muted hover:text-fg"
                  }`}
                >
                  {pickLang(lang, fa, ar, en)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Transparent Cost Breakdown Card */}
        <div className="flex flex-col justify-between rounded-2xl border border-primary-line/70 bg-surface/90 p-5 shadow-sm">
          <div className="space-y-4">
            <div>
              <div className="text-xs font-bold text-muted">
                {pickLang(lang, "برآورد کل هزینهٔ این پروژه", "إجمالي التكلفة التقديرية للمشروع", "Estimated Total Project Cost")}
              </div>
              <div className="mt-1 text-3xl font-black text-primary">{money(estimate.totalToman)}</div>
              <div className="mt-1 text-[11px] text-muted">
                {pickLang(
                  lang,
                  `برآورد مصرف: حدود ${formatLocalizedTokens(estimate.estimatedTokens, lang)} توکن · معادل بازار سنتی: ${money(estimate.marketAgencyToman)}`,
                  `الاستهلاك التقديري: ${formatLocalizedTokens(estimate.estimatedTokens, lang)} رمز`,
                  `Est. usage: ~${formatLocalizedTokens(estimate.estimatedTokens, lang)} tokens · Agency avg: ${money(estimate.marketAgencyToman)}`,
                )}
              </div>
            </div>

            <div className="space-y-2 border-y border-line py-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-fg-2">
                  {pickLang(lang, "تولید کد و معماری هوشمند (AI)", "توليد الكود بالذكاء الاصطناعي", "AI Architecture & Codegen")}
                </span>
                <span className="font-extrabold text-fg">{money(estimate.aiBuildToman)}</span>
              </div>

              {selectedProfile.kind === "app" && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-fg-2">
                    {pickLang(
                      lang,
                      `بیلد مستقیم APK روی سرور (${formatLocalizedNumber(estimate.apkBuildsCount, lang)} بار)`,
                      `بناء APK مباشر (${formatLocalizedNumber(estimate.apkBuildsCount, lang)})`,
                      `In-Server APK Build (${estimate.apkBuildsCount}×)`,
                    )}
                  </span>
                  <span className="font-extrabold text-fg">{money(estimate.apkBuildToman)}</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <span className="text-fg-2">
                  {pickLang(lang, "میزبانی زیردامنهٔ پلتفرم", "استضافة النطاق الفرعي", "Managed Subdomain Hosting")}
                </span>
                <span className="font-extrabold text-fg">
                  {estimate.hostingToman > 0
                    ? money(estimate.hostingToman)
                    : pickLang(lang, "۰ (خروجی ZIP رایگان)", "٠ (ZIP مجاني)", "0 (Free ZIP export)")}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-primary-line/50 bg-primary-soft/40 p-3 text-xs leading-6 text-fg-2">
              <div className="font-bold text-primary">
                {pickLang(
                  lang,
                  `پیشنهاد به‌صرفه: طرح ${recPlanName} یا پرداخت مستقیم از کیف پول`,
                  `الخيار الأنسب: باقة ${recPlanName} أو الدفع من المحفظة`,
                  `Best fit: ${recPlanName} Plan or Pay-as-You-Go Wallet`,
                )}
              </div>
              <p className="mt-1 text-[11px] text-muted">
                {pickLang(
                  lang,
                  "در طرح اشتراک، بیلدهای APK داخل سهمیه ماهانه هستند؛ در حالت کیف پول دقیقاً به اندازه مصرف واقعی کسر می‌شود.",
                  "في الباقات تُحتسب عمليات بناء APK ضمن الحصة الشهرية، وفي المحفظة يُخصم حسب الاستهلاك الفعلي.",
                  "Monthly plans include server APK builds in quota; Pay-as-You-Go wallet deducts exact real consumption.",
                )}
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            <Link href={signedIn ? "/dashboard#new-project" : "/#login"} className="btn-primary btn-sm flex-1 justify-center">
              <Icon name="rocket" size={14} />
              {pickLang(lang, "شروع ساخت این پروژه", "ابدأ بناء هذا المشروع", "Start Building Project")}
            </Link>
            <a href="#topup" className="btn-secondary btn-sm">
              <Icon name="credit-card" size={14} />
              {pickLang(lang, "شارژ کیف پول", "شحن المحفظة", "Top Up Wallet")}
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
