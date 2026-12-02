"use client";

import Link from "next/link";
import { useState } from "react";
import type { AdminUserRow } from "@/lib/admin/platform";
import type { AgentModelsPayload } from "@/lib/ai/agent-models";
import type { DeveloperOverview } from "@/lib/developer/dashboard";
import type { PlatformConfig } from "@/lib/platform/shared";
import { AdminUsersManager } from "@/components/admin/AdminUsersManager";
import { PricingCalculatorPanel } from "@/components/admin/PricingCalculatorPanel";
import { ServiceHealthPanel } from "@/components/ServiceHealthPanel";
import { UsageMeter } from "@/components/UsageMeter";
import { Icon, type IconName } from "@/components/ui/Icon";
import { AgentModelPreferences } from "@/components/workspace/AgentModelPreferences";
import { AgentModelsManager } from "./AgentModelsManager";
import { PlatformGovernancePanel } from "./PlatformGovernancePanel";

type TabId = "projects" | "runs" | "routing" | "users" | "pricing" | "governance" | "diagnostics";

const TABS: { id: TabId; label: string; icon: IconName; adminOnly?: boolean }[] = [
  { id: "projects", label: "پروژه‌ها و پایپ‌لاین", icon: "git-branch" },
  { id: "runs", label: "بازرس ایجنت‌ها و اجراها", icon: "activity" },
  { id: "routing", label: "مدیریت مدل هر ایجنت (آروان)", icon: "zap" },
  { id: "users", label: "کاربران و سهمیه‌ها", icon: "user" },
  { id: "pricing", label: "محاسبه نرخ و طرح‌ها", icon: "credit-card", adminOnly: true },
  { id: "governance", label: "نقش‌ها و پرداخت‌ها", icon: "shield", adminOnly: true },
  { id: "diagnostics", label: "API، وب‌هوک و سلامت", icon: "terminal" },
];

const RUN_STATUS_META: Record<string, { label: string; cls: string }> = {
  queued: { label: "در صف", cls: "badge-info" },
  running: { label: "در حال اجرا", cls: "badge-info" },
  succeeded: { label: "موفق", cls: "badge-success" },
  failed: { label: "ناموفق", cls: "badge-danger" },
  cancelled: { label: "متوقف‌شده", cls: "" },
};

const KIND_LABELS: Record<string, string> = {
  spec: "تحلیل نیازمندی‌ها",
  code: "تولید کد کامل",
  edit: "ویرایش با AI",
  fix: "اصلاح خودکار خطا",
};

const API_ENDPOINTS = [
  { method: "GET", path: "/api/health", desc: "بررسی سلامت پایگاه داده، اسکیما، کلیدهای رمزنگاری و درگاه‌های AI" },
  { method: "GET", path: "/api/developer/overview", desc: "دریافت وضعیت پروژه‌ها، اجراهای ایجنت، مدل‌ها و مصرف توکن" },
  { method: "GET", path: "/api/projects", desc: "فهرست پروژه‌های حساب کاربری و وضعیت مخازن" },
  { method: "POST", path: "/api/projects", desc: "ایجاد پروژه جدید (وب‌سایت، وب‌اپلیکیشن یا اپ اندروید)" },
  { method: "POST", path: "/api/agent/register", desc: "ثبت اولیه ایجنت استقرار خودکار روی سرور VPS شخصی" },
  { method: "POST", path: "/api/agent/report", desc: "ارسال گزارش وضعیت استقرار و سلامت (Heartbeat) از سرور VPS" },
];

