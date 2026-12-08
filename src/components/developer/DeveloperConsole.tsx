"use client";

import Link from "next/link";
import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { AdminUsersManager } from "@/components/admin/AdminUsersManager";
import { PricingCalculatorPanel } from "@/components/admin/PricingCalculatorPanel";
import { ServiceHealthPanel } from "@/components/ServiceHealthPanel";
import { UsageMeter } from "@/components/UsageMeter";
import { Icon, type IconName } from "@/components/ui/Icon";
import { AgentModelPreferences } from "@/components/workspace/AgentModelPreferences";
import type { AdminUserRow } from "@/lib/admin/platform";
import type { AgentModelsPayload } from "@/lib/ai/agent-models";
import type { DeveloperOverview } from "@/lib/developer/dashboard";
import {
  agentRoleLabel,
  formatLocalizedNumber,
  localeOf,
  localizedPlanMeta,
  pickLang,
  type AppLanguage,
} from "@/lib/i18n";
import type { PlatformConfig } from "@/lib/platform/shared";
import { AgentModelsManager } from "./AgentModelsManager";
import { PlatformGovernancePanel } from "./PlatformGovernancePanel";

type TabId = "projects" | "runs" | "routing" | "users" | "pricing" | "governance" | "diagnostics";

const TABS: { id: TabId; fa: string; ar: string; en: string; icon: IconName; adminOnly?: boolean }[] = [
  { id: "projects", fa: "پروژه‌ها و پایپ‌لاین", ar: "المشاريع وخطوط النشر", en: "Projects & Pipelines", icon: "git-branch" },
  { id: "runs", fa: "بازرس ایجنت‌ها و اجراها", ar: "فاحص الوكلاء والتشغيل", en: "Agent Runs Inspector", icon: "activity" },
  { id: "routing", fa: "مدیریت مدل هر ایجنت (آروان)", ar: "إدارة نماذج الوكلاء (Arvan)", en: "Agent Model Routing", icon: "zap" },
  { id: "users", fa: "کاربران و سهمیه‌ها", ar: "المستخدمون والحصص", en: "Users & Quotas", icon: "user" },
  { id: "pricing", fa: "محاسبه نرخ و طرح‌ها", ar: "حاسبة الأسعار والباقات", en: "Pricing & Plans", icon: "credit-card", adminOnly: true },
  { id: "governance", fa: "نقش‌ها و پرداخت‌ها", ar: "الأدوار والمدفوعات", en: "Roles & Payments", icon: "shield", adminOnly: true },
  { id: "diagnostics", fa: "API، وب‌هوک و سلامت", ar: "API والويب‌هوك والصحة", en: "API, Webhooks & Health", icon: "terminal" },
];

function runStatusMeta(status: string, lang: AppLanguage): { label: string; cls: string } {
  switch (status) {
    case "queued":
      return { label: pickLang(lang, "در صف", "في الطابور", "Queued"), cls: "badge-info" };
    case "running":
      return { label: pickLang(lang, "در حال اجرا", "قيد التشغيل", "Running"), cls: "badge-info" };
    case "succeeded":
      return { label: pickLang(lang, "موفق", "ناجح", "Succeeded"), cls: "badge-success" };
    case "failed":
      return { label: pickLang(lang, "ناموفق", "فاشل", "Failed"), cls: "badge-danger" };
    case "cancelled":
      return { label: pickLang(lang, "متوقف‌شده", "مُوقَف", "Cancelled"), cls: "" };
    default:
      return { label: status, cls: "" };
  }
}

function kindLabel(kind: string, lang: AppLanguage): string {
  switch (kind) {
    case "spec":
      return pickLang(lang, "تحلیل نیازمندی‌ها", "تحليل المتطلبات", "Requirements Spec");
    case "code":
      return pickLang(lang, "تولید کد کامل", "توليد الكود الكامل", "Full Codegen");
    case "edit":
      return pickLang(lang, "ویرایش با AI", "تعديل بالذكاء الاصطناعي", "AI Edit");
    case "fix":
      return pickLang(lang, "اصلاح خودکار خطا", "إصلاح تلقائي للأخطاء", "Auto-Fix Error");
    default:
      return kind;
  }
}

