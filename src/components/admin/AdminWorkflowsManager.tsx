"use client";

import { useState } from "react";
import type { AdminWorkflowSummary } from "@/lib/admin/platform";
import { Icon } from "@/components/ui/Icon";

type Filter = "all" | "active" | "stuck" | "failed" | "succeeded";

export function AdminWorkflowsManager({ initial }: { initial: AdminWorkflowSummary }) {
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
    if (!window.confirm("آیا از توقف این اجرا و بازگرداندن وضعیت پروژه مطمئن هستید؟")) return;
    setBusyId(runId);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/workflows?runId=${encodeURIComponent(runId)}`, { method: "DELETE" });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "توقف اجرا ناموفق بود.");
      setNotice({ ok: true, text: "اجرا با موفقیت متوقف و وضعیت پروژه آزاد شد." });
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
          <span className="text-xs text-muted">در صف (Queued)</span>
          <div className="mt-1.5 text-2xl font-black text-fg">{summary.queued.toLocaleString("fa-IR")}</div>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
          <span className="text-xs text-muted">در حال اجرا (Running)</span>
          <div className="mt-1.5 text-2xl font-black text-info-fg">{summary.running.toLocaleString("fa-IR")}</div>
        </div>
        <div className={`rounded-2xl border p-4 shadow-xs ${summary.stuck > 0 ? "border-danger-line bg-danger-soft/40" : "border-line bg-surface"}`}>
          <span className="text-xs text-muted">قفل‌شده (Stuck Lease)</span>
          <div className={`mt-1.5 text-2xl font-black ${summary.stuck > 0 ? "text-danger-fg" : "text-fg"}`}>
            {summary.stuck.toLocaleString("fa-IR")}
          </div>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
          <span className="text-xs text-muted">موفق (۲۴ ساعت اخیر)</span>
          <div className="mt-1.5 text-2xl font-black text-success-fg">{summary.succeeded24h.toLocaleString("fa-IR")}</div>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
          <span className="text-xs text-muted">ناموفق (۲۴ ساعت اخیر)</span>
          <div className="mt-1.5 text-2xl font-black text-danger-fg">{summary.failed24h.toLocaleString("fa-IR")}</div>
        </div>
      </div>

      <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="segmented" role="group" aria-label="فیلتر صف اجراها">
            {(
              [
                ["all", "همه"],
                ["active", "فعال"],
                ["stuck", "قفل‌شده"],
                ["failed", "ناموفق"],
                ["succeeded", "موفق"],
              ] as const
            ).map(([k, label]) => (
              <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>
                {label}
              </button>
            ))}
          </div>

          <button type="button" className="btn-secondary btn-sm" onClick={() => void refresh()} disabled={refreshing}>
            <Icon name="refresh" size={14} className={refreshing ? "animate-spin" : ""} />
            بروزرسانی صف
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
          <p className="rounded-xl bg-surface-2 p-6 text-center text-xs text-muted">اجرایی با این وضعیت وجود ندارد.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-line text-muted">
                  <th className="pb-3 font-semibold">پروژه / کاربر</th>
                  <th className="pb-3 font-semibold">نوع / مدل</th>
                  <th className="pb-3 font-semibold">وضعیت</th>
                  <th className="pb-3 font-semibold">تلاش</th>
                  <th className="pb-3 font-semibold">زمان</th>
                  <th className="pb-3 font-semibold">مدیریت</th>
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
                      <span className="badge">{r.kind}</span>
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
                        {r.isStuck ? "قفل‌شده (Stuck)" : r.status}
                      </span>
                    </td>
                    <td className="py-3">{r.attempts.toLocaleString("fa-IR")}</td>
                    <td className="py-3 text-muted">
                      {new Date(r.createdAt).toLocaleString("fa-IR", { timeZone: "Asia/Tehran" })}
                    </td>
                    <td className="py-3">
                      {["queued", "running"].includes(r.status) ? (
                        <button
                          type="button"
                          className="btn-danger btn-sm !min-h-7 !px-2.5 !text-[11px]"
                          disabled={busyId === r.id}
                          onClick={() => void cancelRun(r.id)}
                        >
                          {busyId === r.id ? "…" : "توقف اجباری"}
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
