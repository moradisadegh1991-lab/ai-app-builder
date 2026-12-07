"use client";

import type { ProjectView } from "@/lib/projects";
import { AGENT_LABELS, type AgentRole } from "@/lib/agents/contracts";
import { AGENT_STAGE_ESTIMATES } from "@/lib/platform/shared";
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

const ROLE_DESCRIPTIONS: Record<string, string> = {
  architect: "قرارداد دقیق API، جدول‌های دیتابیس و ساختار بخش‌ها را از روی نقشه قفل می‌کند",
  designer: "چیدمان موبایل و دسکتاپ، رنگ‌بندی و خوانایی فارسی را مشخص می‌کند",
  frontend: "تمام صفحات، فرم‌ها، داده‌های نمونه و رابط کاربری را دقیقاً بر اساس نقشه می‌سازد",
  backend: "مسیرهای API و جداول امن پایگاه داده را هماهنگ با رابط کاربری می‌سازد",
  reviewer: "کیفیت ظاهر، عملکرد و انطباق با خواستهٔ شما را بازبینی می‌کند",
  debugger: "خطاهای شناسایی‌شده توسط کامپایلر را به‌صورت دقیق و هدفمند اصلاح می‌کند",
  publisher: "نسخهٔ تأییدشده را در مخزن GitHub ثبت می‌کند",
};

const WORKFLOW_KIND_LABELS: Record<string, string> = {
  spec: "تحلیل ایده و تهیهٔ نقشهٔ محصول",
  code: "طراحی و ساخت محصول",
  edit: "اعمال تغییرات درخواستی شما روی محصول",
  fix: "عیب‌یابی و اصلاح خودکار خطا",
};

const STATUS: Record<string, string> = {
  pending: "در نوبت",
  queued: "در صف",
  running: "در حال کار",
  succeeded: "انجام شد",
  failed: "نیاز به بررسی",
  cancelled: "متوقف شد",
};

function friendlyCheckName(name: string): string {
  const staticMap: Record<string, string> = {
    typecheck: "بررسی ساختار TypeScript و JSX",
    "entry-exports": "بررسی فایل‌های ورودی اصلی",
    "relative-imports": "بررسی ایمپورت‌های داخلی فایل‌ها",
    "api-alignment": "هماهنگی مسیرهای API فرانت‌اند و سرور",
    "backend-typecheck": "بررسی صحت بخش سرور",
    build: "ساخت نسخهٔ نهایی قابل اجرا",
    "metro-export": "آماده‌سازی خروجی اندروید",
    "database-schema": "ساخت و آزمایش جدول‌های پایگاه داده",
    "render-desktop": "اجرای واقعی برنامه در نمای دسکتاپ",
    "layout-desktop": "تناسب چیدمان در دسکتاپ (بدون بیرون‌زدگی)",
    "runtime-desktop": "کارکرد بدون خطا در دسکتاپ",
    "render-mobile": "اجرای واقعی برنامه در نمای موبایل",
    "layout-mobile": "تناسب چیدمان در موبایل (بدون بیرون‌زدگی)",
    "runtime-mobile": "کارکرد بدون خطا در موبایل",
    "native-visual": "پیش‌نمایش بومی شبیه‌ساز اندروید",
    "source-contract": "بررسی استاندارد فایل‌ها و کتابخانه‌ها",
    "security-scan": "بررسی امنیتی کد (SQL، XSS و کلیدهای محرمانه)",
    render: "آماده‌سازی فایل‌های پروژه",
    browser: "اجرای مرورگر آزمایشی",
  };
  if (staticMap[name]) return staticMap[name]!;
  if (name.startsWith("desktop: ")) return `آزمایش مسیر کاربری دسکتاپ (${name.slice("desktop: ".length)})`;
  if (name.startsWith("mobile: ")) return `آزمایش مسیر کاربری موبایل (${name.slice("mobile: ".length)})`;
  return name;
}

function plannedRolesFor(kind: string, needsBackend: boolean): string[] {
  if (kind === "spec") return ["architect"];
  if (kind === "fix") return ["debugger"];
  return needsBackend ? ["architect", "frontend", "backend"] : ["frontend"];
}

function taskStageTitle(task: { key?: string; role: string }): string {
  if (task.key === "frontend-foundation") return "اسکلت پایه رابط کاربری (خودکار و رایگان)";
  if (task.key === "frontend") return "ساخت صفحات و تعاملات برنامه";
  if (task.key?.startsWith("repair-")) return "ترمیم خودکار خطای کامپایلر";
  return AGENT_LABELS[task.role as keyof typeof AGENT_LABELS] ?? task.role;
}

