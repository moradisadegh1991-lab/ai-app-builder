"use client";

import { useMemo, useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { Icon } from "@/components/ui/Icon";
import type { PlanId } from "@/lib/db/schema";
import { formatLocalizedToman, formatLocalizedUsd, localizedPlanMeta, pickLang } from "@/lib/i18n";
import {
  calculateRecommendedPrices,
  type DynamicPlanConfig,
  type PlatformConfig,
} from "@/lib/platform/shared";

const ALL_SELECTABLE_MODELS = [
  "Gemini-2.5-Flash",
  "Gemini-2.5-Pro",
  "Kimi-K2.6",
  "gpt-5-mini",
  "gpt-5",
  "claude-haiku-4-5",
  "claude-sonnet-4-6",
  "claude-opus-4-6",
];

export function PricingCalculatorPanel({ initialConfig }: { initialConfig: PlatformConfig }) {
  const { lang } = useLanguage();
  const [plans, setPlans] = useState(initialConfig.plans);
  const [extraPricing, setExtraPricing] = useState(initialConfig.extraTokenPricing);

  // Calculator inputs
  const [fixedMonthlyCostToman, setFixedMonthlyCostToman] = useState(25_000_000);
  const [expectedPayingUsers, setExpectedPayingUsers] = useState(40);
  const [aiCostPerMillionToman, setAiCostPerMillionToman] = useState(650_000);
  const [usdToToman, setUsdToToman] = useState(85_000);
  const [targetProfitMarginPct, setTargetProfitMarginPct] = useState(45);
  const [plusAvgTokens, setPlusAvgTokens] = useState(1_000_000);
  const [proAvgTokens, setProAvgTokens] = useState(5_000_000);

  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const recommended = useMemo(
    () =>
      calculateRecommendedPrices({
        fixedMonthlyCostToman,
        expectedPayingUsers: Math.max(1, expectedPayingUsers),
        aiCostPerMillionToman: Math.max(1000, aiCostPerMillionToman),
        usdToToman: Math.max(10_000, usdToToman),
        targetProfitMarginPct: Math.min(300, Math.max(5, targetProfitMarginPct)),
        plusAvgTokensPerMonth: Math.max(50_000, plusAvgTokens),
        proAvgTokensPerMonth: Math.max(100_000, proAvgTokens),
      }),
    [fixedMonthlyCostToman, expectedPayingUsers, aiCostPerMillionToman, usdToToman, targetProfitMarginPct, plusAvgTokens, proAvgTokens],
  );

  async function savePlan(planId: PlanId, draft: DynamicPlanConfig) {
    if (draft.weeklyTokens < draft.windowTokens) {
      setNotice({
        ok: false,
        text: pickLang(
          lang,
          "سهمیه هفتگی نمی‌تواند از سهمیه ۵ ساعته کمتر باشد.",
          "لا يمكن أن تكون الحصة الأسبوعية أقل من حصة الـ ٥ ساعات.",
          "Weekly quota cannot be smaller than the 5-hour quota.",
        ),
      });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/platform/config", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "plan_config",
          planId,
          windowTokens: draft.windowTokens,
          weeklyTokens: draft.weeklyTokens,
          maxProjects: draft.maxProjects,
          monthlyCloudApkBuilds: draft.monthlyCloudApkBuilds ?? null,
          priceToman: draft.priceToman,
          priceUsd: draft.priceUsd,
          allowedModels: draft.allowedModels,
        }),
      });
      const json = (await res.json()) as { error?: string; config?: PlatformConfig };
      if (!res.ok) {
        throw new Error(
          json.error ??
            pickLang(lang, "ذخیره طرح ناموفق بود.", "تعذّر حفظ الباقة.", "Failed to save plan settings."),
        );
      }
      if (json.config) setPlans(json.config.plans);
      const displayName = localizedPlanMeta(planId, lang, draft.name).name;
      setNotice({
        ok: true,
        text: pickLang(
          lang,
          `تنظیمات طرح «${displayName}» با موفقیت ذخیره شد.`,
          `تم حفظ إعدادات باقة «${displayName}» بنجاح.`,
          `Saved "${displayName}" plan settings.`,
        ),
      });
    } catch (e) {
      setNotice({ ok: false, text: (e as Error).message });
    } finally {
      setSaving(false);
    }
  }

  async function applyCalculatedPrices() {
    setSaving(true);
    setNotice(null);
    try {
      const plusNext = { ...plans.plus, priceToman: recommended.plusToman, priceUsd: recommended.plusUsd };
      const proNext = { ...plans.pro, priceToman: recommended.proToman, priceUsd: recommended.proUsd };
      const maxNext = { ...plans.max, priceToman: recommended.maxToman, priceUsd: recommended.maxUsd };

      for (const [id, d] of [
        ["plus", plusNext],
        ["pro", proNext],
        ["max", maxNext],
      ] as const) {
        const res = await fetch("/api/platform/config", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            action: "plan_config",
            planId: id,
            windowTokens: d.windowTokens,
            weeklyTokens: Math.max(d.windowTokens, d.weeklyTokens),
            maxProjects: d.maxProjects,
            monthlyCloudApkBuilds: d.monthlyCloudApkBuilds ?? null,
            priceToman: d.priceToman,
            priceUsd: d.priceUsd,
            allowedModels: d.allowedModels,
          }),
        });
        if (!res.ok) {
          throw new Error(
            pickLang(lang, "اعمال نرخ طرح ناموفق بود.", "تعذّر تطبيق سعر الباقة.", "Failed to apply plan pricing."),
          );
        }
      }

      const topRes = await fetch("/api/platform/config", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "extra_token_pricing",
          tomanPer100k: recommended.extra100kToman,
          usdPer100k: recommended.extra100kUsd,
        }),
      });
      const topJson = (await topRes.json()) as { config?: PlatformConfig };
      if (topJson.config) {
        setPlans(topJson.config.plans);
        setExtraPricing(topJson.config.extraTokenPricing);
      }
      setNotice({
        ok: true,
        text: pickLang(
          lang,
          "نرخ‌های محاسبه‌شده برای طرح‌های پلاس، حرفه‌ای، مکس و خرید توکن اضافی اعمال شد.",
          "تم تطبيق الأسعار المحسوبة على باقات بلس واحترافي وماكس وحزم الرموز الإضافية.",
          "Applied calculated prices to Plus, Pro, Max plans and extra token packs.",
        ),
      });
    } catch (e) {
      setNotice({ ok: false, text: (e as Error).message });
    } finally {
      setSaving(false);
    }
  }

  function toggleModel(planId: PlanId, model: string) {
    setPlans((prev) => {
      const cur = prev[planId];
      const exists = cur.allowedModels.includes(model);
      const nextModels = exists
        ? cur.allowedModels.length > 1
          ? cur.allowedModels.filter((m) => m !== model)
          : cur.allowedModels
        : [...cur.allowedModels, model];
      return { ...prev, [planId]: { ...cur, allowedModels: nextModels } };
    });
  }

  return (
    <div className="flex flex-col gap-6">
      {notice && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-xs font-semibold ${
            notice.ok
              ? "border-success-line bg-success-soft text-success-fg"
              : "border-danger-line bg-danger-soft text-danger-fg"
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Pricing & Profit Margin Calculator */}
      <section className="rounded-2xl border border-primary-line bg-surface p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="eyebrow">
              {pickLang(
                lang,
                "ماشین‌حساب قیمت‌گذاری و حاشیه سود",
                "حاسبة التسعير وهامش الربح",
                "PRICING & PROFIT MARGIN CALCULATOR",
              )}
            </span>
            <h2 className="mt-1 text-base font-extrabold text-fg">
              {pickLang(
                lang,
                "ماشین‌حساب نرخ طرح‌های پلاس، حرفه‌ای و توکن اضافی",
                "حاسبة أسعار باقات بلس والاحترافية والرموز الإضافية",
                "Plus, Pro, Max & Extra Token Pricing Calculator",
              )}
            </h2>
            <p className="mt-1 text-xs text-muted">
              {pickLang(
                lang,
                "هزینه‌های ثابت، هزینه API مدل‌ها و درصد سود هدف را وارد کنید تا قیمت بهینه طرح‌ها و بسته‌های توکن اضافی محاسبه شود.",
                "أدخل التكاليف الثابتة وتكلفة واجهات النماذج ونسبة الربح المستهدفة لحساب الأسعار المثلى للباقات وحزم الرموز الإضافية.",
                "Enter fixed costs, AI API cost, and target profit margin to compute optimal subscription and top-up prices.",
              )}
            </p>
          </div>
          <button
            type="button"
            className="btn-primary btn-sm"
            disabled={saving}
            onClick={() => void applyCalculatedPrices()}
          >
            <Icon name="check" size={14} />
            {pickLang(
              lang,
              "اعمال نرخ‌های محاسبه‌شده روی پلتفرم",
              "تطبيق الأسعار المحسوبة على المنصة",
              "Apply Calculated Prices to Platform",
            )}
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-1 text-xs font-semibold text-fg-2">
            {pickLang(
              lang,
              "هزینه ثابت ماهانه سرور و تیم (تومان)",
              "التكلفة الشهرية الثابتة للخادم والفريق (تومان)",
              "Monthly Fixed Server & Team Cost (Toman)",
            )}
            <input
              type="number"
              className="input !py-1.5 text-xs"
              value={fixedMonthlyCostToman}
              onChange={(e) => setFixedMonthlyCostToman(Number(e.target.value) || 0)}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-fg-2">
            {pickLang(lang, "تعداد مشترک پولی هدف", "عدد المشتركين المدفوعين المستهدف", "Target Paying Subscribers")}
            <input
              type="number"
              min={1}
              className="input !py-1.5 text-xs"
              value={expectedPayingUsers}
              onChange={(e) => setExpectedPayingUsers(Number(e.target.value) || 1)}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-fg-2">
            {pickLang(
              lang,
              "میانگین هزینه AI هر ۱ میلیون توکن (تومان)",
              "متوسط تكلفة AI لكل مليون رمز (تومان)",
              "Avg AI Cost per 1M Tokens (Toman)",
            )}
            <input
              type="number"
              className="input !py-1.5 text-xs"
              value={aiCostPerMillionToman}
              onChange={(e) => setAiCostPerMillionToman(Number(e.target.value) || 0)}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-fg-2">
            {pickLang(lang, "نرخ دلار (تومان)", "سعر صرف الدولار (تومان)", "USD Exchange Rate (Toman)")}
            <input
              type="number"
              className="input !py-1.5 text-xs"
              value={usdToToman}
              onChange={(e) => setUsdToToman(Number(e.target.value) || 10000)}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-fg-2">
            {pickLang(lang, "حاشیه سود هدف (٪)", "هامش الربح المستهدف (٪)", "Target Profit Margin (%)")}
            <input
              type="number"
              min={5}
              max={300}
              className="input !py-1.5 text-xs"
              value={targetProfitMarginPct}
              onChange={(e) => setTargetProfitMarginPct(Number(e.target.value) || 20)}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-fg-2">
            {pickLang(
              lang,
              "مصرف ماهانه میانگین پلاس (توکن)",
              "متوسط الاستهلاك الشهري لبلس (رمز)",
              "Avg Monthly Plus Usage (Tokens)",
            )}
            <input
              type="number"
              className="input !py-1.5 text-xs"
              value={plusAvgTokens}
              onChange={(e) => setPlusAvgTokens(Number(e.target.value) || 100000)}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-fg-2">
            {pickLang(
              lang,
              "مصرف ماهانه میانگین حرفه‌ای (توکن)",
              "متوسط الاستهلاك الشهري للاحترافي (رمز)",
              "Avg Monthly Pro Usage (Tokens)",
            )}
            <input
              type="number"
              className="input !py-1.5 text-xs"
              value={proAvgTokens}
              onChange={(e) => setProAvgTokens(Number(e.target.value) || 500000)}
            />
          </label>
          <div className="rounded-xl border border-line bg-surface-2 p-3 text-xs">
            <div className="text-muted">
              {pickLang(
                lang,
                "نرخ فعلی هر ۱۰۰ هزار توکن اضافی:",
                "السعر الحالي لكل ١٠٠ ألف رمز إضافي:",
                "Current rate per 100K extra tokens:",
              )}
            </div>
            <div className="mt-1 font-black text-fg">
              {formatLocalizedToman(extraPricing.tomanPer100k, lang)} / {formatLocalizedUsd(extraPricing.usdPer100k, lang)}
            </div>
          </div>
        </div>

        {/* Calculated Output Cards */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-primary-line bg-primary-soft/40 p-4">
            <div className="text-xs font-bold text-primary-soft-fg">
              {pickLang(lang, "پیشنهاد قیمت طرح پلاس", "السعر المقترح لباقة بلس", "Recommended Plus Price")}
            </div>
            <div className="mt-1 text-xl font-black text-fg">
              {formatLocalizedToman(recommended.plusToman, lang)}
            </div>
            <div className="text-xs text-muted" dir="ltr">
              ~ {formatLocalizedUsd(recommended.plusUsd, lang)} / {pickLang(lang, "ماه", "شهر", "month")}
            </div>
          </div>
          <div className="rounded-xl border border-primary-line bg-primary-soft/40 p-4">
            <div className="text-xs font-bold text-primary-soft-fg">
              {pickLang(lang, "پیشنهاد قیمت طرح حرفه‌ای (Pro)", "السعر المقترح للباقة الاحترافية (Pro)", "Recommended Pro Price")}
            </div>
            <div className="mt-1 text-xl font-black text-fg">
              {formatLocalizedToman(recommended.proToman, lang)}
            </div>
            <div className="text-xs text-muted" dir="ltr">
              ~ {formatLocalizedUsd(recommended.proUsd, lang)} / {pickLang(lang, "ماه", "شهر", "month")}
            </div>
          </div>
          <div className="rounded-xl border border-primary-line bg-primary-soft/40 p-4">
            <div className="text-xs font-bold text-primary-soft-fg">
              {pickLang(lang, "پیشنهاد قیمت طرح مکس (Max)", "السعر المقترح لباقة ماكس (Max)", "Recommended Max Price")}
            </div>
            <div className="mt-1 text-xl font-black text-fg">
              {formatLocalizedToman(recommended.maxToman, lang)}
            </div>
            <div className="text-xs text-muted" dir="ltr">
              ~ {formatLocalizedUsd(recommended.maxUsd, lang)} / {pickLang(lang, "ماه", "شهر", "month")}
            </div>
          </div>
          <div className="rounded-xl border border-success-line bg-success-soft/40 p-4">
            <div className="text-xs font-bold text-success-fg">
              {pickLang(lang, "پیشنهاد هر ۱۰۰ هزار توکن اضافی", "المقترح لكل ١٠٠ ألف رمز إضافي", "Recommended per 100K Extra")}
            </div>
            <div className="mt-1 text-xl font-black text-fg">
              {formatLocalizedToman(recommended.extra100kToman, lang)}
            </div>
            <div className="text-xs text-muted" dir="ltr">
              ~ {formatLocalizedUsd(recommended.extra100kUsd, lang)} / 100K tokens
            </div>
          </div>
        </div>
      </section>

      {/* Dynamic Plan Limits, Projects & Allowed Models Editor */}
      <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <h2 className="text-base font-extrabold text-fg">
          {pickLang(
            lang,
            "تنظیم سهمیه، تعداد پروژه، بیلد ابری APK و مدل‌های مجاز هر سطح",
            "ضبط الحصص وعدد المشاريع وبناء APK السحابي والنماذج المسموحة لكل باقة",
            "Configure Quotas, Project Caps, Cloud APK Builds & Allowed Models",
          )}
        </h2>
        <p className="mt-1 text-xs text-muted">
          {pickLang(
            lang,
            "تغییرات ذخیره شده بلافاصله در صفحه تعرفه‌ها، درگاه زرین‌پال/Stripe، خرید رمزارز و محدودیت‌های مصرف اعمال می‌شوند (رایگان، پلاس، حرفه‌ای، مکس).",
            "تُطبَّق التغييرات المحفوظة فوراً على صفحة الباقات وبوابات زرين‌بال/Stripe والدفع الرقمي وحدود الاستهلاك (مجاني، بلس، احترافي، ماكس).",
            "Saved changes immediately update the pricing page, Zarinpal/Stripe checkouts, crypto orders, and runtime quotas (Free, Plus, Pro, Max).",
          )}
        </p>

        <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {(["free", "plus", "pro", "max"] as const).map((planId) => {
            const p = plans[planId];
            const planDisplayName = localizedPlanMeta(planId, lang, p.name).name;
            return (
              <div key={planId} className="flex flex-col justify-between gap-4 rounded-2xl border border-line bg-surface-2 p-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-black text-fg">
                      {pickLang(
                        lang,
                        `طرح ${planDisplayName}`,
                        `باقة ${planDisplayName}`,
                        `${planDisplayName} Plan`,
                      )}
                    </span>
                    <span className="badge badge-brand" dir="ltr">
                      {planId.toUpperCase()}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <label className="flex flex-col gap-1">
                      <span className="text-muted">
                        {pickLang(lang, "سهمیه ۵ ساعته", "حصة ٥ ساعات", "5-Hour Quota")}
                      </span>
                      <input
                        type="number"
                        className="input !py-1 text-xs"
                        value={p.windowTokens}
                        onChange={(e) =>
                          setPlans((prev) => ({
                            ...prev,
                            [planId]: { ...prev[planId], windowTokens: Number(e.target.value) || 10_000 },
                          }))
                        }
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-muted">
                        {pickLang(lang, "سهمیه هفتگی", "الحصة الأسبوعية", "Weekly Quota")}
                      </span>
                      <input
                        type="number"
                        className="input !py-1 text-xs"
                        value={p.weeklyTokens}
                        onChange={(e) =>
                          setPlans((prev) => ({
                            ...prev,
                            [planId]: { ...prev[planId], weeklyTokens: Number(e.target.value) || 10_000 },
                          }))
                        }
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-muted">
                        {pickLang(
                          lang,
                          "حداکثر پروژه (۰=نامحدود)",
                          "الحد الأقصى للمشاريع (٠=غير محدود)",
                          "Max Projects (0 = Unlimited)",
                        )}
                      </span>
                      <input
                        type="number"
                        min={0}
                        className="input !py-1 text-xs"
                        value={p.maxProjects ?? 0}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setPlans((prev) => ({
                            ...prev,
                            [planId]: { ...prev[planId], maxProjects: v > 0 ? v : null },
                          }));
                        }}
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-muted">
                        {pickLang(lang, "بیلد ابری APK ماهانه", "بناء APK السحابي الشهري", "Monthly Cloud APK Builds")}
                      </span>
                      <input
                        type="number"
                        min={0}
                        className="input !py-1 text-xs"
                        value={p.monthlyCloudApkBuilds ?? 0}
                        onChange={(e) => {
                          const v = Math.max(0, Math.floor(Number(e.target.value) || 0));
                          setPlans((prev) => ({
                            ...prev,
                            [planId]: { ...prev[planId], monthlyCloudApkBuilds: v },
                          }));
                        }}
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-muted">
                        {pickLang(lang, "قیمت تومانی", "السعر بالتومان", "Price (Toman)")}
                      </span>
                      <input
                        type="number"
                        min={0}
                        className="input !py-1 text-xs"
                        value={p.priceToman}
                        onChange={(e) =>
                          setPlans((prev) => ({
                            ...prev,
                            [planId]: { ...prev[planId], priceToman: Math.max(0, Number(e.target.value) || 0) },
                          }))
                        }
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-muted">
                        {pickLang(lang, "قیمت دلاری (USD)", "السعر بالدولار (USD)", "Price (USD)")}
                      </span>
                      <input
                        type="number"
                        min={0}
                        className="input !py-1 text-xs"
                        value={p.priceUsd}
                        onChange={(e) =>
                          setPlans((prev) => ({
                            ...prev,
                            [planId]: { ...prev[planId], priceUsd: Math.max(0, Number(e.target.value) || 0) },
                          }))
                        }
                      />
                    </label>
                  </div>

                  <div>
                    <span className="mb-1.5 block text-[11px] font-bold text-muted">
                      {pickLang(lang, "مدل‌های قابل دسترسی:", "النماذج المتاحة:", "Allowed Models:")}
                    </span>
                    <div className="flex flex-wrap gap-1.5" dir="ltr">
                      {ALL_SELECTABLE_MODELS.map((model) => {
                        const active = p.allowedModels.includes(model);
                        return (
                          <button
                            key={model}
                            type="button"
                            onClick={() => toggleModel(planId, model)}
                            className={`rounded-md border px-2 py-0.5 font-mono text-[10px] transition ${
                              active
                                ? "border-primary bg-primary-soft font-bold text-primary-soft-fg"
                                : "border-line bg-surface text-muted hover:text-fg"
                            }`}
                          >
                            {active ? "✓ " : "+ "}
                            {model}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  className="btn-primary btn-sm w-full"
                  disabled={saving}
                  onClick={() => void savePlan(planId, p)}
                >
                  {pickLang(
                    lang,
                    `ذخیره تنظیمات طرح ${planDisplayName}`,
                    `حفظ إعدادات باقة ${planDisplayName}`,
                    `Save ${planDisplayName} Plan`,
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
