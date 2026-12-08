"use client";

import type { ProjectView } from "@/lib/projects";
import type { AgentRole } from "@/lib/agents/contracts";
import { AGENT_STAGE_ESTIMATES } from "@/lib/platform/shared";
import { useLanguage } from "@/components/LanguageProvider";
import {
  agentRoleLabel,
  formatLocalizedNumber,
  formatLocalizedToman,
  pickLang,
  type AppLanguage,
} from "@/lib/i18n";
import { useState } from "react";
import { Button, Progress } from "glisse";
import { Icon, type IconName } from "../ui/Icon";
import { api } from "../api";

const ROLE_ICONS: Record<string, IconName> = {
  architect: "layers",
  designer: "pencil",
  frontend: "monitor",
  backend: "database",
  reviewer: "shield",
  debugger: "hammer",
  publisher: "git-branch",
};

function roleDescription(role: string, lang: AppLanguage): string | undefined {
  switch (role) {
    case "architect":
      return pickLang(
        lang,
        "قرارداد دقیق API، جدول‌های دیتابیس و ساختار بخش‌ها را از روی نقشه قفل می‌کند",
        "يثبّت عقود API وجداول قاعدة البيانات وهيكل الأقسام بدقة من الخطة",
        "Locks in API contracts, database schema, and module architecture from the spec",
      );
    case "designer":
      return pickLang(
        lang,
        "چیدمان موبایل و دسکتاپ، رنگ‌بندی و خوانایی فارسی را مشخص می‌کند",
        "يحدّد تخطيط الجوال وسطح المكتب والألوان ووضوح القراءة",
        "Defines responsive mobile/desktop layout, color system, and typography",
      );
    case "frontend":
      return pickLang(
        lang,
        "تمام صفحات، فرم‌ها، داده‌های نمونه و رابط کاربری را دقیقاً بر اساس نقشه می‌سازد",
        "يبني جميع الصفحات والنماذج والبيانات التجريبية وواجهة المستخدم وفق الخطة",
        "Builds all screens, forms, sample data, and interactive UI from the blueprint",
      );
    case "backend":
      return pickLang(
        lang,
        "مسیرهای API و جداول امن پایگاه داده را هماهنگ با رابط کاربری می‌سازد",
        "ينشئ مسارات API وجداول قاعدة البيانات الآمنة بتوافق تام مع الواجهة",
        "Implements API routes and secure database tables aligned with the UI",
      );
    case "reviewer":
      return pickLang(
        lang,
        "کیفیت ظاهر، عملکرد و انطباق با خواستهٔ شما را بازبینی می‌کند",
        "يراجع جودة التصميم والأداء وتطابق المنتج مع متطلباتك",
        "Reviews UI quality, behavior, and alignment with your requirements",
      );
    case "debugger":
      return pickLang(
        lang,
        "خطاهای شناسایی‌شده توسط کامپایلر را به‌صورت دقیق و هدفمند اصلاح می‌کند",
        "يصلح الأخطاء المكتشفة من المجمّع بدقة وبشكل مستهدف",
        "Diagnoses and fixes compiler or runtime errors with targeted patches",
      );
    case "publisher":
      return pickLang(
        lang,
        "نسخهٔ تأییدشده را در مخزن GitHub ثبت می‌کند",
        "ينشر النسخة المعتمدة في مستودع GitHub",
        "Commits and pushes the verified version to your GitHub repository",
      );
    default:
      return undefined;
  }
}

function workflowKindLabel(kind: string, lang: AppLanguage): string {
  switch (kind) {
    case "spec":
      return pickLang(lang, "تحلیل ایده و تهیهٔ نقشهٔ محصول", "تحليل الفكرة وإعداد خطة المنتج", "Idea analysis & product spec");
    case "code":
      return pickLang(lang, "طراحی و ساخت محصول", "تصميم وبناء المنتج", "Product design & build");
    case "edit":
      return pickLang(lang, "اعمال تغییرات درخواستی شما روی محصول", "تطبيق تعديلاتك المطلوبة على المنتج", "Applying your requested edits");
    case "fix":
      return pickLang(lang, "عیب‌یابی و اصلاح خودکار خطا", "تشخيص وإصلاح الأخطاء تلقائياً", "Auto-heal debugging & repair");
    default:
      return pickLang(lang, "هماهنگی متخصصان برای ساخت پروژه", "تنسيق المتخصصين لبناء المشروع", "Coordinating AI specialists to build your project");
  }
}

