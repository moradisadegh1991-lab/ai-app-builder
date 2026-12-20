"use client";

import { useState } from "react";
import type { AffiliateDashboardSummary } from "@/growth/affiliate";
import type { AffiliateCommissionStatus } from "@/lib/db/schema";

const FA_NUM = new Intl.NumberFormat("fa-IR");

function formatTomanFa(amount: number): string {
  return `${FA_NUM.format(Math.max(0, Math.round(amount)))} تومان`;
}

function formatShamsiFa(iso: string): string {
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date(iso));
}

function statusBadge(status: AffiliateCommissionStatus): { label: string; className: string } {
  switch (status) {
    case "paid":
      return { label: "پرداخت‌شده", className: "border-emerald-400/30 bg-emerald-500/15 text-emerald-300" };
    case "approved":
      return { label: "تاییدشده", className: "border-sky-400/30 bg-sky-500/15 text-sky-300" };
    case "cancelled":
      return { label: "لغوشده", className: "border-rose-400/30 bg-rose-500/15 text-rose-300" };
    case "pending":
    default:
      return { label: "در انتظار تسویه", className: "border-amber-400/30 bg-amber-500/15 text-amber-300" };
  }
}

export function AffiliateDashboardClient({ summary }: { summary: AffiliateDashboardSummary }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(summary.referralUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div dir="rtl" className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <section className="rounded-3xl border border-white/10 bg-slate-900/75 p-6 text-start backdrop-blur-xl">
        <span className="inline-block rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
          برنامه همکاری در فروش • {FA_NUM.format(summary.commissionRatePercent)}٪ به مدت {FA_NUM.format(summary.attributionMonths)} ماه
        </span>
        <h1 className="mt-3 text-2xl font-extrabold text-white">داشبورد همکاری در فروش و معرفی کاربران</h1>
        <p className="mt-2 max-w-2xl text-sm leading-7 text-slate-300">
          با اشتراک‌گذاری لینک اختصاصی خود، از تمامی خریدهای اشتراک و شارژ اعتبار کاربران معرفی‌شده طی ۱۲ ماه اول، ۲۰ درصد پورسانت ریالی دریافت کنید.
        </p>

        <div className="mt-5 flex flex-col gap-3 rounded-2xl border border-white/10 bg-slate-950/80 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 text-start">
            <p className="text-xs text-slate-400">لینک اختصاصی معرفی شما (کد: {summary.referralCode})</p>
            <p dir="ltr" className="mt-1 truncate font-mono text-sm text-emerald-300 text-end sm:text-start">
              {summary.referralUrl}
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="shrink-0 rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-400"
          >
            {copied ? "لینک کپی شد" : "کپی لینک معرفی"}
          </button>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-white/10 bg-slate-900/75 p-5 text-start">
          <p className="text-xs text-slate-400">تعداد ثبت‌نام‌های معرفی‌شده</p>
          <p className="mt-2 text-2xl font-extrabold text-white">{FA_NUM.format(summary.totalSignups)}</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-slate-900/75 p-5 text-start">
          <p className="text-xs text-slate-400">کمیسیون در انتظار تسویه</p>
          <p className="mt-2 text-xl font-extrabold text-amber-300">
            {formatTomanFa(summary.pendingCommissionToman)}
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-slate-900/75 p-5 text-start">
          <p className="text-xs text-slate-400">کمیسیون پرداخت‌شده</p>
          <p className="mt-2 text-xl font-extrabold text-emerald-300">
            {formatTomanFa(summary.paidCommissionToman)}
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-slate-900/75 p-5 text-start">
          <p className="text-xs text-slate-400">مجموع درآمد همکاری در فروش</p>
          <p className="mt-2 text-xl font-extrabold text-sky-300">
            {formatTomanFa(summary.totalCommissionToman)}
          </p>
        </div>
      </section>

      <section className="rounded-3xl border border-white/10 bg-slate-900/75 p-6 text-start">
        <h2 className="text-base font-bold text-white">تاریخچه کمیسیون‌های ثبت‌شده</h2>
        {summary.recentCommissions.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-white/10 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
            هنوز کمیسیونی ثبت نشده است. با انتشار لینک معرفی در شبکه‌های اجتماعی یا ویدیوهای آموزشی، اولین درآمد خود را ثبت کنید.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-white/10 text-slate-400">
                  <th className="py-3 pe-4 font-semibold">تاریخ ثبت (شمسی)</th>
                  <th className="py-3 pe-4 font-semibold">شناسه فاکتور</th>
                  <th className="py-3 pe-4 font-semibold">مبلغ کمیسیون (۲۰٪)</th>
                  <th className="py-3 font-semibold">وضعیت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {summary.recentCommissions.map((item) => {
                  const badge = statusBadge(item.status);
                  return (
                    <tr key={item.id}>
                      <td className="py-3 pe-4 text-slate-200">{formatShamsiFa(item.createdAt)}</td>
                      <td className="py-3 pe-4 font-mono text-slate-400">{item.invoiceId.slice(0, 8)}</td>
                      <td className="py-3 pe-4 font-bold text-emerald-300">
                        {formatTomanFa(item.commissionToman)}
                      </td>
                      <td className="py-3">
                        <span className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] ${badge.className}`}>
                          {badge.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
