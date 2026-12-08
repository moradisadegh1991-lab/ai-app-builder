"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import {
  formatLocalizedNumber,
  formatLocalizedToman,
  localeOf,
  pickLang,
  type AppLanguage,
} from "@/lib/i18n";
import type { ProjectAnalyticsSummary } from "@/lib/project-analytics";
import type { ProjectView } from "@/lib/projects";
import { api } from "../api";
import { Icon } from "../ui/Icon";

function eventMeta(eventType: string, lang: AppLanguage): { label: string; badge: string } {
  switch (eventType) {
    case "order":
      return {
        label: pickLang(lang, "ثبت سفارش / رزرو", "طلب / حجز", "Order / Booking"),
        badge: "badge badge-success !py-0 !text-[10px]",
      };
    case "form_submit":
      return {
        label: pickLang(lang, "ثبت فرم", "إرسال نموذج", "Form Submit"),
        badge: "badge badge-brand !py-0 !text-[10px]",
      };
    case "cta_click":
      return {
        label: pickLang(lang, "کلیک اقدام", "نقر زر إجراء", "CTA Click"),
        badge: "badge badge-info !py-0 !text-[10px]",
      };
    default:
      return {
        label: pickLang(lang, "بازدید صفحه", "زيارة صفحة", "Pageview"),
        badge: "badge !py-0 !text-[10px]",
      };
  }
}

function formatDayShort(isoDate: string, lang: AppLanguage): string {
  try {
    return new Date(`${isoDate}T12:00:00Z`).toLocaleDateString(localeOf(lang), {
      month: "numeric",
      day: "numeric",
    });
  } catch {
    return isoDate.slice(5);
  }
}