function workflowStatusLabel(status: string, lang: AppLanguage): string {
  switch (status) {
    case "pending":
      return pickLang(lang, "در نوبت", "في الانتظار", "Pending");
    case "queued":
      return pickLang(lang, "در صف", "في الطابور", "Queued");
    case "running":
      return pickLang(lang, "در حال کار", "قيد التنفيذ", "Running");
    case "succeeded":
      return pickLang(lang, "انجام شد", "مكتمل", "Completed");
    case "failed":
      return pickLang(lang, "نیاز به بررسی", "يحتاج مراجعة", "Needs review");
    case "cancelled":
      return pickLang(lang, "متوقف شد", "تم الإيقاف", "Cancelled");
    default:
      return status;
  }
}

function friendlyCheckName(name: string, lang: AppLanguage): string {
  const staticMap: Record<string, [string, string, string]> = {
    typecheck: ["بررسی ساختار TypeScript و JSX", "فحص بنية TypeScript و JSX", "TypeScript & JSX typecheck"],
    "entry-exports": ["بررسی فایل‌های ورودی اصلی", "فحص ملفات الدخول الرئيسية", "Entry-point exports check"],
    "relative-imports": ["بررسی ایمپورت‌های داخلی فایل‌ها", "فحص الاستيرادات الداخلية للملفات", "Relative imports resolution"],
    "api-alignment": ["هماهنگی مسیرهای API فرانت‌اند و سرور", "توافق مسارات API بين الواجهة والخادم", "Frontend & API route alignment"],
    "backend-typecheck": ["بررسی صحت بخش سرور", "فحص صحة كود الخادم", "Backend typecheck"],
    build: ["ساخت نسخهٔ نهایی قابل اجرا", "بناء النسخة النهائية القابلة للتشغيل", "Production bundle build"],
    "metro-export": ["آماده‌سازی خروجی اندروید", "تجهيز حزمة أندرويد", "Android Metro export"],
    "database-schema": ["ساخت و آزمایش جدول‌های پایگاه داده", "إنشاء واختبار جداول قاعدة البيانات", "Database schema verification"],
    "render-desktop": ["اجرای واقعی برنامه در نمای دسکتاپ", "تشغيل التطبيق فعلياً على سطح المكتب", "Live desktop render"],
    "layout-desktop": ["تناسب چیدمان در دسکتاپ (بدون بیرون‌زدگی)", "تناسق التخطيط على سطح المكتب (دون تجاوز)", "Desktop layout overflow check"],
    "runtime-desktop": ["کارکرد بدون خطا در دسکتاپ", "تشغيل خالٍ من الأخطاء على سطح المكتب", "Zero runtime errors (desktop)"],
    "render-mobile": ["اجرای واقعی برنامه در نمای موبایل", "تشغيل التطبيق فعلياً على الجوال", "Live mobile render"],
    "layout-mobile": ["تناسب چیدمان در موبایل (بدون بیرون‌زدگی)", "تناسق التخطيط على الجوال (دون تجاوز)", "Mobile layout overflow check"],
    "runtime-mobile": ["کارکرد بدون خطا در موبایل", "تشغيل خالٍ من الأخطاء على الجوال", "Zero runtime errors (mobile)"],
    "native-visual": ["پیش‌نمایش بومی شبیه‌ساز اندروید", "المعاينة الأصلية لمحاكي أندرويد", "Android native visual preview"],
    "source-contract": ["بررسی استاندارد فایل‌ها و کتابخانه‌ها", "فحص معايير الملفات والمكتبات", "Source contract & packages check"],
    "security-scan": ["بررسی امنیتی کد (SQL، XSS و کلیدهای محرمانه)", "الفحص الأمني للكود (SQL و XSS والمفاتيح السرية)", "Security scan (SQL, XSS & secrets)"],
    render: ["آماده‌سازی فایل‌های پروژه", "تجهيز ملفات المشروع", "Project file rendering"],
    browser: ["اجرای مرورگر آزمایشی", "تشغيل متصفح الاختبار", "Headless browser check"],
  };
  const found = staticMap[name];
  if (found) return pickLang(lang, found[0], found[1], found[2]);
  if (name.startsWith("desktop: ")) {
    const flow = name.slice("desktop: ".length);
    return pickLang(lang, `آزمایش مسیر کاربری دسکتاپ (${flow})`, `اختبار مسار سطح المكتب (${flow})`, `Desktop flow test (${flow})`);
  }
  if (name.startsWith("mobile: ")) {
    const flow = name.slice("mobile: ".length);
    return pickLang(lang, `آزمایش مسیر کاربری موبایل (${flow})`, `اختبار مسار الجوال (${flow})`, `Mobile flow test (${flow})`);
  }
  return name;
}

