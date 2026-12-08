"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { Icon } from "@/components/ui/Icon";
import type { AdminWorkflowSummary } from "@/lib/admin/platform";
import { formatLocalizedNumber, localeOf, pickLang, type AppLanguage } from "@/lib/i18n";

type Filter = "all" | "active" | "stuck" | "failed" | "succeeded";

function workflowStatusLabel(status: string, isStuck: boolean, lang: AppLanguage): string {
  if (isStuck) return pickLang(lang, "قفل‌شده (Stuck)", "عالِق (Stuck)", "Stuck Lease");
  switch (status) {
    case "queued":
      return pickLang(lang, "در صف", "في الطابور", "Queued");
    case "running":
      return pickLang(lang, "در حال اجرا", "قيد التشغيل", "Running");
    case "succeeded":
      return pickLang(lang, "موفق", "ناجح", "Succeeded");
    case "failed":
      return pickLang(lang, "ناموفق", "فاشل", "Failed");
    case "cancelled":
      return pickLang(lang, "متوقف‌شده", "مُوقَف", "Cancelled");
    default:
      return status;
  }
}

function workflowKindLabel(kind: string, lang: AppLanguage): string {
  switch (kind) {
    case "spec":
      return pickLang(lang, "تحلیل نیازمندی", "تحليل المتطلبات", "Spec");
    case "code":
      return pickLang(lang, "تولید کد", "توليد الكود", "Codegen");
    case "edit":
      return pickLang(lang, "ویرایش AI", "تعديل AI", "AI Edit");
    case "fix":
      return pickLang(lang, "رفع خطا", "إصلاح خطأ", "Auto-Fix");
    default:
      return kind;
  }
}