function formatEventTime(iso: string, lang: AppLanguage): string {
  try {
    return new Date(iso).toLocaleString(localeOf(lang), {
      timeZone: lang === "fa" ? "Asia/Tehran" : "UTC",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

/**
 * Built-in Privacy-First Project Analytics Card (P3-3):
 * Displays live views, unique visitors, form submissions, orders/revenue, conversion rate,
 * a daily trend bar chart, and recent conversions feed for published projects.
 */
export function ProjectAnalyticsCard({
  project,
}: {
  project: ProjectView;
}) {
  const { lang } = useLanguage();
  const initial = project.analytics ?? null;
  const [data, setData] = useState<ProjectAnalyticsSummary | null>(initial);
  const [days, setDays] = useState<7 | 14 | 30>((initial?.periodDays as 7 | 14 | 30) ?? 14);
  const [loading, setLoading] = useState(false);

  const summary = data ?? initial;
  if (!summary) return null;

  async function refresh(nextDays: 7 | 14 | 30 = days) {
    setLoading(true);
    setDays(nextDays);
    try {
      const res = await api<{ analytics: ProjectAnalyticsSummary }>(
        `/api/projects/${project.id}/analytics?days=${nextDays}`,
      );
      setData(res.analytics);
    } catch {
      // keep existing snapshot
    } finally {
      setLoading(false);
    }
  }

  const maxDaily = Math.max(
    1,
    ...summary.daily.map((point) => point.pageviews + point.formSubmits + point.orders),
  );
  const conversions = summary.recentEvents.filter((e) => e.eventType !== "pageview");
  const feed = conversions.length > 0 ? conversions.slice(0, 8) : summary.recentEvents.slice(0, 6);

  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-xs sm:p-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-info-soft text-info-fg">
            <Icon name="activity" size={18} />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-extrabold text-fg">
                {pickLang(
                  lang,
                  "آنالیتیکس داخلی پروژه (بازدید، فرم و سفارش)",
                  "تحليلات المشروع المدمجة (الزيارات والنماذج والطلبات)",
                  "Built-in Project Analytics (Views, Forms & Orders)",
                )}
              </h4>
              <span className="badge !py-0 !text-[10px]">
                {pickLang(lang, "بدون کوکی · خودکار", "بلا كوكيز · تلقائي", "Cookieless · Automatic")}
              </span>
            </div>
            <p className="mt-1 text-xs leading-6 text-muted">
              {pickLang(
                lang,
                "آمار زندهٔ بازدیدکنندگان، فرم‌های ارسالی و سفارش‌های ثبت‌شده روی ساب‌دامین رایگان و دامنهٔ اختصاصی شما.",
                "إحصاءات فورية للزوار والنماذج المرسلة والطلبات المسجّلة عبر نطاقك الفرعي المجاني ونطاقك المخصص.",
                "Live visitor counts, form submissions, and orders tracked across your free subdomain and custom domains.",
              )}
            </p>
          </div>
        </div>

        {/* Period switcher + refresh */}
        <div className="flex items-center gap-1.5">
          {([7, 14, 30] as const).map((windowDays) => (
            <button
              key={windowDays}
              type="button"
              disabled={loading}
              onClick={() => void refresh(windowDays)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                days === windowDays
                  ? "bg-primary text-primary-fg"
                  : "border border-line bg-surface-2 text-fg-2 hover:bg-surface-3"
              }`}
            >
              {pickLang(
                lang,
                `${formatLocalizedNumber(windowDays, lang)} روز`,
                `${formatLocalizedNumber(windowDays, lang)} يوم`,
                `${formatLocalizedNumber(windowDays, lang)}d`,
              )}
            </button>
          ))}
          <button
            type="button"
            disabled={loading}
            onClick={() => void refresh(days)}
            className="btn-secondary btn-sm !min-h-7 !px-2 text-xs"
            aria-label={pickLang(lang, "به‌روزرسانی آمار", "تحديث الإحصاءات", "Refresh analytics")}
          >
            <Icon name="refresh" size={13} className={loading ? "animate-spin" : undefined} />
          </button>
        </div>
      </div>

      {/* 4 KPI Stat Cards */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-line bg-surface-2 p-3.5">
          <div className="text-[11px] font-semibold text-muted">
            {pickLang(
              lang,
              `بازدید (${formatLocalizedNumber(days, lang)} روز اخیر)`,
              `الزيارات (آخر ${formatLocalizedNumber(days, lang)} يوم)`,
              `Pageviews (Last ${formatLocalizedNumber(days, lang)}d)`,
            )}
          </div>
          <div className="mt-1 text-2xl font-black text-fg">
            {formatLocalizedNumber(summary.totals.pageviews, lang)}
          </div>
          <div className="mt-1 text-[11px] text-muted">
            {pickLang(
              lang,
              `${formatLocalizedNumber(summary.totals.uniqueVisitors, lang)} بازدیدکنندهٔ یکتا · کل: ${formatLocalizedNumber(summary.totals.allTimeViews, lang)}`,
              `${formatLocalizedNumber(summary.totals.uniqueVisitors, lang)} زائر فريد · الإجمالي: ${formatLocalizedNumber(summary.totals.allTimeViews, lang)}`,
              `${formatLocalizedNumber(summary.totals.uniqueVisitors, lang)} unique · All-time: ${formatLocalizedNumber(summary.totals.allTimeViews, lang)}`,
            )}
          </div>
        </div>

        <div className="rounded-xl border border-line bg-surface-2 p-3.5">
          <div className="text-[11px] font-semibold text-muted">
            {pickLang(lang, "ثبت فرم‌ها و پیام‌ها", "النماذج والرسائل المرسلة", "Form Submissions & Leads")}
          </div>
          <div className="mt-1 text-2xl font-black text-primary">
            {formatLocalizedNumber(summary.totals.formSubmits, lang)}
          </div>
          <div className="mt-1 text-[11px] text-muted">
            {pickLang(lang, "ثبت خودکار از فرم‌های سایت", "تُسجَّل تلقائياً من نماذج الموقع", "Auto-captured from site forms")}
          </div>
        </div>

        <div className="rounded-xl border border-line bg-surface-2 p-3.5">
          <div className="text-[11px] font-semibold text-muted">
            {pickLang(lang, "سفارش‌ها و رزروها", "الطلبات والحجوزات", "Orders & Bookings")}
          </div>
          <div className="mt-1 text-2xl font-black text-success-fg">
            {formatLocalizedNumber(summary.totals.orders, lang)}
          </div>
          <div className="mt-1 text-[11px] text-muted">
            {summary.totals.totalRevenueToman > 0
              ? pickLang(
                  lang,
                  `مجموع: ${formatLocalizedToman(summary.totals.totalRevenueToman, lang)}`,
                  `الإجمالي: ${formatLocalizedToman(summary.totals.totalRevenueToman, lang)}`,
                  `Total: ${formatLocalizedToman(summary.totals.totalRevenueToman, lang)}`,
                )
              : pickLang(lang, "ثبت خودکار سفارش و نوبت", "تُسجَّل تلقائياً للطلبات والمواعيد", "Auto-tracked orders & bookings")}
          </div>
        </div>

        <div className="rounded-xl border border-line bg-surface-2 p-3.5">
          <div className="text-[11px] font-semibold text-muted">
            {pickLang(lang, "نرخ تبدیل (فرم + سفارش)", "معدل التحويل (النماذج + الطلبات)", "Conversion Rate (Forms + Orders)")}
          </div>
          <div className="mt-1 text-2xl font-black text-fg">
            {formatLocalizedNumber(summary.totals.conversionRatePct, lang)}
            {pickLang(lang, "٪", "٪", "%")}
          </div>
          <div className="mt-1 text-[11px] text-muted">
            {pickLang(lang, "نسبت تبدیل به کل بازدید", "نسبة التحويل إلى إجمالي الزيارات", "Conversions per total pageviews")}
          </div>
        </div>
      </div>

      {/* Daily Trend Bar Chart */}
      <div className="mt-4 rounded-xl border border-line bg-surface-2 p-3.5">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-fg">
            {pickLang(lang, "روند روزانهٔ بازدید و تبدیل‌ها", "الاتجاه اليومي للزيارات والتحويلات", "Daily Views & Conversions Trend")}
          </span>
          <div className="flex items-center gap-3 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block size-2.5 rounded-sm bg-primary/70" />
              {pickLang(lang, "بازدید", "زيارات", "Views")}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block size-2.5 rounded-sm bg-success" />
              {pickLang(lang, "فرم و سفارش", "نماذج وطلبات", "Forms & Orders")}
            </span>
          </div>
        </div>

        <div
          className="flex h-28 items-end gap-1 pt-2"
          dir="ltr"
          aria-label={pickLang(lang, "نمودار روند روزانه", "مخطط الاتجاه اليومي", "Daily trend bar chart")}
        >
          {summary.daily.map((point) => {
            const viewHeight = Math.round((point.pageviews / maxDaily) * 100);
            const convTotal = point.formSubmits + point.orders;
            const convHeight = Math.round((convTotal / maxDaily) * 100);
            return (
              <div
                key={point.date}
                className="group relative flex h-full flex-1 flex-col items-center justify-end gap-0.5"
                title={pickLang(
                  lang,
                  `${formatDayShort(point.date, lang)}: ${formatLocalizedNumber(point.pageviews, lang)} بازدید · ${formatLocalizedNumber(point.formSubmits, lang)} فرم · ${formatLocalizedNumber(point.orders, lang)} سفارش`,
                  `${formatDayShort(point.date, lang)}: ${formatLocalizedNumber(point.pageviews, lang)} زيارة · ${formatLocalizedNumber(point.formSubmits, lang)} نموذج · ${formatLocalizedNumber(point.orders, lang)} طلب`,
                  `${formatDayShort(point.date, lang)}: ${formatLocalizedNumber(point.pageviews, lang)} views · ${formatLocalizedNumber(point.formSubmits, lang)} forms · ${formatLocalizedNumber(point.orders, lang)} orders`,
                )}
              >
                <div className="flex h-full w-full items-end justify-center gap-0.5">
                  <div
                    className="w-full max-w-3 rounded-t bg-primary/70 transition-all group-hover:bg-primary"
                    style={{ height: `${Math.max(point.pageviews > 0 ? 8 : 2, viewHeight)}%` }}
                  />
                  {convTotal > 0 && (
                    <div
                      className="w-full max-w-2 rounded-t bg-success transition-all"
                      style={{ height: `${Math.max(10, convHeight)}%` }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-1.5 flex items-center justify-between text-[10px] text-muted" dir="ltr">
          <span>{summary.daily[0] ? formatDayShort(summary.daily[0].date, lang) : ""}</span>
          <span>
            {summary.daily[summary.daily.length - 1]
              ? formatDayShort(summary.daily[summary.daily.length - 1]!.date, lang)
              : ""}
          </span>
        </div>
      </div>

      {/* Recent Events / Conversions Feed */}
      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between">
          <h5 className="text-xs font-bold text-fg">
            {conversions.length > 0
              ? pickLang(lang, "آخرین فرم‌ها و سفارش‌های ثبت‌شده", "أحدث النماذج والطلبات المسجّلة", "Recent Forms & Orders")
              : pickLang(lang, "آخرین فعالیت‌های ثبت‌شده", "أحدث الأنشطة المسجّلة", "Recent Activity")}
          </h5>
          {summary.topPaths.length > 0 && (
            <span className="text-[11px] text-muted">
              {pickLang(lang, "پربازدیدترین مسیر:", "أكثر مسار زيارةً:", "Top path:")}{" "}
              <span className="ltr font-mono text-fg-2">{summary.topPaths[0]!.path}</span>
            </span>
          )}
        </div>

        {feed.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line bg-surface-2 px-4 py-4 text-center text-xs text-muted">
            {pickLang(
              lang,
              "هنوز رویدادی در این بازه ثبت نشده است. به‌محض بازدید یا ثبت فرم و سفارش روی لینک منتشرشده، آمار لحظه‌ای اینجا نمایش داده می‌شود.",
              "لم تُسجَّل أي أحداث في هذه الفترة بعد. فور زيارة الموقع المنشور أو إرسال نموذج أو طلب، ستظهر الإحصاءات المباشرة هنا.",
              "No events recorded in this period yet. Live stats will appear here as soon as visitors browse or submit forms on your published link.",
            )}
          </div>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface-2">
            {feed.map((ev) => {
              const meta = eventMeta(ev.eventType, lang);
              return (
                <li key={ev.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className={meta.badge}>{meta.label}</span>
                    <span className="truncate font-semibold text-fg">
                      {ev.label || ev.path}
                    </span>
                    {ev.host && (
                      <span className="ltr text-[10px] text-muted">({ev.host})</span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2.5 text-[11px] text-muted">
                    {ev.amountToman ? (
                      <span className="font-bold text-success-fg">
                        {formatLocalizedToman(ev.amountToman, lang)}
                      </span>
                    ) : null}
                    <span>{formatEventTime(ev.createdAt, lang)}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