function plannedRolesFor(kind: string, needsBackend: boolean): string[] {
  if (kind === "spec") return ["architect"];
  if (kind === "fix") return ["debugger"];
  return needsBackend ? ["architect", "frontend", "backend"] : ["frontend"];
}

function taskStageTitle(task: { key?: string; role: string }, lang: AppLanguage): string {
  if (task.key === "frontend-foundation") {
    return pickLang(
      lang,
      "اسکلت پایه رابط کاربری (خودکار و رایگان)",
      "الهيكل الأساسي للواجهة (تلقائي ومجاني)",
      "UI foundation scaffold (instant & free)",
    );
  }
  if (task.key === "frontend") {
    return pickLang(lang, "ساخت صفحات و تعاملات برنامه", "بناء صفحات وتفاعلات التطبيق", "Building screens & interactions");
  }
  if (task.key?.startsWith("repair-")) {
    return pickLang(lang, "ترمیم خودکار خطای کامپایلر", "إصلاح تلقائي لأخطاء المجمّع", "Auto-healing compiler errors");
  }
  if (task.role === "publisher") {
    return pickLang(lang, "منتشرکننده GitHub", "ناشر GitHub", "GitHub Publisher");
  }
  return agentRoleLabel(task.role, lang);
}

function taskStageDescription(task: { key?: string; role: string }, lang: AppLanguage): string | undefined {
  if (task.key === "frontend-foundation") {
    return pickLang(
      lang,
      "تولید آنی ساختار پایه، انواع داده و ناوبری از روی نقشه بدون مصرف توکن",
      "إنشاء فوري للبنية الأساسية وأنواع البيانات والتنقل من الخطة دون استهلاك رموز",
      "Instant generation of base layout, types, and navigation from the spec at 0 token cost",
    );
  }
  return roleDescription(task.role, lang);
}

