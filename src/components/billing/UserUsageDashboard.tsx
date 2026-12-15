"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { Icon } from "@/components/ui/Icon";
import { formatDisplayMoney, type DisplayCurrency } from "@/lib/billing/currency";
import type { UsageWindowDays, UserUsageDashboardData } from "@/lib/billing/usage-dashboard";
import { formatLocalizedDateTime, formatLocalizedNumber, formatLocalizedTokens, pickLang } from "@/lib/i18n";

export function UserUsageDashboard({
  initialData,
  currency,
  usdToTomanRate,
}: {
  initialData: UserUsageDashboardData;
  currency: DisplayCurrency;
  usdToTomanRate: number | null;
}) {
  const { lang } = useLanguage();
  const [data, setData] = useState<UserUsageDashboardData>(initialData);
  const [loading, setLoading] = useState(false);

  async function switchDays(nextDays: UsageWindowDays) {
    if (nextDays === data.days || loading) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/account/usage?days=${nextDays}`, { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as { usage?: UserUsageDashboardData };
        if (json.usage) setData(json.usage);
      }
    } finally {
      setLoading(false);
    }
  }

  const maxDailyCost = Math.max(1, ...data.daily.map((d) => d.costToman));
  const totalTokens = data.totalInputTokens + data.totalOutputTokens;

  return (
    <section className="flex flex-col gap-5 rounded-2xl border border-line bg-surface p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-extrabold text-fg">
            <Icon name="activity" size={17} className="text-primary" />
            {pickLang(lang, "داشبورد مصرف و هزینهٔ هوش مصنوعی", "لوحة الاستهلاك والتكلفة", "AI Usage & Cost Dashboard")}
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            {pickLang(
              lang,
              "روند روزانه، تفکیک مدل و پروژه، و خروجی CSV از ریز تماس‌ها",
              "الاتجاه اليومي وتفصيل النماذج والمشاريع وتصدير CSV",
              "Daily spend trend, per-model & per-project breakdown, and CSV export",
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="segmented" role="group" aria-label={pickLang(lang, "بازه زمانی", "الفترة الزمنية", "Time window")}>
            {([7, 14, 30] as const).map((d) => (
              <button
                key={d}
                type="button"
                disabled={loading}
                aria-pressed={data.days === d}
                onClick={() => void switchDays(d)}
              >
                {formatLocalizedNumber(d, lang)} {pickLang(lang, "روز", "يوم", "d")}
              </button>
            ))}
          </div>
          <a
            href={`/api/account/usage?days=${data.days}&format=csv`}
            className="btn-secondary btn-sm"
          >
            <Icon name="download" size={13} />
            {pickLang(lang, "خروجی CSV", "تصدير CSV", "Export CSV")}
          </a>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-line bg-surface-2 p-3.5">
          <div className="text-[11px] font-semibold text-muted">
            {pickLang(lang, "هزینهٔ کل دوره", "إجمالي التكلفة", "Total period cost")}
          </div>
          <div className="mt-1 text-lg font-black text-primary">
            {formatDisplayMoney(data.totalCostToman, currency, usdToTomanRate, lang)}
          </div>
        </div>
        <div className="rounded-xl border border-line bg-surface-2 p-3.5">
          <div className="text-[11px] font-semibold text-muted">
            {pickLang(lang, "تعداد تماس‌های AI", "عدد طلبات AI", "Total AI calls")}
          </div>
          <div className="mt-1 text-lg font-black text-fg">
            {formatLocalizedNumber(data.totalCalls, lang)}
          </div>
        </div>
        <div className="rounded-xl border border-line bg-surface-2 p-3.5">
          <div className="text-[11px] font-semibold text-muted">
            {pickLang(lang, "مجموع توکن مصرفی", "إجمالي الرموز", "Total tokens")}
          </div>
          <div className="mt-1 text-lg font-black text-fg">
            {formatLocalizedTokens(totalTokens, lang)}
          </div>
        </div>
      </div>

      {/* Daily Spend Bar Chart */}
      <div className="rounded-xl border border-line bg-surface-2/60 p-4">
        <div className="mb-3 flex items-center justify-between text-xs font-bold text-fg">
          <span>{pickLang(lang, "نمودار هزینهٔ روزانه", "مخطط التكلفة اليومية", "Daily spend trend")}</span>
          <span className="text-[11px] font-normal text-muted">
            {pickLang(lang, "اوج روزانه:", "الذروة اليومية:", "Daily peak:")}{" "}
            {formatDisplayMoney(maxDailyCost === 1 && data.totalCostToman === 0 ? 0 : maxDailyCost, currency, usdToTomanRate, lang)}
          </span>
        </div>
        <div className="flex h-28 items-end gap-1" dir="ltr">
          {data.daily.map((point) => {
            const pct = point.costToman > 0 ? Math.max(8, Math.round((point.costToman / maxDailyCost) * 100)) : 2;
            return (
              <div
                key={point.date}
                title={`${point.date}: ${formatDisplayMoney(point.costToman, currency, usdToTomanRate, lang)} (${point.calls} calls)`}
                className="group relative flex h-full flex-1 items-end"
              >
                <div
                  className={`w-full rounded-t transition-all ${
                    point.costToman > 0 ? "bg-primary/80 group-hover:bg-primary" : "bg-line/70"
                  }`}
                  style={{ height: `${pct}%` }}
                />
              </div>
            );
          })}
        </div>
        <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-muted" dir="ltr">
          <span>{data.daily[0]?.date ?? ""}</span>
          <span>{data.daily[data.daily.length - 1]?.date ?? ""}</span>
        </div>
      </div>

      {/* Per-Model & Per-Project Breakdown */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-line bg-surface-2/60 p-4">
          <h3 className="mb-2.5 text-xs font-extrabold text-fg">
            {pickLang(lang, "تفکیک هزینه بر اساس مدل", "التكلفة حسب النموذج", "Cost by model")}
          </h3>
          {data.byModel.length === 0 ? (
            <p className="text-xs text-muted">
              {pickLang(lang, "در این بازه مصرفی ثبت نشده است.", "لا يوجد استهلاك مسجّل في هذه الفترة.", "No usage recorded in this period.")}
            </p>
          ) : (
            <ul className="space-y-2 text-xs">
              {data.byModel.map((m) => (
                <li key={m.model} className="flex items-center justify-between gap-2 rounded-lg bg-surface px-3 py-2">
                  <div className="min-w-0">
                    <div className="truncate font-mono font-bold text-fg" dir="ltr">{m.model}</div>
                    <div className="text-[10px] text-muted">
                      {formatLocalizedNumber(m.calls, lang)} {pickLang(lang, "تماس", "طلبات", "calls")} ·{" "}
                      {formatLocalizedTokens(m.inputTokens + m.outputTokens, lang)}
                    </div>
                  </div>
                  <strong className="shrink-0 text-primary">
                    {formatDisplayMoney(m.costToman, currency, usdToTomanRate, lang)}
                  </strong>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-line bg-surface-2/60 p-4">
          <h3 className="mb-2.5 text-xs font-extrabold text-fg">
            {pickLang(lang, "تفکیک هزینه بر اساس پروژه", "التكلفة حسب المشروع", "Cost by project")}
          </h3>
          {data.byProject.length === 0 ? (
            <p className="text-xs text-muted">
              {pickLang(lang, "در این بازه مصرفی ثبت نشده است.", "لا يوجد استهلاك مسجّل في هذه الفترة.", "No usage recorded in this period.")}
            </p>
          ) : (
            <ul className="space-y-2 text-xs">
              {data.byProject.map((p) => (
                <li key={p.projectId ?? p.projectName} className="flex items-center justify-between gap-2 rounded-lg bg-surface px-3 py-2">
                  <div className="min-w-0">
                    <div className="truncate font-bold text-fg">{p.projectName}</div>
                    <div className="text-[10px] text-muted">
                      {formatLocalizedNumber(p.calls, lang)} {pickLang(lang, "تماس", "طلبات", "calls")} ·{" "}
                      {formatLocalizedTokens(p.tokens, lang)}
                    </div>
                  </div>
                  <strong className="shrink-0 text-primary">
                    {formatDisplayMoney(p.costToman, currency, usdToTomanRate, lang)}
                  </strong>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Recent AI Calls Feed */}
      {data.recentCalls.length > 0 && (
        <div className="rounded-xl border border-line bg-surface-2/60 p-4">
          <h3 className="mb-2.5 text-xs font-extrabold text-fg">
            {pickLang(lang, "ریز آخرین تماس‌های هوش مصنوعی", "سجل أحدث طلبات الذكاء الاصطناعي", "Recent AI calls")}
          </h3>
          <div className="max-h-64 space-y-1.5 overflow-y-auto scroll-thin text-xs">
            {data.recentCalls.slice(0, 15).map((call) => (
              <div key={call.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface px-3 py-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono font-bold text-fg" dir="ltr">{call.model}</span>
                    {call.projectName && <span className="text-[11px] text-muted">· {call.projectName}</span>}
                    <span className={`badge !py-0 !text-[10px] ${call.walletFunded ? "badge-brand" : ""}`}>
                      {call.walletFunded
                        ? pickLang(lang, "کیف پول", "المحفظة", "Wallet")
                        : pickLang(lang, "سهمیه طرح", "حصة الباقة", "Plan")}
                    </span>
                  </div>
                  <div className="text-[10px] text-muted">
                    {formatLocalizedDateTime(call.createdAt, lang)} ·{" "}
                    {formatLocalizedTokens(call.inputTokens + call.outputTokens, lang)}
                  </div>
                </div>
                <strong className="shrink-0 text-fg">
                  {formatDisplayMoney(call.costToman, currency, usdToTomanRate, lang)}
                </strong>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