export function AdminWorkflowsManager({ initial }: { initial: AdminWorkflowSummary }) {
  const { lang } = useLanguage();
  const [summary, setSummary] = useState(initial);
  const [filter, setFilter] = useState<Filter>("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  async function refresh() {
    setRefreshing(true);
    try {
      const res = await fetch("/api/admin/workflows", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as { summary: AdminWorkflowSummary };
        setSummary(json.summary);
      }
    } finally {
      setRefreshing(false);
    }
  }

  async function cancelRun(runId: string) {
    if (
      !window.confirm(
        pickLang(
          lang,
          "آیا از توقف این اجرا و بازگرداندن وضعیت پروژه مطمئن هستید؟",
          "هل أنت متأكد من إيقاف هذا التشغيل واستعادة حالة المشروع؟",
          "Are you sure you want to force-stop this run and unlock the project?",
        ),
      )
    ) {
      return;
    }
    setBusyId(runId);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/workflows?runId=${encodeURIComponent(runId)}`, { method: "DELETE" });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(
          json.error ??
            pickLang(lang, "توقف اجرا ناموفق بود.", "تعذّر إيقاف التشغيل.", "Failed to cancel run."),
        );
      }
      setNotice({
        ok: true,
        text: pickLang(
          lang,
          "اجرا با موفقیت متوقف و وضعیت پروژه آزاد شد.",
          "تم إيقاف التشغيل وتحرير المشروع بنجاح.",
          "Run cancelled and project unlocked.",
        ),
      });
      await refresh();
    } catch (e) {
      setNotice({ ok: false, text: (e as Error).message });
    } finally {
      setBusyId(null);
    }
  }

  const runs = summary.runs.filter((r) => {
    if (filter === "all") return true;
    if (filter === "active") return r.status === "queued" || r.status === "running";
    if (filter === "stuck") return r.isStuck;
    return r.status === filter;
  });

  return (
    <div className="flex flex-col gap-5">
      {/* Queue KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
          <span className="text-xs text-muted">{pickLang(lang, "در صف (Queued)", "في الطابور (Queued)", "Queued")}</span>
          <div className="mt-1.5 text-2xl font-black text-fg">{formatLocalizedNumber(summary.queued, lang)}</div>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
          <span className="text-xs text-muted">
            {pickLang(lang, "در حال اجرا (Running)", "قيد التشغيل (Running)", "Running")}
          </span>
          <div className="mt-1.5 text-2xl font-black text-info-fg">{formatLocalizedNumber(summary.running, lang)}</div>
        </div>
        <div
          className={`rounded-2xl border p-4 shadow-xs ${
            summary.stuck > 0 ? "border-danger-line bg-danger-soft/40" : "border-line bg-surface"
          }`}
        >
          <span className="text-xs text-muted">
            {pickLang(lang, "قفل‌شده (Stuck Lease)", "عالِق (Stuck Lease)", "Stuck Lease")}
          </span>
          <div className={`mt-1.5 text-2xl font-black ${summary.stuck > 0 ? "text-danger-fg" : "text-fg"}`}>
            {formatLocalizedNumber(summary.stuck, lang)}
          </div>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
          <span className="text-xs text-muted">
            {pickLang(lang, "موفق (۲۴ ساعت اخیر)", "ناجح (آخر ٢٤ ساعة)", "Succeeded (24h)")}
          </span>
          <div className="mt-1.5 text-2xl font-black text-success-fg">
            {formatLocalizedNumber(summary.succeeded24h, lang)}
          </div>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
          <span className="text-xs text-muted">
            {pickLang(lang, "ناموفق (۲۴ ساعت اخیر)", "فاشل (آخر ٢٤ ساعة)", "Failed (24h)")}
          </span>
          <div className="mt-1.5 text-2xl font-black text-danger-fg">
            {formatLocalizedNumber(summary.failed24h, lang)}
          </div>
        </div>
      </div>

      <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div
            className="segmented"
            role="group"
            aria-label={pickLang(lang, "فیلتر صف اجراها", "تصفية طابور التشغيل", "Filter workflow queue")}
          >
            {(
              [
                ["all", pickLang(lang, "همه", "الكل", "All")],
                ["active", pickLang(lang, "فعال", "نشط", "Active")],
                ["stuck", pickLang(lang, "قفل‌شده", "عالِق", "Stuck")],
                ["failed", pickLang(lang, "ناموفق", "فاشل", "Failed")],
                ["succeeded", pickLang(lang, "موفق", "ناجح", "Succeeded")],
              ] as const
            ).map(([k, label]) => (
              <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>
                {label}
              </button>
            ))}
          </div>

          <button type="button" className="btn-secondary btn-sm" onClick={() => void refresh()} disabled={refreshing}>
            <Icon name="refresh" size={14} className={refreshing ? "animate-spin" : ""} />
            {pickLang(lang, "بروزرسانی صف", "تحديث الطابور", "Refresh Queue")}
          </button>
        </div>

        {notice && (
          <div
            role="status"
            className={`mb-4 rounded-xl border px-4 py-3 text-xs font-semibold ${
              notice.ok
                ? "border-success-line bg-success-soft text-success-fg"
                : "border-danger-line bg-danger-soft text-danger-fg"
            }`}
          >
            {notice.text}
          </div>
        )}

        {runs.length === 0 ? (
          <p className="rounded-xl bg-surface-2 p-6 text-center text-xs text-muted">
            {pickLang(
              lang,
              "اجرایی با این وضعیت وجود ندارد.",
              "لا توجد تشغيلات بهذه الحالة.",
              "No workflow runs match this filter.",
            )}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="border-b border-line text-muted">
                  <th className="pb-3 text-start font-semibold">
                    {pickLang(lang, "پروژه / کاربر", "المشروع / المستخدم", "Project / User")}
                  </th>
                  <th className="pb-3 text-start font-semibold">
                    {pickLang(lang, "نوع / مدل", "النوع / المزوّد", "Kind / Provider")}
                  </th>
                  <th className="pb-3 text-start font-semibold">{pickLang(lang, "وضعیت", "الحالة", "Status")}</th>
                  <th className="pb-3 text-start font-semibold">{pickLang(lang, "تلاش", "المحاولات", "Attempts")}</th>
                  <th className="pb-3 text-start font-semibold">{pickLang(lang, "زمان", "الوقت", "Created")}</th>
                  <th className="pb-3 text-start font-semibold">{pickLang(lang, "مدیریت", "الإجراء", "Action")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {runs.map((r) => (
                  <tr key={r.id} className="hover:bg-surface-2/60">
                    <td className="py-3">
                      <div className="font-bold text-fg">{r.projectName}</div>
                      <div className="font-mono text-[11px] text-muted" dir="ltr">
                        {r.userEmail}
                      </div>
                      {r.error && (
                        <div className="mt-1 max-w-md truncate text-[11px] text-danger-fg" dir="auto" title={r.error}>
                          {r.error}
                        </div>
                      )}
                    </td>
                    <td className="py-3">
                      <span className="badge">{workflowKindLabel(r.kind, lang)}</span>
                      <span className="ms-1.5 font-mono text-[11px] text-muted" dir="ltr">
                        {r.provider}
                      </span>
                    </td>
                    <td className="py-3">
                      <span
                        className={`badge ${
                          r.isStuck || r.status === "failed"
                            ? "badge-danger"
                            : r.status === "succeeded"
                              ? "badge-success"
                              : r.status === "running" || r.status === "queued"
                                ? "badge-info"
                                : ""
                        }`}
                      >
                        {workflowStatusLabel(r.status, r.isStuck, lang)}
                      </span>
                    </td>
                    <td className="py-3">{formatLocalizedNumber(r.attempts, lang)}</td>
                    <td className="py-3 text-muted">
                      {new Date(r.createdAt).toLocaleString(localeOf(lang), {
                        timeZone: lang === "fa" ? "Asia/Tehran" : "UTC",
                      })}
                    </td>
                    <td className="py-3">
                      {["queued", "running"].includes(r.status) ? (
                        <button
                          type="button"
                          className="btn-danger btn-sm !min-h-7 !px-2.5 !text-[11px]"
                          disabled={busyId === r.id}
                          onClick={() => void cancelRun(r.id)}
                        >
                          {busyId === r.id ? "…" : pickLang(lang, "توقف اجباری", "إيقاف إجباري", "Force Stop")}
                        </button>
                      ) : (
                        <span className="text-faint">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