function taskStageDescription(task: { key?: string; role: string }): string | undefined {
  if (task.key === "frontend-foundation") {
    return "تولید آنی ساختار پایه، انواع داده و ناوبری از روی نقشه بدون مصرف توکن";
  }
  return ROLE_DESCRIPTIONS[task.role];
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
        ? "در انتظار تسویه"
        : "در انتظار تأیید"
      : (STATUS[workflow.status] ?? workflow.status);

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
        aria-label="خلاصه تیم هوشمند"
      >
        <div className="flex items-center gap-2.5">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-success text-white">
            <Icon name="check" size={14} />
          </span>
          <div>
            <strong className="font-bold text-fg">
              {WORKFLOW_KIND_LABELS[workflow.kind] ?? "ساخت هوشمند"} با موفقیت تکمیل شد
            </strong>
            <span className="ms-2 text-muted">
              ({completed.toLocaleString("fa-IR")} مرحله
              {totalChecks > 0
                ? ` · ${passedChecks.toLocaleString("fa-IR")} از ${totalChecks.toLocaleString("fa-IR")} بررسی فنی تأیید شد`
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
          <span>مشاهده جزئیات مراحل</span>
          <Icon name="chevron-down" size={14} />
        </button>
      </section>
    );
  }

  return (
    <section
      className={`panel p-4 sm:p-5 shadow-xs ${active ? "beam-surface beam-active" : ""}`}
      aria-label="تیم تخصصی هوش مصنوعی"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="agent-panel-heading">
          <span className="agent-panel-avatar">
            <Icon name="sparkles" size={18} />
          </span>
          <div>
            <h2 className="text-sm font-bold text-fg">تیم هوشمند ساخت محصول شما</h2>
            <p className="mt-0.5 text-xs text-muted">
              {WORKFLOW_KIND_LABELS[workflow.kind] ?? "هماهنگی متخصصان برای ساخت پروژه"}
            </p>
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
              بستن
            </button>
          )}
        </div>
      </div>

      {active && (
        <div className="mt-3 rounded-xl border border-primary-line bg-primary-soft/60 px-3.5 py-2.5 text-xs leading-6 text-fg">
          {workflow.status === "queued" ? (
            <span>
              درخواست شما در نوبت قرار گرفت و به‌زودی شروع می‌شود. <strong>نیازی به باز نگه داشتن این صفحه نیست</strong>؛ کار در پس‌زمینه ادامه پیدا می‌کند.
            </span>
          ) : runningTask ? (
            <span>
              هم‌اکنون <strong>{taskStageTitle(runningTask)}</strong> مشغول کار است:{" "}
              {taskStageDescription(runningTask) ?? "در حال پیشبرد مرحلهٔ فعلی"}. می‌توانید با خیال راحت صفحه را ببندید و بعداً برگردید.
            </span>
          ) : (
            <span>تیم در حال آماده‌سازی مرحلهٔ بعدی است…</span>
          )}
        </div>
      )}

      {displayTasks.length > 0 && (
        <div className="mt-3">
          <div className="agent-progress-label">
            <span>پیشرفت مراحل کار تیم</span>
            <span>
              {completed.toLocaleString("fa-IR")} از {displayTasks.length.toLocaleString("fa-IR")} مرحله انجام شده
            </span>
          </div>
          {active ? (
            <div className="pipeline-energy-bar mt-1.5" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="پیشرفت مراحل کار تیم">
              <div className="pipeline-energy-fill" style={{ width: `${Math.max(12, pct)}%` }} />
            </div>
          ) : (
            <Progress
              value={completed}
              max={displayTasks.length}
              aria-label="پیشرفت مراحل کار تیم"
            />
          )}
        </div>
      )}

      <ol className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {displayTasks.map((task) => (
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
                  {taskStageTitle(task)}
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
                  {STATUS[task.status] ?? task.status}
                </span>
              </div>
              {taskStageDescription(task) && (
                <p className="mt-0.5 text-[11px] leading-5 text-muted">{taskStageDescription(task)}</p>
              )}
              <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[10px]">
                {task.status === "succeeded" ? (
                  <span className="inline-flex items-center gap-1 rounded bg-success-soft px-1.5 py-0.5 font-semibold text-success-fg">
                    <Icon name="check" size={10} />
                    ذخیره‌شده (Checkpoint)
                  </span>
                ) : AGENT_STAGE_ESTIMATES[task.role as AgentRole] ? (
                  <span className="text-faint">
                    زمان تقریبی: {AGENT_STAGE_ESTIMATES[task.role as AgentRole].minSec.toLocaleString("fa-IR")}–
                    {AGENT_STAGE_ESTIMATES[task.role as AgentRole].maxSec.toLocaleString("fa-IR")} ثانیه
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
        ))}
      </ol>

      {workflow.status === "failed" && onResume && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning-line bg-warning-soft/70 px-4 py-3 text-xs">
          <div className="text-warning-fg">
            <strong>بازیابی هوشمند از نقطه ذخیره (Checkpoint):</strong>{" "}
            {completed > 0
              ? `${completed.toLocaleString("fa-IR")} مرحله انجام‌شده ذخیره شده است؛ می‌توانید بدون از دست رفتن اطلاعات، از همین مرحله ادامه دهید.`
              : "می‌توانید اجرای تیم را دوباره از همین مرحله آغاز کنید."}
          </div>
          <Button
            type="button"
            variant="filled"
            size="md"
            icon={<Icon name="refresh" size={14} />}
            className="min-h-11 shrink-0 text-xs font-bold"
            onClick={onResume}
          >
            بازیابی و ادامه از همین مرحله
          </Button>
        </div>
      )}

      {workflow.screenshots.length > 0 && (
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-fg">پیش‌نمایش واقعی ثبت‌شده توسط تیم آزمایش:</span>
            <span className="text-[11px] text-muted">برای بزرگ‌نمایی روی تصویر کلیک کنید</span>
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
                  alt={s.name === "mobile" ? "تصویر واقعی برنامه در نمای موبایل" : "تصویر واقعی برنامه در نمای دسکتاپ"}
                  src={`${base}/workflow?task=${s.taskId}&screenshot=${encodeURIComponent(s.name)}`}
                  className="aspect-video w-full object-cover object-top"
                />
                <div className="flex items-center justify-between px-3 py-2 text-xs text-fg-2 group-hover:text-primary">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Icon name={s.name === "mobile" ? "smartphone" : "monitor"} size={13} />
                    {s.name === "mobile" ? "نمای موبایل" : "نمای دسکتاپ"}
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
              جزئیات بازبینی کد
              {totalChecks > 0 && (
                <span className="text-[11px] font-normal text-muted">
                  ({passedChecks.toLocaleString("fa-IR")} از {totalChecks.toLocaleString("fa-IR")} آزمون موفق)
                </span>
              )}
            </span>
            <Icon name="chevron-down" size={14} className="text-muted" />
          </summary>
          <p className="mt-2 leading-6 text-muted">
            {workflow.evaluation?.status === "passed"
              ? totalChecks > 0
                ? `کد پروژه توسط کامپایلر TypeScript و بررسی‌کنندهٔ خودکار (${passedChecks.toLocaleString("fa-IR")} از ${totalChecks.toLocaleString("fa-IR")} آزمون) تأیید شد.`
                : "بازبینی کد تکمیل و تأیید شد."
              : "برخی موارد در بررسی فنی علامت‌گذاری شده‌اند و برای اصلاح ثبت شدند."}
          </p>
          <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {report.verification?.checks.map((check, index) => (
              <div key={index} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5">
                <span className="truncate text-fg-2">{friendlyCheckName(check.name)}</span>
                <span
                  className={`shrink-0 font-semibold ${
                    check.status === "passed"
                      ? "text-success-fg"
                      : check.status === "skipped"
                        ? "text-muted"
                        : "text-danger-fg"
                  }`}
                >
                  {check.status === "passed" ? "موفق" : check.status === "skipped" ? "رد شده" : "ناموفق"}
                </span>
              </div>
            ))}
          </div>
          {Boolean(report.review?.issues.length) && (
            <p className="mt-2 leading-6 text-muted">نکات بازبینی کیفیت برای پیگیری خودکار تیم ثبت شده‌اند.</p>
          )}
        </details>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-[11px] leading-6 text-muted" aria-live="polite">
        <span>
          {cost.pricedCalls
            ? `هزینهٔ تخمینی مصرف هوش مصنوعی: ${cost.estimatedToman.toLocaleString("fa-IR")} تومان`
            : "هزینهٔ تخمینی ثبت‌شده ندارد"}
          {cost.unpricedCalls > 0 && ` · ${cost.unpricedCalls.toLocaleString("fa-IR")} درخواست بدون نرخ تأییدشده`}
          {cost.heldCalls > 0 && ` · ${cost.heldCalls.toLocaleString("fa-IR")} درخواست در حال تسویه`}
          {" (برآورد غیرنهایی)"}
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
                setCancelError(error instanceof Error ? error.message : "توقف تیم انجام نشد؛ دوباره تلاش کنید.");
              } finally {
                setCancelling(false);
              }
            }}
          >
            {cancelling ? "در حال توقف…" : "توقف اجرای تیم"}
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