const API_ENDPOINTS: { method: string; path: string; fa: string; ar: string; en: string }[] = [
  {
    method: "GET",
    path: "/api/health",
    fa: "بررسی سلامت پایگاه داده، اسکیما، کلیدهای رمزنگاری و درگاه‌های AI",
    ar: "فحص صحة قاعدة البيانات والمخطط ومفاتيح التشفير وبوابات الذكاء الاصطناعي",
    en: "Check database health, schema, encryption keys, and AI gateways",
  },
  {
    method: "GET",
    path: "/api/developer/overview",
    fa: "دریافت وضعیت پروژه‌ها، اجراهای ایجنت، مدل‌ها و مصرف توکن",
    ar: "جلب حالة المشاريع وتشغيلات الوكلاء والنماذج واستهلاك الرموز",
    en: "Fetch projects, agent runs, model status, and token consumption",
  },
  {
    method: "GET",
    path: "/api/projects",
    fa: "فهرست پروژه‌های حساب کاربری و وضعیت مخازن",
    ar: "قائمة مشاريع الحساب وحالة المستودعات",
    en: "List account projects and repository status",
  },
  {
    method: "POST",
    path: "/api/projects",
    fa: "ایجاد پروژه جدید (وب‌سایت، وب‌اپلیکیشن یا اپ اندروید)",
    ar: "إنشاء مشروع جديد (موقع ويب أو تطبيق ويب أو تطبيق أندرويد)",
    en: "Create a new project (website, web app, or Android app)",
  },
  {
    method: "POST",
    path: "/api/agent/register",
    fa: "ثبت اولیه ایجنت استقرار خودکار روی سرور VPS شخصی",
    ar: "تسجيل وكيل النشر التلقائي على خادم VPS الشخصي",
    en: "Register auto-deployment agent on a personal VPS server",
  },
  {
    method: "POST",
    path: "/api/agent/report",
    fa: "ارسال گزارش وضعیت استقرار و سلامت (Heartbeat) از سرور VPS",
    ar: "إرسال تقرير حالة النشر والصحة (Heartbeat) من خادم VPS",
    en: "Report deployment status and health heartbeat from a VPS server",
  },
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
  const { lang } = useLanguage();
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

  const activePlanName = localizedPlanMeta(data.usage.plan.id, lang, data.usage.plan.name).name;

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
              {pickLang(
                lang,
                "استودیو توسعه‌دهنده · کنترل هوش مصنوعی ایجنتی",
                "استوديو المطوّرين · التحكم بالذكاء الاصطناعي الوكيلي",
                "DEVELOPER STUDIO · AGENTIC AI CONTROL",
              )}
            </div>
            <h1 className="mt-2.5 text-2xl font-black tracking-tight text-white sm:text-3xl">
              {pickLang(
                lang,
                "پنل توسعه‌دهنده، مدیریت مدل ایجنت‌ها و سهمیه‌ها",
                "لوحة المطوّر، إدارة نماذج الوكلاء والحصص",
                "Developer Console, Agent Models & Quotas",
              )}
            </h1>
            <p className="mt-1.5 text-sm leading-7 text-emerald-100/80">
              {pickLang(
                lang,
                "تنظیم مدل اختصاصی هر ایجنت (آروان و چندمدله)، مدیریت کاربران و سهمیه توکن، پایش اجراها و ابزارهای API.",
                "تخصيص نموذج لكل وكيل (Arvan ومتعدّد النماذج)، إدارة المستخدمين وحصص الرموز، مراقبة التشغيل وأدوات API.",
                "Configure per-agent models (Arvan & multi-model), manage user token quotas, inspect runs, and access API diagnostics.",
              )}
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
              {refreshing
                ? pickLang(lang, "در حال تازه‌سازی…", "جارٍ التحديث…", "Refreshing…")
                : pickLang(lang, "بروزرسانی زنده", "تحديث مباشر", "Live Refresh")}
            </button>
            <Link href="/settings#api-keys" className="btn-primary btn-sm">
              <Icon name="key" size={14} />
              {pickLang(lang, "مدیریت کلیدهای API", "إدارة مفاتيح API", "Manage API Keys")}
            </Link>
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <section
        aria-label={pickLang(lang, "شاخص‌های توسعه‌دهنده", "مؤشرات المطوّر", "Developer metrics")}
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>{pickLang(lang, "پروژه‌ها و مخازن", "المشاريع والمستودعات", "Projects & Repos")}</span>
            <Icon name="git-branch" size={16} className="text-primary" />
          </div>
          <div className="mt-2 text-2xl font-black text-fg">
            {formatLocalizedNumber(data.stats.totalProjects, lang)}
          </div>
          <p className="mt-1 text-[11px] text-muted">
            {pickLang(
              lang,
              `${formatLocalizedNumber(data.stats.pushedToGitHub, lang)} متصل به GitHub · ${formatLocalizedNumber(data.stats.apps, lang)} اپ`,
              `${formatLocalizedNumber(data.stats.pushedToGitHub, lang)} مرتبط بـ GitHub · ${formatLocalizedNumber(data.stats.apps, lang)} تطبيق`,
              `${formatLocalizedNumber(data.stats.pushedToGitHub, lang)} on GitHub · ${formatLocalizedNumber(data.stats.apps, lang)} apps`,
            )}
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>{pickLang(lang, "اجراهای ایجنت (۲۰ اخیر)", "تشغيلات الوكلاء (آخر ٢٠)", "Agent Runs (Last 20)")}</span>
            <Icon name="activity" size={16} className="text-success-fg" />
          </div>
          <div className="mt-2 text-2xl font-black text-fg">{formatLocalizedNumber(data.stats.totalRuns, lang)}</div>
          <p className="mt-1 text-[11px] text-muted">
            {pickLang(
              lang,
              `${formatLocalizedNumber(data.stats.succeededRuns, lang)} موفق · ${formatLocalizedNumber(data.stats.failedRuns, lang)} ناموفق`,
              `${formatLocalizedNumber(data.stats.succeededRuns, lang)} ناجح · ${formatLocalizedNumber(data.stats.failedRuns, lang)} فاشل`,
              `${formatLocalizedNumber(data.stats.succeededRuns, lang)} succeeded · ${formatLocalizedNumber(data.stats.failedRuns, lang)} failed`,
            )}
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>
              {pickLang(lang, "مصرف کل توکن (اخیر)", "إجمالي استهلاك الرموز (الأخير)", "Total Tokens Used (Recent)")}
            </span>
            <Icon name="zap" size={16} className="text-warning-fg" />
          </div>
          <div className="mt-2 text-2xl font-black text-fg">
            {data.stats.totalTokensUsed >= 1_000_000
              ? `${(data.stats.totalTokensUsed / 1_000_000).toLocaleString(localeOf(lang), { maximumFractionDigits: 2 })}M`
              : formatLocalizedNumber(data.stats.totalTokensUsed, lang)}
          </div>
          <p className="mt-1 text-[11px] text-muted">
            {pickLang(
              lang,
              `${formatLocalizedNumber(data.stats.platformCalls, lang)} کلید مرکزی · ${formatLocalizedNumber(data.stats.byokCalls, lang)} BYOK`,
              `${formatLocalizedNumber(data.stats.platformCalls, lang)} مفتاح مركزي · ${formatLocalizedNumber(data.stats.byokCalls, lang)} BYOK`,
              `${formatLocalizedNumber(data.stats.platformCalls, lang)} platform key · ${formatLocalizedNumber(data.stats.byokCalls, lang)} BYOK`,
            )}
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>{pickLang(lang, "اتصال‌های فعال", "التكاملات النشطة", "Active Integrations")}</span>
            <Icon name="key" size={16} className="text-info-fg" />
          </div>
          <div className="mt-2 text-2xl font-black text-fg">
            {formatLocalizedNumber(data.integrations.length, lang)}
          </div>
          <p className="mt-1 text-[11px] text-muted">
            {pickLang(lang, "طرح فعال:", "الباقة النشطة:", "Active plan:")} {activePlanName} (
            {data.usage.plan.modelTier === "standard"
              ? pickLang(lang, "پرچم‌دار", "رائدة", "Flagship")
              : pickLang(lang, "اقتصادی", "اقتصادية", "Economy")}
            )
          </p>
        </div>
      </section>

      {/* Navigation Tabs */}
      <div
        className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1"
        role="tablist"
        aria-label={pickLang(lang, "بخش‌های پنل توسعه‌دهنده", "أقسام لوحة المطوّر", "Developer console tabs")}
      >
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
              {pickLang(lang, item.fa, item.ar, item.en)}
            </button>
          );
        })}
      </div>

      {/* TAB 1: PROJECTS & PIPELINES */}
      {tab === "projects" && (
        <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-fg">
                {pickLang(
                  lang,
                  "پایپ‌لاین پروژه‌ها، مخازن و استقرار",
                  "خطوط المشاريع والمستودعات والنشر",
                  "Project Pipelines, Repositories & Deployments",
                )}
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                {pickLang(
                  lang,
                  "دسترسی مستقیم به کد، GitHub Actions Build و وضعیت استقرار هر پروژه",
                  "وصول مباشر للكود وبناء GitHub Actions وحالة النشر لكل مشروع",
                  "Direct access to code, GitHub Actions builds, and live deployment status",
                )}
              </p>
            </div>
            <Link href="/dashboard#new-project" className="btn-primary btn-sm">
              <Icon name="plus" size={14} />
              {pickLang(lang, "پروژه جدید", "مشروع جديد", "New Project")}
            </Link>
          </div>

          {data.projects.length === 0 ? (
            <div className="empty-state">
              <p className="text-sm text-muted">
                {pickLang(lang, "هنوز پروژه‌ای ثبت نشده است.", "لم يتم إنشاء أي مشروع بعد.", "No projects created yet.")}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead>
                  <tr className="border-b border-line text-muted">
                    <th className="pb-3 text-start font-semibold">{pickLang(lang, "پروژه", "المشروع", "Project")}</th>
                    <th className="pb-3 text-start font-semibold">
                      {pickLang(lang, "قالب / زیرساخت", "القالب / الاستضافة", "Template / Hosting")}
                    </th>
                    <th className="pb-3 text-start font-semibold">
                      {pickLang(lang, "مخزن GitHub", "مستودع GitHub", "GitHub Repo")}
                    </th>
                    <th className="pb-3 text-start font-semibold">
                      {pickLang(lang, "آخرین Build", "آخر بناء", "Latest Build")}
                    </th>
                    <th className="pb-3 text-start font-semibold">
                      {pickLang(lang, "استقرار", "النشر", "Deployment")}
                    </th>
                    <th className="pb-3 text-start font-semibold">{pickLang(lang, "اقدام", "إجراء", "Actions")}</th>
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
                          <a
                            href={p.githubUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-mono text-primary hover:underline"
                          >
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
                            <span>{pickLang(lang, "مشاهده زنده", "عرض مباشر", "View Live")}</span>
                            <Icon name="external" size={12} />
                          </a>
                        ) : (
                          <span className="text-muted">
                            {p.deploymentStatus ?? pickLang(lang, "منتشر نشده", "غير منشور", "Not deployed")}
                          </span>
                        )}
                      </td>
                      <td className="py-3">
                        <div className="flex items-center gap-1.5">
                          <Link
                            href={`/projects/${p.id}#code`}
                            className="btn-secondary btn-sm !min-h-7 !px-2.5 !text-[11px]"
                          >
                            {pickLang(lang, "کد", "الكود", "Code")}
                          </Link>
                          <Link
                            href={`/projects/${p.id}#build`}
                            className="btn-ghost btn-sm !min-h-7 !px-2.5 !text-[11px]"
                          >
                            {pickLang(lang, "Build", "البناء", "Build")}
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
              <h2 className="text-base font-extrabold text-fg">
                {pickLang(
                  lang,
                  "بازرس اجراهای تیم ایجنت‌ها (Workflow Runs)",
                  "فاحص تشغيلات فريق الوكلاء (Workflow Runs)",
                  "Agent Team Workflow Runs Inspector",
                )}
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                {pickLang(
                  lang,
                  "مشاهدهٔ ریز مراحل، مدل‌های فراخوانی‌شده و خطاهای هر اجرای ایجنت",
                  "عرض تفاصيل المراحل والنماذج المستدعاة وأخطاء كل تشغيل",
                  "Inspect individual steps, invoked models, and error traces for each run",
                )}
              </p>
            </div>
            <div
              className="segmented"
              role="group"
              aria-label={pickLang(lang, "فیلتر وضعیت اجرا", "تصفية حالة التشغيل", "Filter run status")}
            >
              {(
                [
                  ["all", pickLang(lang, "همه", "الكل", "All")],
                  ["succeeded", pickLang(lang, "موفق", "ناجح", "Succeeded")],
                  ["failed", pickLang(lang, "ناموفق", "فاشل", "Failed")],
                  ["running", pickLang(lang, "در حال اجرا", "قيد التشغيل", "Running")],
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
              {pickLang(
                lang,
                "اجرایی با این فیلتر ثبت نشده است.",
                "لا توجد تشغيلات مطابقة لهذا الفلتر.",
                "No runs match this filter.",
              )}
            </p>
          ) : (
            <div className="space-y-3">
              {filteredRuns.map((run) => {
                const open = expandedRun === run.id;
                const badge = runStatusMeta(run.status, lang);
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
                        <span className="text-xs text-muted">· {kindLabel(run.kind, lang)}</span>
                        <span className="rounded bg-surface-3 px-1.5 py-0.5 font-mono text-[10px] text-fg-2" dir="ltr">
                          {run.provider}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-muted">
                        <span>
                          {pickLang(
                            lang,
                            `${formatLocalizedNumber(run.tasks.length, lang)} وظیفه`,
                            `${formatLocalizedNumber(run.tasks.length, lang)} مهام`,
                            `${formatLocalizedNumber(run.tasks.length, lang)} tasks`,
                          )}
                        </span>
                        <span>
                          {new Date(run.createdAt).toLocaleString(localeOf(lang), {
                            timeZone: lang === "fa" ? "Asia/Tehran" : "UTC",
                          })}
                        </span>
                        <Icon name="chevron-down" size={14} className={open ? "rotate-180 transition" : "transition"} />
                      </div>
                    </button>

                    {open && (
                      <div className="border-t border-line bg-surface p-4 text-xs">
                        {run.error && (
                          <div className="mb-3 rounded-xl border border-danger-line bg-danger-soft p-3 text-danger-fg" dir="auto">
                            <strong>{pickLang(lang, "خطای اجرا:", "خطأ التشغيل:", "Run error:")}</strong> {run.error}
                          </div>
                        )}
                        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          {run.tasks.map((task) => {
                            const translatedRole = agentRoleLabel(task.role, lang);
                            const taskDisplay = translatedRole !== task.role ? translatedRole : task.label;
                            return (
                              <div key={task.id} className="rounded-xl border border-line bg-surface-2 p-3">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold text-fg">{taskDisplay}</span>
                                  <span
                                    className={`text-[10px] font-bold ${
                                      task.status === "succeeded"
                                        ? "text-success-fg"
                                        : task.status === "failed"
                                          ? "text-danger-fg"
                                          : "text-info-fg"
                                    }`}
                                  >
                                    {runStatusMeta(task.status, lang).label}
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
                            );
                          })}
                        </div>
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-[11px] text-muted">
                          <span className="font-mono" dir="ltr">
                            run_id: {run.id} · attempts: {run.attempts}
                            {run.evaluationStatus ? ` · eval: ${run.evaluationStatus}` : ""}
                          </span>
                          <Link href={`/projects/${run.projectId}`} className="font-bold text-primary hover:underline">
                            {pickLang(
                              lang,
                              "باز کردن فضای کاری پروژه ←",
                              "فتح مساحة عمل المشروع ←",
                              "Open project workspace →",
                            )}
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
            <h2 className="text-base font-extrabold text-fg">
              {pickLang(
                lang,
                "وضعیت ارائه‌دهندگان هوش مصنوعی و کلیدهای شخصی (BYOK)",
                "حالة مزوّدي الذكاء الاصطناعي والمفاتيح الشخصية (BYOK)",
                "AI Provider Status & Personal Keys (BYOK)",
              )}
            </h2>
            <p className="mt-1 text-xs text-muted">
              {pickLang(
                lang,
                "منبع کلید فعال (شخصی BYOK یا مرکزی پلتفرم) و مدل انتخابی هر سرویس",
                "مصدر المفتاح النشط (شخصي BYOK أو مركزي للمنصة) والنموذج المختار لكل خدمة",
                "Active key source (personal BYOK or platform key) and active model per service",
              )}
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {data.providers.map((p) => (
                <div key={p.id} className="flex flex-col justify-between gap-2 rounded-xl border border-line bg-surface-2 p-3.5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-fg">{p.label}</span>
                      <span className={`badge ${p.available ? "badge-success" : "badge-danger"}`}>
                        {p.available
                          ? pickLang(lang, "در دسترس", "متاح", "Available")
                          : pickLang(lang, "غیرفعال", "غير متاح", "Unavailable")}
                      </span>
                    </div>
                    <div className="mt-1.5 font-mono text-[11px] text-muted" dir="ltr">
                      {p.model}
                    </div>
                  </div>
                  <span className="badge badge-brand self-start">
                    {p.source === "user"
                      ? pickLang(lang, "کلید شخصی (BYOK)", "مفتاح شخصي (BYOK)", "Personal Key (BYOK)")
                      : p.source === "platform"
                        ? pickLang(lang, "کلید مرکزی", "المفتاح المركزي", "Platform Key")
                        : pickLang(lang, "نیازمند کلید", "يتطلب مفتاحاً", "Key Required")}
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
                <h2 className="text-base font-extrabold text-fg">
                  {pickLang(
                    lang,
                    "سهمیه و مصرف حساب کاربری شما",
                    "حصتك واستهلاك حسابك",
                    "Your Account Quota & Usage",
                  )}
                </h2>
                <p className="mt-1 text-xs text-muted">
                  {pickLang(
                    lang,
                    "وضعیت مصرف ۵ ساعته، هفتگی و سقف پروژه‌های حساب شما. (مدیریت کاربران کل پلتفرم تنها برای مدیران سیستم فعال است.)",
                    "حالة الاستهلاك لـ ٥ ساعات وأسبوعياً وحدّ المشاريع لحسابك. (إدارة جميع مستخدمي المنصة متاحة لمديري النظام فقط.)",
                    "Your 5-hour quota, weekly usage, and project cap. (Platform-wide user management is restricted to admins.)",
                  )}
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
            <h2 className="text-base font-extrabold text-fg">
              {pickLang(
                lang,
                "نقاط پایانی API و وب‌هوک‌های پلتفرم",
                "نقاط نهاية API وويب‌هوك المنصة",
                "Platform API Endpoints & Webhooks",
              )}
            </h2>
            <p className="mt-1 text-xs text-muted">
              {pickLang(
                lang,
                "مسیرهای رسمی برای یکپارچه‌سازی، پایش سلامت و اتصال ایجنت استقرار VPS",
                "المسارات الرسمية للتكامل ومراقبة الصحة وربط وكيل نشر VPS",
                "Official endpoints for integrations, health monitoring, and VPS deployment agents",
              )}
            </p>
            <div className="mt-4 space-y-2">
              {API_ENDPOINTS.map((ep) => (
                <div
                  key={`${ep.method}:${ep.path}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 px-3.5 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2" dir="ltr">
                      <span className="rounded bg-primary-soft px-2 py-0.5 font-mono text-[10px] font-bold text-primary-soft-fg">
                        {ep.method}
                      </span>
                      <code className="font-mono text-xs font-semibold text-fg">{ep.path}</code>
                    </div>
                    <p className="mt-1 text-xs text-muted">{pickLang(lang, ep.fa, ep.ar, ep.en)}</p>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary btn-sm !min-h-7 !px-2.5 !text-[11px]"
                    onClick={() => copyText(ep.path, ep.path)}
                  >
                    <Icon name={copiedPath === ep.path ? "check" : "copy"} size={12} />
                    {copiedPath === ep.path
                      ? pickLang(lang, "کپی شد", "تم النسخ", "Copied")
                      : pickLang(lang, "کپی مسیر", "نسخ المسار", "Copy Path")}
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
            <h2 className="mb-3 text-base font-extrabold text-fg">
              {pickLang(
                lang,
                "وضعیت سلامت سرویس‌ها و پایگاه داده",
                "حالة صحة الخدمات وقاعدة البيانات",
                "Service & Database Health Status",
              )}
            </h2>
            <ServiceHealthPanel />
          </section>
        </div>
      )}
    </div>
  );
}
