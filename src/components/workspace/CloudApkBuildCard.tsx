"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Switch } from "glisse";
import type { ProjectView } from "@/lib/projects";
import { GuideToggle } from "../guides/Guide";
import { Icon } from "../ui/Icon";
import { TONE_BADGE, buildStatus } from "../ui/status";
import type { AutoFixControl } from "./BuildSection";

function runningHint(status: string) {
  if (status === "in_progress") return "معمولاً ۵ تا ۱۵ دقیقه · بدون نیاز به باز نگه داشتن صفحه";
  return "وضعیت هر چند ثانیه به‌صورت خودکار به‌روز می‌شود";
}

/**
 * 1-Click Managed Cloud APK Builder Card (P3-2):
 * Lets Android app builders compile and download a ready-to-install `.apk`
 * directly on Idea2App's cloud infrastructure without connecting a personal GitHub account.
 */
export function CloudApkBuildCard({
  project,
  disabled = false,
  compact = false,
  onStartCloudApk,
  onFix,
  autoFix,
}: {
  project: ProjectView;
  disabled?: boolean;
  compact?: boolean;
  onStartCloudApk: () => Promise<boolean>;
  onFix?: () => void;
  autoFix?: AutoFixControl;
}) {
  const [submitting, setSubmitting] = useState(false);

  const cloudApk = project.cloudApk;
  if (!cloudApk?.supported || project.kind !== "app" || project.template === "web") {
    return null;
  }

  const hasCode = Boolean(project.generation?.files?.length) && project.generation?.kind !== "spec";
  if (!hasCode) return null;

  const managedBuild = project.build?.provider === "managed" ? project.build : null;
  const anyBuildRunning = Boolean(project.build && project.build.status !== "completed");
  const managedRunning = Boolean(managedBuild && managedBuild.status !== "completed");
  const status = buildStatus(managedBuild, false);

  const quotaExhausted = cloudApk.limit !== null && (cloudApk.remaining ?? 0) <= 0;
  const quotaPercent =
    cloudApk.limit && cloudApk.limit > 0
      ? Math.min(100, Math.round((cloudApk.used / cloudApk.limit) * 100))
      : 0;

  const canTrigger =
    cloudApk.configured &&
    !quotaExhausted &&
    !anyBuildRunning &&
    !disabled &&
    !submitting;

  async function handleStart() {
    if (!canTrigger) return;
    setSubmitting(true);
    try {
      await onStartCloudApk();
    } finally {
      setSubmitting(false);
    }
  }

  const ctaLabel = submitting
    ? "در حال ارسال به سرور بیلد ابری…"
    : managedRunning
      ? "بیلد ابری در حال اجرا…"
      : managedBuild?.conclusion === "success" && managedBuild.isOutdated
        ? "ساخت APK از نسخهٔ جدید کد"
        : managedBuild
          ? "ساخت مجدد APK ابری"
          : "ساخت ابری APK (۱ کلیک)";

  return (
    <div
      className={`rounded-2xl border p-4 shadow-xs sm:p-5 ${
        managedBuild?.conclusion === "success" && managedBuild.downloadable
          ? "border-success-line bg-success-soft/40"
          : managedBuild?.conclusion === "failure"
            ? "border-danger-line bg-danger-soft/30"
            : "border-primary-line/70 bg-primary-soft/25"
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span
            className={`grid size-9 shrink-0 place-items-center rounded-xl ${
              managedBuild?.conclusion === "success"
                ? "bg-success text-white"
                : managedBuild?.conclusion === "failure"
                  ? "bg-danger text-white"
                  : "bg-primary text-primary-fg"
            }`}
          >
            <Icon name="smartphone" size={18} />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-extrabold text-fg">
                بیلد ابری APK (بدون نیاز به GitHub شخصی)
              </h4>
              <span className="badge badge-brand !py-0 !text-[10px]">
                زیرساخت مدیریت‌شده
              </span>
              {managedBuild?.conclusion === "success" && managedBuild.isOutdated && (
                <span className="badge badge-warning !py-0 !text-[10px]">
                  نسخهٔ جدیدتری از کد آماده است
                </span>
              )}
            </div>
            <p className="mt-1 text-xs leading-6 text-fg-2">
              فایل نصب اندروید (<span className="ltr font-mono">.apk</span>) مستقیماً روی سرورهای ابری پلتفرم ساخته می‌شود و با ۱ کلیک آمادهٔ دانلود روی گوشی شماست.
            </p>
          </div>
        </div>

        {/* Quota pill */}
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
          <span
            className={`rounded-full border px-2.5 py-0.5 ${
              quotaExhausted
                ? "border-danger-line bg-danger-soft text-danger-fg"
                : "border-line bg-surface text-fg-2"
            }`}
          >
            پلن {cloudApk.planName}:{" "}
            {cloudApk.limit === null
              ? "نامحدود"
              : `${cloudApk.used.toLocaleString("fa-IR")} از ${cloudApk.limit.toLocaleString("fa-IR")} بیلد (۳۰ روزه)`}
          </span>
        </div>
      </div>

      {/* Quota bar */}
      {cloudApk.limit !== null && (
        <div className="mt-3 space-y-1">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
            <div
              className={`h-full rounded-full transition-all ${
                quotaExhausted
                  ? "bg-danger"
                  : quotaPercent >= 80
                    ? "bg-warning"
                    : "bg-primary"
              }`}
              style={{ width: `${quotaPercent}%` }}
            />
          </div>
          {quotaExhausted && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-danger-fg">
              <span>
                سهمیهٔ بیلد ابری APK این دوره تکمیل شده است. می‌توانید پلن را ارتقا دهید یا از GitHub شخصی استفاده کنید.
              </span>
              <Link href="/pricing" className="btn-primary btn-sm !min-h-7 text-xs">
                ارتقای پلن
              </Link>
            </div>
          )}
        </div>
      )}

      {/* Unconfigured notice */}
      {!cloudApk.configured && (
        <div className="alert alert-warning mt-3 text-xs">
          <Icon name="alert" className="mt-0.5 shrink-0" size={15} />
          <span>
            زیرساخت بیلد ابری APK هنوز روی این سرور پیکربندی نشده است؛ می‌توانید از اتصال GitHub شخصی در پایین صفحه استفاده کنید.
          </span>
        </div>
      )}

      {/* Action Strip */}
      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          disabled={!canTrigger}
          onClick={() => void handleStart()}
          className="btn-primary"
        >
          {submitting || managedRunning ? (
            <span className="spinner" aria-hidden="true" />
          ) : (
            <Icon name="rocket" size={15} />
          )}
          {ctaLabel}
        </button>

        {managedBuild?.conclusion === "success" && managedBuild.downloadable && (
          <a href={`/api/projects/${project.id}/apk`} className="btn-success">
            <Icon name="download" size={15} />
            دانلود مستقیم فایل APK
          </a>
        )}

        {cloudApk.limit !== null && !quotaExhausted && (cloudApk.remaining ?? 0) <= 1 && (
          <Link href="/pricing" className="btn-secondary btn-sm text-xs">
            افزایش سهمیهٔ بیلد
          </Link>
        )}
      </div>

      {/* Live Managed Build Status Panel */}
      {managedBuild && (
        <div className="panel mt-4 overflow-hidden bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <span
                className={`grid size-9 shrink-0 place-items-center rounded-lg ${
                  status.tone === "success"
                    ? "bg-success-soft text-success-fg"
                    : status.tone === "danger"
                      ? "bg-danger-soft text-danger-fg"
                      : status.tone === "info"
                        ? "bg-info-soft text-info-fg"
                        : "bg-surface-3 text-muted"
                }`}
              >
                {managedRunning ? (
                  <span className="spinner" aria-hidden="true" />
                ) : (
                  <Icon
                    name={
                      status.tone === "success"
                        ? "check"
                        : status.tone === "danger"
                          ? "x"
                          : "clock"
                    }
                  />
                )}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-fg">
                  بیلد ابری{" "}
                  {managedBuild.runNumber
                    ? `#${managedBuild.runNumber.toLocaleString("fa-IR")}`
                    : ""}
                  <span className={TONE_BADGE[status.tone]}>{status.label}</span>
                </div>
                <div className="mt-0.5 text-xs text-muted">
                  <span className="ltr font-mono">
                    snapshot {managedBuild.commitSha.slice(0, 7)}
                  </span>
                  {managedRunning && <> · {runningHint(managedBuild.status)}</>}
                  {managedBuild.conclusion === "success" && managedBuild.apkName && (
                    <>
                      {" · "}
                      <span className="ltr">{managedBuild.apkName}</span>
                      {managedBuild.apkSizeBytes
                        ? ` (${(managedBuild.apkSizeBytes / 1024 / 1024).toFixed(1)} MB)`
                        : ""}
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {managedRunning && (
            <div className="progress mx-4 mb-4" aria-hidden="true">
              <span className="w-1/3 animate-pulse" />
            </div>
          )}

          {!compact && managedBuild.conclusion === "success" && managedBuild.downloadable && (
            <div className="border-t border-line bg-success-soft/50 px-4 py-3">
              <div className="mb-2 text-xs text-success-fg">
                نسخهٔ آزمایشی با امضای Debug آمادهٔ نصب روی تمام گوشی‌های اندرویدی است.
              </div>
              <GuideToggle id="install-apk" />
            </div>
          )}

          {managedBuild.conclusion === "failure" && onFix && (
            <div className="flex flex-col gap-3 border-t border-danger-line bg-danger-soft px-4 py-3">
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="filled"
                  size="lg"
                  disabled={disabled}
                  onClick={onFix}
                  icon={<Icon name="hammer" size={16} />}
                  className="min-h-11 text-xs font-bold"
                >
                  اصلاح خودکار خطا با هوش مصنوعی
                </Button>
                <span className="text-xs leading-6 text-danger-fg">
                  گزارش خطای بیلد ابری برای هوش مصنوعی ارسال می‌شود و نسخهٔ اصلاح‌شده دوباره APK می‌شود.
                </span>
              </div>
              {autoFix && (
                <div className="flex items-center gap-3 text-xs text-danger-fg">
                  <Switch
                    checked={autoFix.enabled}
                    disabled={!autoFix.loaded}
                    onCheckedChange={autoFix.onChange}
                    aria-label="اصلاح خودکار بعد از هر شکست"
                  />
                  <span>
                    اصلاح خودکار بعد از هر شکست (حداکثر {autoFix.max.toLocaleString("fa-IR")} بار پشت‌سرهم؛ تا الان{" "}
                    {autoFix.used.toLocaleString("fa-IR")} بار)
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