export function DeveloperConsole({
  initial,
  agentModels,
  isAdmin = false,
  isDeveloper = false,
  initialUsers = null,
  platformConfig = null,
}: {
  initial: DeveloperOverview;
  agentModels: AgentModelsPayload;
  isAdmin?: boolean;
  isDeveloper?: boolean;
  initialUsers?: AdminUserRow[] | null;
  platformConfig?: PlatformConfig | null;
}) {
  const [data, setData] = useState(initial);
  const [tab, setTab] = useState<TabId>("projects");
  const [runFilter, setRunFilter] = useState<"all" | "succeeded" | "failed" | "running">("all");
  const [expandedRun, setExpandedRun] = useState<string | null>(initial.recentRuns[0]?.id ?? null);
  const [refreshing, setRefreshing] = useState(false);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  async function refresh() {
    setRefreshing(true);
    try {
      const res = await fetch("/api/developer/overview", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as { overview: DeveloperOverview };
        setData(json.overview);
      }
    } finally {
      setRefreshing(false);
    }
  }

  function copyText(key: string, text: string) {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedPath(key);
      setTimeout(() => setCopiedPath(null), 1500);
    });
  }

  const filteredRuns = data.recentRuns.filter((run) => {
    if (runFilter === "all") return true;
    if (runFilter === "running") return run.status === "running" || run.status === "queued";
    return run.status === runFilter;
  });

  return (
    <div className="flex flex-col gap-6">
      {/* Modern Animated Developer Studio Header */}
      <div className="ai-visual-frame relative p-6 sm:p-7">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/agent-network.jpg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-30"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-l from-[#0b1612]/95 via-[#0b1612]/80 to-[#0b1612]/60" />
        <div className="ai-aurora-orb pointer-events-none absolute -top-12 end-12 size-44 rounded-full bg-emerald-400/20 blur-3xl" />

        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-200">
              <span className="ai-pulse-ring size-2 rounded-full bg-emerald-400" />
              DEVELOPER STUDIO · AGENTIC AI CONTROL
            </div>
            <h1 className="mt-2.5 text-2xl font-black tracking-tight text-white sm:text-3xl">
              پنل توسعه‌دهنده، مدیریت مدل ایجنت‌ها و سهمیه‌ها
            </h1>
            <p className="mt-1.5 text-sm leading-7 text-emerald-100/80">
              تنظیم مدل اختصاصی هر ایجنت (آروان و چندمدله)، مدیریت کاربران و سهمیه توکن، پایش اجراها و ابزارهای API.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="ai-glass-pill inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition hover:border-emerald-300/60"
              onClick={() => void refresh()}
              disabled={refreshing}
            >
              <Icon name="refresh" size={14} className={refreshing ? "animate-spin" : ""} />
              {refreshing ? "در حال تازه‌سازی…" : "بروزرسانی زنده"}
            </button>
            <Link href="/settings#api-keys" className="btn-primary btn-sm">
              <Icon name="key" size={14} />
              مدیریت کلیدهای API
            </Link>
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <section aria-label="شاخص‌های توسعه‌دهنده" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>پروژه‌ها و مخازن</span>
            <Icon name="git-branch" size={16} className="text-primary" />
          </div>
          <div className="mt-2 text-2xl font-black text-fg">{data.stats.totalProjects.toLocaleString("fa-IR")}</div>
          <p className="mt-1 text-[11px] text-muted">
            {data.stats.pushedToGitHub.toLocaleString("fa-IR")} متصل به GitHub · {data.stats.apps.toLocaleString("fa-IR")} اپ
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>اجراهای ایجنت (۲۰ اخیر)</span>
            <Icon name="activity" size={16} className="text-success-fg" />
          </div>
          <div className="mt-2 text-2xl font-black text-fg">{data.stats.totalRuns.toLocaleString("fa-IR")}</div>
          <p className="mt-1 text-[11px] text-muted">
            {data.stats.succeededRuns.toLocaleString("fa-IR")} موفق · {data.stats.failedRuns.toLocaleString("fa-IR")} ناموفق
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>مصرف کل توکن (اخیر)</span>
            <Icon name="zap" size={16} className="text-warning-fg" />
          </div>
          <div className="mt-2 text-2xl font-black text-fg">
            {data.stats.totalTokensUsed >= 1_000_000
              ? `${(data.stats.totalTokensUsed / 1_000_000).toLocaleString("fa-IR", { maximumFractionDigits: 2 })}M`
              : data.stats.totalTokensUsed.toLocaleString("fa-IR")}
          </div>
          <p className="mt-1 text-[11px] text-muted">
            {data.stats.platformCalls.toLocaleString("fa-IR")} کلید مرکزی · {data.stats.byokCalls.toLocaleString("fa-IR")} BYOK
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>اتصال‌های فعال</span>
            <Icon name="key" size={16} className="text-info-fg" />
          </div>
          <div className="mt-2 text-2xl font-black text-fg">{data.integrations.length.toLocaleString("fa-IR")}</div>
          <p className="mt-1 text-[11px] text-muted">
            طرح فعال: {data.usage.plan.name} ({data.usage.plan.modelTier === "standard" ? "پرچم‌دار" : "اقتصادی"})
          </p>
        </div>
      </section>

      {/* Navigation Tabs */}
      <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1" role="tablist" aria-label="بخش‌های پنل توسعه‌دهنده">
        {TABS.filter((t) => !t.adminOnly || isAdmin).map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold transition ${
                active
                  ? "border-primary bg-primary text-primary-fg shadow-xs"
                  : "border-line bg-surface text-fg-2 hover:border-primary-line hover:text-fg"
              }`}
            >
              <Icon name={item.icon} size={15} />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: PROJECTS & PIPELINES */}
      {tab === "projects" && (
        <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-fg">پایپ‌لاین پروژه‌ها، مخازن و استقرار</h2>
              <p className="mt-0.5 text-xs text-muted">دسترسی مستقیم به کد، GitHub Actions Build و وضعیت استقرار هر پروژه</p>
            </div>
            <Link href="/dashboard#new-project" className="btn-primary btn-sm">
              <Icon name="plus" size={14} />
              پروژه جدید
            </Link>
          </div>

          {data.projects.length === 0 ? (
            <div className="empty-state">
              <p className="text-sm text-muted">هنوز پروژه‌ای ثبت نشده است.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-line text-muted">
                    <th className="pb-3 font-semibold">پروژه</th>
                    <th className="pb-3 font-semibold">قالب / زیرساخت</th>
                    <th className="pb-3 font-semibold">مخزن GitHub</th>
                    <th className="pb-3 font-semibold">آخرین Build</th>
                    <th className="pb-3 font-semibold">استقرار</th>
                    <th className="pb-3 font-semibold">اقدام</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.projects.map((p) => (
                    <tr key={p.id} className="hover:bg-surface-2/60">
                      <td className="py-3">
                        <div className="font-bold text-fg">{p.name}</div>
                        <div className="font-mono text-[10px] text-muted" dir="ltr">
                          {p.slug}
                        </div>
                      </td>
                      <td className="py-3">
                        <span className="badge">{p.template}</span>
                        <span className="ms-1.5 text-muted">{p.hosting}</span>
                      </td>
                      <td className="py-3" dir="ltr">
                        {p.githubUrl ? (
                          <a href={p.githubUrl} target="_blank" rel="noopener noreferrer" className="font-mono text-primary hover:underline">
                            {p.githubRepo}
                          </a>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td className="py-3">
                        {p.buildStatus ? (
                          <span
                            className={`badge ${
                              p.buildConclusion === "success"
                                ? "badge-success"
                                : p.buildConclusion === "failure"
                                  ? "badge-danger"
                                  : "badge-info"
                            }`}
                          >
                            {p.buildConclusion ?? p.buildStatus}
                          </span>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td className="py-3">
                        {p.deploymentUrl ? (
                          <a
                            href={p.deploymentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                          >
                            <span>مشاهده زنده</span>
                            <Icon name="external" size={12} />
                          </a>
                        ) : (
                          <span className="text-muted">{p.deploymentStatus ?? "منتشر نشده"}</span>
                        )}
                      </td>
                      <td className="py-3">
                        <div className="flex items-center gap-1.5">
                          <Link href={`/projects/${p.id}#code`} className="btn-secondary btn-sm !min-h-7 !px-2.5 !text-[11px]">
                            کد
                          </Link>
                          <Link href={`/projects/${p.id}#build`} className="btn-ghost btn-sm !min-h-7 !px-2.5 !text-[11px]">
                            Build
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 2: AGENTIC RUNS INSPECTOR */}
      {tab === "runs" && (
        <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-fg">بازرس اجراهای تیم ایجنت‌ها (Workflow Runs)</h2>
              <p className="mt-0.5 text-xs text-muted">مشاهدهٔ ریز مراحل، مدل‌های فراخوانی‌شده و خطاهای هر اجرای ایجنت</p>
            </div>
            <div className="segmented" role="group" aria-label="فیلتر وضعیت اجرا">
              {(
                [
                  ["all", "همه"],
                  ["succeeded", "موفق"],
                  ["failed", "ناموفق"],
                  ["running", "در حال اجرا"],
                ] as const
              ).map(([key, label]) => (
                <button key={key} type="button" aria-pressed={runFilter === key} onClick={() => setRunFilter(key)}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          {filteredRuns.length === 0 ? (
            <p className="rounded-xl bg-surface-2 p-6 text-center text-xs text-muted">
              اجرایی با این فیلتر ثبت نشده است.
            </p>
          ) : (
            <div className="space-y-3">
              {filteredRuns.map((run) => {
                const open = expandedRun === run.id;
                const badge = RUN_STATUS_META[run.status] ?? { label: run.status, cls: "" };
                return (
                  <div key={run.id} className="overflow-hidden rounded-xl border border-line bg-surface-2/40">
                    <button
                      type="button"
                      onClick={() => setExpandedRun(open ? null : run.id)}
                      className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-start transition hover:bg-surface-2"
                    >
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className={`badge ${badge.cls}`}>{badge.label}</span>
                        <span className="text-xs font-extrabold text-fg">{run.projectName}</span>
                        <span className="text-xs text-muted">· {KIND_LABELS[run.kind] ?? run.kind}</span>
                        <span className="rounded bg-surface-3 px-1.5 py-0.5 font-mono text-[10px] text-fg-2" dir="ltr">
                          {run.provider}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-muted">
                        <span>{run.tasks.length.toLocaleString("fa-IR")} وظیفه</span>
                        <span>{new Date(run.createdAt).toLocaleString("fa-IR", { timeZone: "Asia/Tehran" })}</span>
                        <Icon name="chevron-down" size={14} className={open ? "rotate-180 transition" : "transition"} />
                      </div>
                    </button>

                    {open && (
                      <div className="border-t border-line bg-surface p-4 text-xs">
                        {run.error && (
                          <div className="mb-3 rounded-xl border border-danger-line bg-danger-soft p-3 text-danger-fg" dir="auto">
                            <strong>خطای اجرا:</strong> {run.error}
                          </div>
                        )}
                        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          {run.tasks.map((task) => (
                            <div key={task.id} className="rounded-xl border border-line bg-surface-2 p-3">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-fg">{task.label}</span>
                                <span
                                  className={`text-[10px] font-bold ${
                                    task.status === "succeeded"
                                      ? "text-success-fg"
                                      : task.status === "failed"
                                        ? "text-danger-fg"
                                        : "text-info-fg"
                                  }`}
                                >
                                  {RUN_STATUS_META[task.status]?.label ?? task.status}
                                </span>
                              </div>
                              {task.model && (
                                <div className="mt-1 truncate font-mono text-[10px] text-muted" dir="ltr">
                                  {task.model}
                                </div>
                              )}
                              {task.error && (
                                <p className="mt-1.5 text-[11px] text-danger-fg" dir="auto">
                                  {task.error}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-[11px] text-muted">
                          <span className="font-mono" dir="ltr">
                            run_id: {run.id} · attempts: {run.attempts}
                            {run.evaluationStatus ? ` · eval: ${run.evaluationStatus}` : ""}
                          </span>
                          <Link href={`/projects/${run.projectId}`} className="font-bold text-primary hover:underline">
                            باز کردن فضای کاری پروژه ←
                          </Link>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: ARVAN & PER-AGENT MODEL MANAGEMENT + BYOK */}
      {tab === "routing" && (
        <div className="flex flex-col gap-5">
          <AgentModelPreferences needsBackend />
          <AgentModelsManager initial={agentModels} canEdit={isAdmin} />

          <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
            <h2 className="text-base font-extrabold text-fg">وضعیت ارائه‌دهندگان هوش مصنوعی و کلیدهای شخصی (BYOK)</h2>
            <p className="mt-1 text-xs text-muted">منبع کلید فعال (شخصی BYOK یا مرکزی پلتفرم) و مدل انتخابی هر سرویس</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {data.providers.map((p) => (
                <div key={p.id} className="flex flex-col justify-between gap-2 rounded-xl border border-line bg-surface-2 p-3.5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-fg">{p.label}</span>
                      <span className={`badge ${p.available ? "badge-success" : "badge-danger"}`}>
                        {p.available ? "در دسترس" : "غیرفعال"}
                      </span>
                    </div>
                    <div className="mt-1.5 font-mono text-[11px] text-muted" dir="ltr">
                      {p.model}
                    </div>
                  </div>
                  <span className="badge badge-brand self-start">
                    {p.source === "user" ? "کلید شخصی (BYOK)" : p.source === "platform" ? "کلید مرکزی" : "نیازمند کلید"}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: USERS & QUOTAS MANAGEMENT */}
      {tab === "users" && (
        <div className="flex flex-col gap-5">
          {isAdmin && initialUsers ? (
            <AdminUsersManager initialUsers={initialUsers} />
          ) : (
            <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
              <div className="mb-4">
                <h2 className="text-base font-extrabold text-fg">سهمیه و مصرف حساب کاربری شما</h2>
                <p className="mt-1 text-xs text-muted">
                  وضعیت مصرف ۵ ساعته، هفتگی و سقف پروژه‌های حساب شما. (مدیریت کاربران کل پلتفرم تنها برای مدیران سیستم فعال است.)
                </p>
              </div>
              <UsageMeter usage={data.usage} />
            </section>
          )}
        </div>
      )}

      {/* TAB 5: PRICING CALCULATOR & DYNAMIC PLAN LIMITS */}
      {tab === "pricing" && isAdmin && platformConfig && (
        <PricingCalculatorPanel initialConfig={platformConfig} />
      )}

      {/* TAB 6: RBAC ROLES & PAYMENT GATEWAYS */}
      {tab === "governance" && isAdmin && platformConfig && (
        <PlatformGovernancePanel initialConfig={platformConfig} isDeveloper={isDeveloper} />
      )}

      {/* TAB 7: API & DIAGNOSTICS */}
      {tab === "diagnostics" && (
        <div className="flex flex-col gap-5">
          <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
            <h2 className="text-base font-extrabold text-fg">نقاط پایانی API و وب‌هوک‌های پلتفرم</h2>
            <p className="mt-1 text-xs text-muted">مسیرهای رسمی برای یکپارچه‌سازی، پایش سلامت و اتصال ایجنت استقرار VPS</p>
            <div className="mt-4 space-y-2">
              {API_ENDPOINTS.map((ep) => (
                <div key={`${ep.method}:${ep.path}`} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 px-3.5 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2" dir="ltr">
                      <span className="rounded bg-primary-soft px-2 py-0.5 font-mono text-[10px] font-bold text-primary-soft-fg">
                        {ep.method}
                      </span>
                      <code className="font-mono text-xs font-semibold text-fg">{ep.path}</code>
                    </div>
                    <p className="mt-1 text-xs text-muted">{ep.desc}</p>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary btn-sm !min-h-7 !px-2.5 !text-[11px]"
                    onClick={() => copyText(ep.path, ep.path)}
                  >
                    <Icon name={copiedPath === ep.path ? "check" : "copy"} size={12} />
                    {copiedPath === ep.path ? "کپی شد" : "کپی مسیر"}
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
            <h2 className="mb-3 text-base font-extrabold text-fg">وضعیت سلامت سرویس‌ها و پایگاه داده</h2>
            <ServiceHealthPanel />
          </section>
        </div>
      )}
    </div>
  );
}
