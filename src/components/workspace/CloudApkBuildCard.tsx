"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Switch } from "glisse";
import { useLanguage } from "@/components/LanguageProvider";
import {
  formatLocalizedNumber,
  localizedPlanMeta,
  pickLang,
  type AppLanguage,
} from "@/lib/i18n";
import type { ProjectView } from "@/lib/projects";
import { GuideToggle } from "../guides/Guide";
import { Icon } from "../ui/Icon";
import { TONE_BADGE, buildStatus } from "../ui/status";
import type { AutoFixControl } from "./BuildSection";

function runningHint(status: string, lang: AppLanguage) {
  if (status === "in_progress") {
    return pickLang(
      lang,
      "معمولاً ۵ تا ۱۵ دقیقه · بدون نیاز به باز نگه داشتن صفحه",
      "عادةً من ٥ إلى ١٥ دقيقة · لا حاجة لإبقاء الصفحة مفتوحة",
      "Usually 5–15 min · you can safely leave this page",
    );
  }
  return pickLang(
    lang,
    "وضعیت هر چند ثانیه به‌صورت خودکار به‌روز می‌شود",
    "يُحدَّث الوضع تلقائياً كل بضع ثوانٍ",
    "Status updates automatically every few seconds",
  );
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
  const { lang } = useLanguage();
  const [submitting, setSubmitting] = useState(false);

  const cloudApk = project.cloudApk;
  if (!cloudApk?.supported || project.kind !== "app" || project.template === "web") {
    return null;
  }

  const hasCode = Boolean(project.generation?.files?.length) && project.generation?.kind !== "spec";
  if (!hasCode) return null;

  const managedBuild =
    project.build?.provider === "local" || project.build?.provider === "managed"
      ? project.build
      : null;
  const isLocalEngine = cloudApk.engine === "local" || managedBuild?.provider === "local";
  const anyBuildRunning = Boolean(project.build && project.build.status !== "completed");
  const managedRunning = Boolean(managedBuild && managedBuild.status !== "completed");
  const status = buildStatus(managedBuild, false, lang);
  const planDisplayName = localizedPlanMeta(cloudApk.planId, lang, cloudApk.planName).name;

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
    ? pickLang(lang, "در حال ثبت در صف ساخت سرور…", "جارٍ الإرسال إلى خادم البناء…", "Queueing server APK build…")
    : managedRunning
      ? pickLang(lang, "در حال ساخت APK روی سرور…", "جارٍ بناء APK على الخادم…", "Compiling APK on server…")
      : managedBuild?.conclusion === "success" && managedBuild.isOutdated
        ? pickLang(lang, "ساخت APK از نسخهٔ جدید کد", "بناء APK من النسخة الجديدة للكود", "Build APK from latest code")
        : managedBuild
          ? pickLang(lang, "ساخت مجدد APK روی سرور", "إعادة بناء APK على الخادم", "Rebuild APK on Server")
          : pickLang(lang, "ساخت مستقیم APK (۱ کلیک)", "بناء APK مباشرةً (نقرة واحدة)", "Build APK Directly (1-Click)");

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
                {isLocalEngine
                  ? pickLang(
                      lang,
                      "ساخت مستقیم APK روی سرور پلتفرم (بدون نیاز به GitHub)",
                      "بناء APK مباشرةً على خادم المنصة (دون الحاجة إلى GitHub)",
                      "Direct In-Server APK Builder (No GitHub Required)",
                    )
                  : pickLang(
                      lang,
                      "بیلد ابری APK (بدون نیاز به GitHub شخصی)",
                      "بناء APK سحابي (دون الحاجة لحساب GitHub شخصي)",
                      "Cloud APK Builder (No Personal GitHub Needed)",
                    )}
              </h4>
              <span className="badge badge-brand !py-0 !text-[10px]">
                {isLocalEngine
                  ? pickLang(lang, "کامپایلر داخلی سرور", "مُجمِّع داخلي بالخادم", "Native Server Compiler")
                  : pickLang(lang, "زیرساخت مدیریت‌شده", "بنية تحتية مُدارة", "Managed Infrastructure")}
              </span>
              {managedBuild?.conclusion === "success" && managedBuild.isOutdated && (
                <span className="badge badge-warning !py-0 !text-[10px]">
                  {pickLang(lang, "نسخهٔ جدیدتری از کد آماده است", "تتوفر نسخة أحدث من الكود", "Newer code version available")}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs leading-6 text-fg-2">
              {isLocalEngine
                ? pickLang(
                    lang,
                    <>
                      فایل نصب اندروید (<span className="ltr font-mono">.apk</span>) مستقیماً داخل همین سرور با Android SDK کامپایل می‌شود و بدون نیاز به هیچ حساب GitHub آمادهٔ دانلود است.
                    </>,
                    <>
                      يُجمَّع ملف تثبيت أندرويد (<span className="ltr font-mono">.apk</span>) مباشرةً داخل خادم المنصة دون الحاجة لأي حساب GitHub ويكون جاهزاً للتنزيل فوراً.
                    </>,
                    <>
                      Your Android installer (<span className="ltr font-mono">.apk</span>) is compiled natively inside our server with Android SDK—zero GitHub account required.
                    </>,
                  )
                : pickLang(
                    lang,
                    <>
                      فایل نصب اندروید (<span className="ltr font-mono">.apk</span>) مستقیماً روی سرورهای پلتفرم ساخته می‌شود و با ۱ کلیک آمادهٔ دانلود روی گوشی شماست.
                    </>,
                    <>
                      يُبنى ملف تثبيت أندرويد (<span className="ltr font-mono">.apk</span>) مباشرةً على خوادم المنصة ويكون جاهزاً للتنزيل على هاتفك بنقرة واحدة.
                    </>,
                    <>
                      Your Android installer (<span className="ltr font-mono">.apk</span>) is compiled directly on our platform servers and ready to download in 1 click.
                    </>,
                  )}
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
            {pickLang(lang, `پلن ${planDisplayName}:`, `باقة ${planDisplayName}:`, `${planDisplayName} plan:`)}{" "}
            {cloudApk.limit === null
              ? pickLang(lang, "نامحدود", "غير محدود", "Unlimited")
              : pickLang(
                  lang,
                  `${formatLocalizedNumber(cloudApk.used, lang)} از ${formatLocalizedNumber(cloudApk.limit, lang)} بیلد (۳۰ روزه)`,
                  `${formatLocalizedNumber(cloudApk.used, lang)} من ${formatLocalizedNumber(cloudApk.limit, lang)} بناء (٣٠ يوماً)`,
                  `${formatLocalizedNumber(cloudApk.used, lang)}/${formatLocalizedNumber(cloudApk.limit, lang)} builds (30d)`,
                )}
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
                {pickLang(
                  lang,
                  "سهمیهٔ بیلد ابری APK این دوره تکمیل شده است. می‌توانید پلن را ارتقا دهید یا از GitHub شخصی استفاده کنید.",
                  "اكتملت حصة بناء APK السحابي لهذه الفترة. يمكنك ترقية الباقة أو استخدام حساب GitHub شخصي.",
                  "Your 30-day Cloud APK build quota is exhausted. Upgrade your plan or connect a personal GitHub account.",
                )}
              </span>
              <Link href="/pricing" className="btn-primary btn-sm !min-h-7 text-xs">
                {pickLang(lang, "ارتقای پلن", "ترقية الباقة", "Upgrade plan")}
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
            {pickLang(
              lang,
              "زیرساخت بیلد ابری APK هنوز روی این سرور پیکربندی نشده است؛ می‌توانید از اتصال GitHub شخصی در پایین صفحه استفاده کنید.",
              "لم تُهيَّأ البنية التحتية لبناء APK السحابي على هذا الخادم بعد؛ يمكنك استخدام ربط GitHub الشخصي أدناه.",
              "Cloud APK Builder is not configured on this server yet; you can use personal GitHub Actions below.",
            )}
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
            {pickLang(lang, "دانلود مستقیم فایل APK", "تنزيل ملف APK مباشرةً", "Download APK directly")}
          </a>
        )}

        {cloudApk.limit !== null && !quotaExhausted && (cloudApk.remaining ?? 0) <= 1 && (
          <Link href="/pricing" className="btn-secondary btn-sm text-xs">
            {pickLang(lang, "افزایش سهمیهٔ بیلد", "زيادة حصة البناء", "Increase build quota")}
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
                  {isLocalEngine
                    ? pickLang(lang, "ساخت مستقیم سرور", "البناء المباشر على الخادم", "Server Build")
                    : pickLang(lang, "بیلد ابری", "البناء السحابي", "Cloud Build")}{" "}
                  {managedBuild.runNumber
                    ? `#${formatLocalizedNumber(managedBuild.runNumber, lang)}`
                    : ""}
                  <span className={TONE_BADGE[status.tone]}>{status.label}</span>
                </div>
                <div className="mt-0.5 text-xs text-muted">
                  <span className="ltr font-mono">
                    snapshot {managedBuild.commitSha.slice(0, 7)}
                  </span>
                  {managedRunning && <> · {runningHint(managedBuild.status, lang)}</>}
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
                {pickLang(
                  lang,
                  "نسخهٔ آزمایشی با امضای Debug آمادهٔ نصب روی تمام گوشی‌های اندرویدی است.",
                  "النسخة التجريبية الموقّعة بـ Debug جاهزة للتثبيت على جميع هواتف أندرويد.",
                  "Debug-signed preview APK is ready to install on any Android device.",
                )}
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
                  {pickLang(
                    lang,
                    "اصلاح خودکار خطا با هوش مصنوعی",
                    "إصلاح الخطأ تلقائياً بالذكاء الاصطناعي",
                    "Auto-fix build error with AI",
                  )}
                </Button>
                <span className="text-xs leading-6 text-danger-fg">
                  {pickLang(
                    lang,
                    "گزارش خطای بیلد ابری برای هوش مصنوعی ارسال می‌شود و نسخهٔ اصلاح‌شده دوباره APK می‌شود.",
                    "يُرسَل تقرير خطأ البناء السحابي للذكاء الاصطناعي وتُعاد عملية بناء APK بعد الإصلاح.",
                    "Cloud build error logs are sent to AI and the fixed version is automatically rebuilt as an APK.",
                  )}
                </span>
              </div>
              {autoFix && (
                <div className="flex items-center gap-3 text-xs text-danger-fg">
                  <Switch
                    checked={autoFix.enabled}
                    disabled={!autoFix.loaded}
                    onCheckedChange={autoFix.onChange}
                    aria-label={pickLang(
                      lang,
                      "اصلاح خودکار بعد از هر شکست",
                      "إصلاح تلقائي بعد كل فشل",
                      "Auto-fix after every failed build",
                    )}
                  />
                  <span>
                    {pickLang(
                      lang,
                      `اصلاح خودکار بعد از هر شکست (حداکثر ${formatLocalizedNumber(autoFix.max, lang)} بار پشت‌سرهم؛ تا الان ${formatLocalizedNumber(autoFix.used, lang)} بار)`,
                      `إصلاح تلقائي بعد كل فشل (بحد أقصى ${formatLocalizedNumber(autoFix.max, lang)} مرات متتالية؛ استُخدم ${formatLocalizedNumber(autoFix.used, lang)} مرة)`,
                      `Auto-fix after failure (up to ${formatLocalizedNumber(autoFix.max, lang)} consecutive rounds; ${formatLocalizedNumber(autoFix.used, lang)} used)`,
                    )}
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
