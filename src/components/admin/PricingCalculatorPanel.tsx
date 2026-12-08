"use client";

import { useMemo, useState } from "react";
import {
  calculateRecommendedPrices,
  type DynamicPlanConfig,
  type PlatformConfig,
} from "@/lib/platform/shared";
import type { PlanId } from "@/lib/db/schema";
import { Icon } from "@/components/ui/Icon";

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
      setNotice({ ok: false, text: "سهمیه هفتگی نمی‌تواند از سهمیه ۵ ساعته کمتر باشد." });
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
      if (!res.ok) throw new Error(json.error ?? "ذخیره طرح ناموفق بود.");
      if (json.config) setPlans(json.config.plans);
      setNotice({ ok: true, text: `تنظیمات طرح «${draft.name}» با موفقیت ذخیره شد.` });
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
        if (!res.ok) throw new Error("اعمال نرخ طرح ناموفق بود.");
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
      setNotice({ ok: true, text: "نرخ‌های محاسبه‌شده برای طرح‌های پلاس، حرفه‌ای، مکس و خرید توکن اضافی اعمال شد." });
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
            <span className="eyebrow">PRICING & PROFIT MARGIN CALCULATOR</span>
            <h2 className="mt-1 text-base font-extrabold text-fg">
              ماشین‌حساب نرخ طرح‌های پلاس، حرفه‌ای و توکن اضافی
            </h2>
            <p className="mt-1 text-xs text-muted">
              هزینه‌های ثابت، هزینه API مدل‌ها و درصد سود هدف را وارد کنید تا قیمت بهینه طرح‌ها و بسته‌های توکن اضافی محاسبه شود.
            </p>
          </div>
          <button type="button" className="btn-primary btn-sm" disabled={saving} onClick={() => void applyCalculatedPrices()}>
            <Icon name="check" size={14} />
            اعمال نرخ‌های محاسبه‌شده روی پلتفرم
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-1 text-xs font-semibold text-fg-2">
            هزینه ثابت ماهانه سرور و تیم (تومان)
            <input type="number" className="input !py-1.5 text-xs" value={fixedMonthlyCostToman} onChange={(e) => setFixedMonthlyCostToman(Number(e.target.value) || 0)} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-fg-2">
            تعداد مشترک پولی هدف
            <input type="number" min={1} className="input !py-1.5 text-xs" value={expectedPayingUsers} onChange={(e) => setExpectedPayingUsers(Number(e.target.value) || 1)} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-fg-2">
            میانگین هزینه AI هر ۱ میلیون توکن (تومان)
            <input type="number" className="input !py-1.5 text-xs" value={aiCostPerMillionToman} onChange={(e) => setAiCostPerMillionToman(Number(e.target.value) || 0)} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-fg-2">
            نرخ دلار (تومان)
            <input type="number" className="input !py-1.5 text-xs" value={usdToToman} onChange={(e) => setUsdToToman(Number(e.target.value) || 10000)} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-fg-2">
            حاشیه سود هدف (٪)
            <input type="number" min={5} max={300} className="input !py-1.5 text-xs" value={targetProfitMarginPct} onChange={(e) => setTargetProfitMarginPct(Number(e.target.value) || 20)} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-fg-2">
            مصرف ماهانه میانگین پلاس (توکن)
            <input type="number" className="input !py-1.5 text-xs" value={plusAvgTokens} onChange={(e) => setPlusAvgTokens(Number(e.target.value) || 100000)} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-fg-2">
            مصرف ماهانه میانگین حرفه‌ای (توکن)
            <input type="number" className="input !py-1.5 text-xs" value={proAvgTokens} onChange={(e) => setProAvgTokens(Number(e.target.value) || 500000)} />
          </label>
          <div className="rounded-xl border border-line bg-surface-2 p-3 text-xs">
            <div className="text-muted">نرخ فعلی هر ۱۰۰ هزار توکن اضافی:</div>
            <div className="mt-1 font-black text-fg">
              {extraPricing.tomanPer100k.toLocaleString("fa-IR")} تومان / ${extraPricing.usdPer100k}
            </div>
          </div>
        </div>

        {/* Calculated Output Cards */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-primary-line bg-primary-soft/40 p-4">
            <div className="text-xs font-bold text-primary-soft-fg">پیشنهاد قیمت طرح پلاس</div>
            <div className="mt-1 text-xl font-black text-fg">{recommended.plusToman.toLocaleString("fa-IR")} تومان</div>
            <div className="text-xs text-muted" dir="ltr">~ ${recommended.plusUsd} / month</div>
          </div>
          <div className="rounded-xl border border-primary-line bg-primary-soft/40 p-4">
            <div className="text-xs font-bold text-primary-soft-fg">پیشنهاد قیمت طرح حرفه‌ای (Pro)</div>
            <div className="mt-1 text-xl font-black text-fg">{recommended.proToman.toLocaleString("fa-IR")} تومان</div>
            <div className="text-xs text-muted" dir="ltr">~ ${recommended.proUsd} / month</div>
          </div>
          <div className="rounded-xl border border-primary-line bg-primary-soft/40 p-4">
            <div className="text-xs font-bold text-primary-soft-fg">پیشنهاد قیمت طرح مکس (Max)</div>
            <div className="mt-1 text-xl font-black text-fg">{recommended.maxToman.toLocaleString("fa-IR")} تومان</div>
            <div className="text-xs text-muted" dir="ltr">~ ${recommended.maxUsd} / month</div>
          </div>
          <div className="rounded-xl border border-success-line bg-success-soft/40 p-4">
            <div className="text-xs font-bold text-success-fg">پیشنهاد هر ۱۰۰ هزار توکن اضافی</div>
            <div className="mt-1 text-xl font-black text-fg">{recommended.extra100kToman.toLocaleString("fa-IR")} تومان</div>
            <div className="text-xs text-muted" dir="ltr">~ ${recommended.extra100kUsd} / 100K tokens</div>
          </div>
        </div>
      </section>

      {/* Dynamic Plan Limits, Projects & Allowed Models Editor */}
      <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <h2 className="text-base font-extrabold text-fg">تنظیم سهمیه، تعداد پروژه، بیلد ابری APK و مدل‌های مجاز هر سطح</h2>
        <p className="mt-1 text-xs text-muted">
          تغییرات ذخیره شده بلافاصله در صفحه تعرفه‌ها، درگاه زرین‌پال/Stripe، خرید رمزارز و محدودیت‌های مصرف اعمال می‌شوند (رایگان، پلاس، حرفه‌ای، مکس).
        </p>

        <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {(["free", "plus", "pro", "max"] as const).map((planId) => {
            const p = plans[planId];
            return (
              <div key={planId} className="flex flex-col justify-between gap-4 rounded-2xl border border-line bg-surface-2 p-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-black text-fg">طرح {p.name}</span>
                    <span className="badge badge-brand" dir="ltr">{planId.toUpperCase()}</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <label className="flex flex-col gap-1">
                      <span className="text-muted">سهمیه ۵ ساعته</span>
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
                      <span className="text-muted">سهمیه هفتگی</span>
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
                      <span className="text-muted">حداکثر پروژه (۰=نامحدود)</span>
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
                      <span className="text-muted">بیلد ابری APK ماهانه</span>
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
                      <span className="text-muted">قیمت تومانی</span>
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
                      <span className="text-muted">قیمت دلاری (USD)</span>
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
                    <span className="mb-1.5 block text-[11px] font-bold text-muted">مدل‌های قابل دسترسی:</span>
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
                  ذخیره تنظیمات طرح {p.name}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
