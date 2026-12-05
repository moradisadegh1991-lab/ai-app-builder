"use client";

import { useState } from "react";
import type { ProjectAnalyticsSummary } from "@/lib/project-analytics";
import type { ProjectView } from "@/lib/projects";
import { api } from "../api";
import { Icon } from "../ui/Icon";

const EVENT_META: Record<
  string,
  { label: string; badge: string }
> = {
  order: { label: "ثبت سفارش / رزرو", badge: "badge badge-success !py-0 !text-[10px]" },
  form_submit: { label: "ثبت فرم", badge: "badge badge-brand !py-0 !text-[10px]" },
  cta_click: { label: "کلیک اقدام", badge: "badge badge-info !py-0 !text-[10px]" },
  pageview: { label: "بازدید صفحه", badge: "badge !py-0 !text-[10px]" },
};

function formatDayShort(isoDate: string): string {
  try {
    return new Date(`${isoDate}T12:00:00Z`).toLocaleDateString("fa-IR", {
      month: "numeric",
      day: "numeric",
    });
  } catch {
    return isoDate.slice(5);
  }
}

function formatEventTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("fa-IR", {
      timeZone: "Asia/Tehran",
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
                آنالیتیکس داخلی پروژه (بازدید، فرم و سفارش)
              </h4>
              <span className="badge !py-0 !text-[10px]">بدون کوکی · خودکار</span>
            </div>
            <p className="mt-1 text-xs leading-6 text-muted">
              آمار زندهٔ بازدیدکنندگان، فرم‌های ارسالی و سفارش‌های ثبت‌شده روی ساب‌دامین رایگان و دامنهٔ اختصاصی شما.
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
              {windowDays.toLocaleString("fa-IR")} روز
            </button>
          ))}
          <button
            type="button"
            disabled={loading}
            onClick={() => void refresh(days)}
            className="btn-secondary btn-sm !min-h-7 !px-2 text-xs"
            aria-label="به‌روزرسانی آمار"
          >
            <Icon name="refresh" size={13} className={loading ? "animate-spin" : undefined} />
          </button>
        </div>
      </div>

      {/* 4 KPI Stat Cards */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-line bg-surface-2 p-3.5">
          <div className="text-[11px] font-semibold text-muted">بازدید ({days.toLocaleString("fa-IR")} روز اخیر)</div>
          <div className="mt-1 text-2xl font-black text-fg">
            {summary.totals.pageviews.toLocaleString("fa-IR")}
          </div>
          <div className="mt-1 text-[11px] text-muted">
            {summary.totals.uniqueVisitors.toLocaleString("fa-IR")} بازدیدکنندهٔ یکتا · کل:{" "}
            {summary.totals.allTimeViews.toLocaleString("fa-IR")}
          </div>
        </div>

        <div className="rounded-xl border border-line bg-surface-2 p-3.5">
          <div className="text-[11px] font-semibold text-muted">ثبت فرم‌ها و پیام‌ها</div>
          <div className="mt-1 text-2xl font-black text-primary">
            {summary.totals.formSubmits.toLocaleString("fa-IR")}
          </div>
          <div className="mt-1 text-[11px] text-muted">ثبت خودکار از فرم‌های سایت</div>
        </div>

        <div className="rounded-xl border border-line bg-surface-2 p-3.5">
          <div className="text-[11px] font-semibold text-muted">سفارش‌ها و رزروها</div>
          <div className="mt-1 text-2xl font-black text-success-fg">
            {summary.totals.orders.toLocaleString("fa-IR")}
          </div>
          <div className="mt-1 text-[11px] text-muted">
            {summary.totals.totalRevenueToman > 0
              ? `مجموع: ${summary.totals.totalRevenueToman.toLocaleString("fa-IR")} تومان`
              : "ثبت خودکار سفارش و نوبت"}
          </div>
        </div>

        <div className="rounded-xl border border-line bg-surface-2 p-3.5">
          <div className="text-[11px] font-semibold text-muted">نرخ تبدیل (فرم + سفارش)</div>
          <div className="mt-1 text-2xl font-black text-fg">
            {summary.totals.conversionRatePct.toLocaleString("fa-IR")}٪
          </div>
          <div className="mt-1 text-[11px] text-muted">نسبت تبدیل به کل بازدید</div>
        </div>
      </div>

      {/* Daily Trend Bar Chart */}
      <div className="mt-4 rounded-xl border border-line bg-surface-2 p-3.5">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-fg">روند روزانهٔ بازدید و تبدیل‌ها</span>
          <div className="flex items-center gap-3 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block size-2.5 rounded-sm bg-primary/70" />
              بازدید
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block size-2.5 rounded-sm bg-success" />
              فرم و سفارش
            </span>
          </div>
        </div>

        <div className="flex h-28 items-end gap-1 pt-2" dir="ltr" aria-label="نمودار روند روزانه">
          {summary.daily.map((point) => {
            const viewHeight = Math.round((point.pageviews / maxDaily) * 100);
            const convTotal = point.formSubmits + point.orders;
            const convHeight = Math.round((convTotal / maxDaily) * 100);
            return (
              <div
                key={point.date}
                className="group relative flex h-full flex-1 flex-col items-center justify-end gap-0.5"
                title={`${formatDayShort(point.date)}: ${point.pageviews} بازدید · ${point.formSubmits} فرم · ${point.orders} سفارش`}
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
          <span>{summary.daily[0] ? formatDayShort(summary.daily[0].date) : ""}</span>
          <span>
            {summary.daily[summary.daily.length - 1]
              ? formatDayShort(summary.daily[summary.daily.length - 1]!.date)
              : ""}
          </span>
        </div>
      </div>

      {/* Recent Events / Conversions Feed */}
      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between">
          <h5 className="text-xs font-bold text-fg">
            {conversions.length > 0 ? "آخرین فرم‌ها و سفارش‌های ثبت‌شده" : "آخرین فعالیت‌های ثبت‌شده"}
          </h5>
          {summary.topPaths.length > 0 && (
            <span className="text-[11px] text-muted">
              پربازدیدترین مسیر: <span className="ltr font-mono text-fg-2">{summary.topPaths[0]!.path}</span>
            </span>
          )}
        </div>

        {feed.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line bg-surface-2 px-4 py-4 text-center text-xs text-muted">
            هنوز رویدادی در این بازه ثبت نشده است. به‌محض بازدید یا ثبت فرم و سفارش روی لینک منتشرشده، آمار لحظه‌ای اینجا نمایش داده می‌شود.
          </div>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface-2">
            {feed.map((ev) => {
              const meta = EVENT_META[ev.eventType] ?? EVENT_META.pageview!;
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
                        {ev.amountToman.toLocaleString("fa-IR")} تومان
                      </span>
                    ) : null}
                    <span>{formatEventTime(ev.createdAt)}</span>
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