export function AgentTeamPanel({
  workflow,
  base,
  cost,
  needsBackend = false,
  onResume,
}: {
  workflow: ProjectView["workflow"];
  base: string;
  cost: ProjectView["cost"];
  needsBackend?: boolean;
  onResume?: () => void;
}) {
  const { lang } = useLanguage();
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const [expandedDone, setExpandedDone] = useState(false);
  if (!workflow) return null;

  const report = workflow.evaluation?.report as
    | {
        review?: {
          summary: string;
          issues: { severity: string; evidence: string; fix: string }[];
        };
        verification?: {
          checks: { name: string; status: string; detail: string }[];
        };
      }
    | undefined;

  const active = ["queued", "running"].includes(workflow.status);
  const planned = plannedRolesFor(workflow.kind, needsBackend);
  const recordedRoles = new Set(workflow.tasks.map((task) => task.role));

  // Merge recorded tasks with upcoming planned stages while active so the progress bar doesn't jump backwards.
  const displayTasks = [
    ...workflow.tasks,
    ...(active
      ? planned
          .filter((role) => !recordedRoles.has(role))
          .map((role) => ({
            id: `planned-${role}`,
            role,
            status: "pending",
            error: null,
            model: null,
          }))
      : []),
  ];

  const completed = displayTasks.filter((task) => task.status === "succeeded").length;
  const runningTask = displayTasks.find((task) => task.status === "running");

  const settlementPending = cost.heldCalls > 0;
  const verificationPending = Boolean(
    workflow.status === "succeeded" && workflow.evaluation && workflow.evaluation.status !== "passed",
  );
  const statusLabel =
    workflow.status === "succeeded" && (settlementPending || verificationPending)
      ? settlementPending
        ? pickLang(lang, "در انتظار تسویه", "بانتظار التسوية", "Pending settlement")
        : pickLang(lang, "در انتظار تأیید", "بانتظار التحقق", "Pending verification")
      : workflowStatusLabel(workflow.status, lang);

  const badge =
    workflow.status === "failed"
      ? "badge-danger"
      : active
        ? "badge-info"
        : workflow.status === "succeeded"
          ? settlementPending || verificationPending
            ? "badge-warning"
            : "badge-success"
          : "";

  const passedChecks = report?.verification?.checks.filter((c) => c.status === "passed").length ?? 0;
  const totalChecks = report?.verification?.checks.filter((c) => c.status !== "skipped").length ?? 0;
  const canCompact =
    workflow.status === "succeeded" &&
    !settlementPending &&
    !verificationPending &&
    workflow.screenshots.length === 0;
  const pct = displayTasks.length > 0 ? Math.round((completed / displayTasks.length) * 100) : 0;

  if (canCompact && !expandedDone) {
    return (
      <section
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-success-line/70 bg-success-soft/40 px-4 py-3 text-xs"
        aria-label={pickLang(lang, "خلاصه تیم هوشمند", "ملخص الفريق الذكي", "AI team summary")}
      >
        <div className="flex items-center gap-2.5">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-success text-white">
            <Icon name="check" size={14} />
          </span>
          <div>
            <strong className="font-bold text-fg">
              {pickLang(
                lang,
                `${workflowKindLabel(workflow.kind, lang)} با موفقیت تکمیل شد`,
                `اكتمل ${workflowKindLabel(workflow.kind, lang)} بنجاح`,
                `${workflowKindLabel(workflow.kind, lang)} completed successfully`,
              )}
            </strong>
            <span className="ms-2 text-muted">
              (
              {pickLang(
                lang,
                `${formatLocalizedNumber(completed, lang)} مرحله`,
                `${formatLocalizedNumber(completed, lang)} مراحل`,
                `${formatLocalizedNumber(completed, lang)} stages`,
              )}
              {totalChecks > 0
                ? pickLang(
                    lang,
                    ` · ${formatLocalizedNumber(passedChecks, lang)} از ${formatLocalizedNumber(totalChecks, lang)} بررسی فنی تأیید شد`,
                    ` · تم التحقق من ${formatLocalizedNumber(passedChecks, lang)} من أصل ${formatLocalizedNumber(totalChecks, lang)} فحص تقني`,
                    ` · ${formatLocalizedNumber(passedChecks, lang)}/${formatLocalizedNumber(totalChecks, lang)} checks passed`,
                  )
                : ""}
              )
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpandedDone(true)}
          className="btn-ghost btn-sm text-xs font-semibold text-fg-2"
        >
          <span>{pickLang(lang, "مشاهده جزئیات مراحل", "عرض تفاصيل المراحل", "View stage details")}</span>
          <Icon name="chevron-down" size={14} />
        </button>
      </section>
    );
  }

  return (
    <section
      className={`panel p-4 sm:p-5 shadow-xs ${active ? "beam-surface beam-active" : ""}`}
      aria-label={pickLang(lang, "تیم تخصصی هوش مصنوعی", "فريق الذكاء الاصطناعي المتخصص", "AI engineering team")}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="agent-panel-heading">
          <span className="agent-panel-avatar">
            <Icon name="sparkles" size={18} />
          </span>
          <div>
            <h2 className="text-sm font-bold text-fg">
              {pickLang(lang, "تیم هوشمند ساخت محصول شما", "فريق الذكاء الاصطناعي لبناء منتجك", "Your AI Product Engineering Team")}
            </h2>
            <p className="mt-0.5 text-xs text-muted">{workflowKindLabel(workflow.kind, lang)}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span role="status" className={`badge ${badge}`}>
            {statusLabel}
          </span>
          {canCompact && (
            <button
              type="button"
              onClick={() => setExpandedDone(false)}
              className="btn-ghost btn-sm text-xs text-muted"
            >
              {pickLang(lang, "بستن", "إغلاق", "Collapse")}
            </button>
          )}
        </div>
      </div>

      {active && (
        <div className="mt-3 rounded-xl border border-primary-line bg-primary-soft/60 px-3.5 py-2.5 text-xs leading-6 text-fg">
          {workflow.status === "queued" ? (
            <span>
              {pickLang(
                lang,
                <>
                  درخواست شما در نوبت قرار گرفت و به‌زودی شروع می‌شود. <strong>نیازی به باز نگه داشتن این صفحه نیست</strong>؛ کار در پس‌زمینه ادامه پیدا می‌کند.
                </>,
                <>
                  تم وضع طلبك في الطابور وسيبدأ قريباً. <strong>لا حاجة لإبقاء هذه الصفحة مفتوحة</strong>؛ يستمر العمل في الخلفية.
                </>,
                <>
                  Your request is queued and will start shortly. <strong>You don&apos;t need to keep this page open</strong> — work continues in the background.
                </>,
              )}
            </span>
          ) : runningTask ? (
            <span>
              {pickLang(
                lang,
                <>
                  هم‌اکنون <strong>{taskStageTitle(runningTask, lang)}</strong> مشغول کار است:{" "}
                  {taskStageDescription(runningTask, lang) ?? "در حال پیشبرد مرحلهٔ فعلی"}. می‌توانید با خیال راحت صفحه را ببندید و بعداً برگردید.
                </>,
                <>
                  يعمل الآن <strong>{taskStageTitle(runningTask, lang)}</strong>:{" "}
                  {taskStageDescription(runningTask, lang) ?? "جارٍ تنفيذ المرحلة الحالية"}. يمكنك إغلاق الصفحة والعودة لاحقاً بأمان.
                </>,
                <>
                  Currently running <strong>{taskStageTitle(runningTask, lang)}</strong>:{" "}
                  {taskStageDescription(runningTask, lang) ?? "advancing the current stage"}. You can safely leave this page and return later.
                </>,
              )}
            </span>
          ) : (
            <span>
              {pickLang(
                lang,
                "تیم در حال آماده‌سازی مرحلهٔ بعدی است…",
                "يقوم الفريق بتجهيز المرحلة التالية…",
                "The team is preparing the next stage…",
              )}
            </span>
          )}
        </div>
      )}

      {displayTasks.length > 0 && (
        <div className="mt-3">
          <div className="agent-progress-label">
            <span>{pickLang(lang, "پیشرفت مراحل کار تیم", "تقدّم مراحل عمل الفريق", "Team stage progress")}</span>
            <span>
              {pickLang(
                lang,
                `${formatLocalizedNumber(completed, lang)} از ${formatLocalizedNumber(displayTasks.length, lang)} مرحله انجام شده`,
                `${formatLocalizedNumber(completed, lang)} من ${formatLocalizedNumber(displayTasks.length, lang)} مراحل مكتملة`,
                `${formatLocalizedNumber(completed, lang)} of ${formatLocalizedNumber(displayTasks.length, lang)} stages completed`,
              )}
            </span>
          </div>
          {active ? (
            <div
              className="pipeline-energy-bar mt-1.5"
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={pickLang(lang, "پیشرفت مراحل کار تیم", "تقدّم مراحل عمل الفريق", "Team stage progress")}
            >
              <div className="pipeline-energy-fill" style={{ width: `${Math.max(12, pct)}%` }} />
            </div>
          ) : (
            <Progress
              value={completed}
              max={displayTasks.length}
              aria-label={pickLang(lang, "پیشرفت مراحل کار تیم", "تقدّم مراحل عمل الفريق", "Team stage progress")}
            />
          )}
        </div>
      )}

      <ol className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {displayTasks.map((task) => {
          const desc = taskStageDescription(task, lang);
          return (
            <li
              key={task.id}
              className={`agent-task ${task.status === "pending" ? "opacity-65" : ""}`}
              data-status={task.status}
            >
              <span className="agent-task-icon">
                {task.status === "running" ? (
                  <span className="spinner !size-3" />
                ) : (
                  <Icon
                    name={
                      task.status === "succeeded"
                        ? "check"
                        : task.status === "failed"
                          ? "alert-circle"
                          : (ROLE_ICONS[task.role] ?? "sparkles")
                    }
                    size={14}
                    className={
                      task.status === "succeeded" ? "text-success-fg" : task.status === "failed" ? "text-danger-fg" : ""
                    }
                  />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="min-w-0 flex-1 font-semibold leading-6 text-fg">
                    {taskStageTitle(task, lang)}
                  </span>
                  <span
                    className={`shrink-0 text-[10px] font-medium ${
                      task.status === "failed"
                        ? "text-danger-fg"
                        : task.status === "succeeded"
                          ? "text-success-fg"
                          : task.status === "running"
                            ? "text-primary-soft-fg"
                            : "text-muted"
                    }`}
                  >
                    {workflowStatusLabel(task.status, lang)}
                  </span>
                </div>
                {desc && <p className="mt-0.5 text-[11px] leading-5 text-muted">{desc}</p>}
                <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[10px]">
                  {task.status === "succeeded" ? (
                    <span className="inline-flex items-center gap-1 rounded bg-success-soft px-1.5 py-0.5 font-semibold text-success-fg">
                      <Icon name="check" size={10} />
                      {pickLang(lang, "ذخیره‌شده (Checkpoint)", "محفوظ (Checkpoint)", "Saved (Checkpoint)")}
                    </span>
                  ) : AGENT_STAGE_ESTIMATES[task.role as AgentRole] ? (
                    <span className="text-faint">
                      {pickLang(
                        lang,
                        `زمان تقریبی: ${formatLocalizedNumber(AGENT_STAGE_ESTIMATES[task.role as AgentRole].minSec, lang)}–${formatLocalizedNumber(AGENT_STAGE_ESTIMATES[task.role as AgentRole].maxSec, lang)} ثانیه`,
                        `الوقت التقريبي: ${formatLocalizedNumber(AGENT_STAGE_ESTIMATES[task.role as AgentRole].minSec, lang)}–${formatLocalizedNumber(AGENT_STAGE_ESTIMATES[task.role as AgentRole].maxSec, lang)} ثانية`,
                        `Est. time: ${formatLocalizedNumber(AGENT_STAGE_ESTIMATES[task.role as AgentRole].minSec, lang)}–${formatLocalizedNumber(AGENT_STAGE_ESTIMATES[task.role as AgentRole].maxSec, lang)}s`,
                      )}
                    </span>
                  ) : (
                    <span />
                  )}
                  {task.model && (
                    <span className="truncate font-mono text-faint" dir="ltr">
                      {task.model}
                    </span>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      {workflow.status === "failed" && onResume && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning-line bg-warning-soft/70 px-4 py-3 text-xs">
          <div className="text-warning-fg">
            <strong>
              {pickLang(
                lang,
                "بازیابی هوشمند از نقطه ذخیره (Checkpoint):",
                "الاستئناف الذكي من نقطة الحفظ (Checkpoint):",
                "Smart Checkpoint Recovery:",
              )}
            </strong>{" "}
            {completed > 0
              ? pickLang(
                  lang,
                  `${formatLocalizedNumber(completed, lang)} مرحله انجام‌شده ذخیره شده است؛ می‌توانید بدون از دست رفتن اطلاعات، از همین مرحله ادامه دهید.`,
                  `تم حفظ ${formatLocalizedNumber(completed, lang)} مراحل مكتملة؛ يمكنك المتابعة من هنا دون فقدان أي تقدّم.`,
                  `${formatLocalizedNumber(completed, lang)} completed stages are saved; you can resume right from here without losing progress.`,
                )
              : pickLang(
                  lang,
                  "می‌توانید اجرای تیم را دوباره از همین مرحله آغاز کنید.",
                  "يمكنك إعادة تشغيل الفريق من هذه المرحلة.",
                  "You can restart the AI team from this stage.",
                )}
          </div>
          <Button
            type="button"
            variant="filled"
            size="md"
            icon={<Icon name="refresh" size={14} />}
            className="min-h-11 shrink-0 text-xs font-bold"
            onClick={onResume}
          >
            {pickLang(lang, "بازیابی و ادامه از همین مرحله", "الاستئناف والمتابعة من هذه المرحلة", "Resume from checkpoint")}
          </Button>
        </div>
      )}

      {workflow.screenshots.length > 0 && (
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-fg">
              {pickLang(
                lang,
                "پیش‌نمایش واقعی ثبت‌شده توسط تیم آزمایش:",
                "معاينة حقيقية التقطها فريق الاختبار:",
                "Real screenshots captured by QA:",
              )}
            </span>
            <span className="text-[11px] text-muted">
              {pickLang(lang, "برای بزرگ‌نمایی روی تصویر کلیک کنید", "انقر على الصورة للتكبير", "Click an image to zoom")}
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {workflow.screenshots.map((s) => (
              <a
                key={`${s.taskId}-${s.name}`}
                href={`${base}/workflow?task=${s.taskId}&screenshot=${encodeURIComponent(s.name)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="group overflow-hidden rounded-xl border border-line bg-surface-2 transition hover:border-primary-line"
              >
                <img
                  loading="lazy"
                  alt={
                    s.name === "mobile"
                      ? pickLang(lang, "تصویر واقعی برنامه در نمای موبایل", "لقطة حقيقية للتطبيق في عرض الجوال", "Live app mobile screenshot")
                      : pickLang(lang, "تصویر واقعی برنامه در نمای دسکتاپ", "لقطة حقيقية للتطبيق في عرض سطح المكتب", "Live app desktop screenshot")
                  }
                  src={`${base}/workflow?task=${s.taskId}&screenshot=${encodeURIComponent(s.name)}`}
                  className="aspect-video w-full object-cover object-top"
                />
                <div className="flex items-center justify-between px-3 py-2 text-xs text-fg-2 group-hover:text-primary">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Icon name={s.name === "mobile" ? "smartphone" : "monitor"} size={13} />
                    {s.name === "mobile"
                      ? pickLang(lang, "نمای موبایل", "عرض الجوال", "Mobile view")
                      : pickLang(lang, "نمای دسکتاپ", "عرض سطح المكتب", "Desktop view")}
                  </span>
                  <Icon name="external" size={12} />
                </div>
              </a>
            ))}
          </div>
        </div>
      )}

      {report && (
        <details className="mt-4 rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-xs">
          <summary className="flex items-center justify-between gap-2 cursor-pointer font-semibold text-fg">
            <span className="inline-flex items-center gap-1.5">
              <Icon
                name={workflow.evaluation?.status === "passed" ? "check-circle" : "info"}
                size={14}
                className={workflow.evaluation?.status === "passed" ? "text-success-fg" : "text-warning-fg"}
              />
              {pickLang(lang, "جزئیات بازبینی کد", "تفاصيل مراجعة الكود", "Code review & verification details")}
              {totalChecks > 0 && (
                <span className="text-[11px] font-normal text-muted">
                  (
                  {pickLang(
                    lang,
                    `${formatLocalizedNumber(passedChecks, lang)} از ${formatLocalizedNumber(totalChecks, lang)} آزمون موفق`,
                    `${formatLocalizedNumber(passedChecks, lang)} من ${formatLocalizedNumber(totalChecks, lang)} اختبار ناجح`,
                    `${formatLocalizedNumber(passedChecks, lang)}/${formatLocalizedNumber(totalChecks, lang)} checks passed`,
                  )}
                  )
                </span>
              )}
            </span>
            <Icon name="chevron-down" size={14} className="text-muted" />
          </summary>
          <p className="mt-2 leading-6 text-muted">
            {workflow.evaluation?.status === "passed"
              ? totalChecks > 0
                ? pickLang(
                    lang,
                    `کد پروژه توسط کامپایلر TypeScript و بررسی‌کنندهٔ خودکار (${formatLocalizedNumber(passedChecks, lang)} از ${formatLocalizedNumber(totalChecks, lang)} آزمون) تأیید شد.`,
                    `تم التحقق من كود المشروع عبر مجمّع TypeScript والمدقّق التلقائي (${formatLocalizedNumber(passedChecks, lang)} من ${formatLocalizedNumber(totalChecks, lang)} اختبار).`,
                    `Project code passed TypeScript compilation and automated verification (${formatLocalizedNumber(passedChecks, lang)}/${formatLocalizedNumber(totalChecks, lang)} checks).`,
                  )
                : pickLang(lang, "بازبینی کد تکمیل و تأیید شد.", "اكتملت مراجعة الكود وتم اعتمادها.", "Code review completed and approved.")
              : pickLang(
                  lang,
                  "برخی موارد در بررسی فنی علامت‌گذاری شده‌اند و برای اصلاح ثبت شدند.",
                  "تم رصد بعض الملاحظات في الفحص التقني وتسجيلها للإصلاح.",
                  "Some items were flagged during verification and logged for repair.",
                )}
          </p>
          <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {report.verification?.checks.map((check, index) => (
              <div key={index} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5">
                <span className="truncate text-fg-2">{friendlyCheckName(check.name, lang)}</span>
                <span
                  className={`shrink-0 font-semibold ${
                    check.status === "passed"
                      ? "text-success-fg"
                      : check.status === "skipped"
                        ? "text-muted"
                        : "text-danger-fg"
                  }`}
                >
                  {check.status === "passed"
                    ? pickLang(lang, "موفق", "ناجح", "Passed")
                    : check.status === "skipped"
                      ? pickLang(lang, "رد شده", "متجاوز", "Skipped")
                      : pickLang(lang, "ناموفق", "فشل", "Failed")}
                </span>
              </div>
            ))}
          </div>
          {Boolean(report.review?.issues.length) && (
            <p className="mt-2 leading-6 text-muted">
              {pickLang(
                lang,
                "نکات بازبینی کیفیت برای پیگیری خودکار تیم ثبت شده‌اند.",
                "تم تسجيل ملاحظات مراجعة الجودة للمتابعة التلقائية من الفريق.",
                "Quality review notes have been logged for automated follow-up.",
              )}
            </p>
          )}
        </details>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-[11px] leading-6 text-muted" aria-live="polite">
        <span>
          {cost.pricedCalls
            ? pickLang(
                lang,
                `هزینهٔ تخمینی مصرف هوش مصنوعی: ${formatLocalizedToman(cost.estimatedToman, lang)}`,
                `التكلفة التقديرية لاستخدام الذكاء الاصطناعي: ${formatLocalizedToman(cost.estimatedToman, lang)}`,
                `Estimated AI usage cost: ${formatLocalizedToman(cost.estimatedToman, lang)}`,
              )
            : pickLang(lang, "هزینهٔ تخمینی ثبت‌شده ندارد", "لا توجد تكلفة تقديرية مسجّلة", "No estimated cost recorded")}
          {cost.unpricedCalls > 0 &&
            pickLang(
              lang,
              ` · ${formatLocalizedNumber(cost.unpricedCalls, lang)} درخواست بدون نرخ تأییدشده`,
              ` · ${formatLocalizedNumber(cost.unpricedCalls, lang)} طلب بدون تسعيرة معتمدة`,
              ` · ${formatLocalizedNumber(cost.unpricedCalls, lang)} unpriced calls`,
            )}
          {cost.heldCalls > 0 &&
            pickLang(
              lang,
              ` · ${formatLocalizedNumber(cost.heldCalls, lang)} درخواست در حال تسویه`,
              ` · ${formatLocalizedNumber(cost.heldCalls, lang)} طلب قيد التسوية`,
              ` · ${formatLocalizedNumber(cost.heldCalls, lang)} pending settlement`,
            )}
          {pickLang(lang, " (برآورد غیرنهایی)", " (تقدير غير نهائي)", " (non-final estimate)")}
        </span>

        {active && (
          <Button
            type="button"
            destructive
            size="sm"
            loading={cancelling}
            icon={<Icon name="x" size={14} />}
            className="text-xs font-semibold"
            onClick={async () => {
              setCancelling(true);
              setCancelError("");
              try {
                await api(`${base}/workflow`, { method: "DELETE" });
              } catch (error) {
                setCancelError(
                  error instanceof Error
                    ? error.message
                    : pickLang(
                        lang,
                        "توقف تیم انجام نشد؛ دوباره تلاش کنید.",
                        "تعذّر إيقاف الفريق؛ يرجى المحاولة مرة أخرى.",
                        "Could not stop the workflow; please try again.",
                      ),
                );
              } finally {
                setCancelling(false);
              }
            }}
          >
            {cancelling
              ? pickLang(lang, "در حال توقف…", "جارٍ الإيقاف…", "Stopping…")
              : pickLang(lang, "توقف اجرای تیم", "إيقاف عمل الفريق", "Stop team run")}
          </Button>
        )}
      </div>

      {cancelError && (
        <p role="alert" className="mt-2 text-xs leading-6 text-danger-fg">
          {cancelError}
        </p>
      )}
    </section>
  );
}
