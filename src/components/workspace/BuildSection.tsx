"use client";

import type { ProjectView } from "@/lib/projects";
import { Button, Switch } from "glisse";
import { GuideToggle } from "../guides/Guide";
import { Icon } from "../ui/Icon";
import { TONE_BADGE, buildStatus } from "../ui/status";
import { CloudApkBuildCard } from "./CloudApkBuildCard";
import { deployInfo } from "./model";
import { ExternalLink, Section } from "./parts";

export interface AutoFixControl {
  /** The saved choice has been read; until then the checkbox is disabled. */
  loaded: boolean;
  enabled: boolean;
  used: number;
  max: number;
  onChange: (value: boolean) => void;
}

function runningHint(status: string, isWebsite: boolean) {
  if (status === "in_progress") return isWebsite ? "معمولاً ۱ تا ۳ دقیقه" : "معمولاً ۵ تا ۱۵ دقیقه";
  if (status === "waiting") return "در انتظار شروع GitHub Actions (راه‌اندازی خودکار در صورت تأخیر)";
  return "وضعیت هر چند ثانیه خودکار به‌روز می‌شود";
}

/** Managed Cloud APK builder + optional personal GitHub Actions build, APK download and build repair. */
export function BuildSection({
  project,
  githubConnected,
  disabled,
  onStartCloudApk,
  onPush,
  onRebuild,
  onFix,
  autoFix,
}: {
  project: ProjectView;
  githubConnected: boolean;
  disabled: boolean;
  onStartCloudApk: () => Promise<boolean>;
  onPush: () => void;
  onRebuild: () => void;
  onFix: () => void;
  autoFix: AutoFixControl;
}) {
  const build = project.build;
  const personalBuild = build && build.provider !== "managed" ? build : null;
  const isWebsite = project.kind === "website";
  const pushedCurrent = Boolean(project.repo && project.status === "pushed" && !personalBuild?.isOutdated);
  const deploy = deployInfo(project);
  // Only a really deployed site has an address worth showing.
  const liveUrl = deploy.phase === "ready" && project.deployment?.url && /^https?:\/\//.test(project.deployment.url) ? project.deployment.url : null;
  const status = buildStatus(personalBuild, isWebsite);
  const running = Boolean(personalBuild && personalBuild.status !== "completed");

  const githubSection = !githubConnected ? (
    <Section
      icon="git-branch"
      title={isWebsite ? "GitHub و Build سایت" : "مخزن GitHub شخصی (اختیاری)"}
      description={
        isWebsite
          ? "کد در مخزن خصوصی شما ذخیره و با GitHub Actions ساخته می‌شود."
          : "اگر می‌خواهید مالکیت کامل مخزن سورس‌کد در حساب GitHub خودتان باشد یا از استقرار Vercel/VPS استفاده کنید، GitHub را متصل کنید."
      }
    >
      <div className="flex flex-col gap-4">
        <div className={isWebsite ? "alert alert-warning" : "panel-muted flex items-start gap-2.5 px-4 py-3 text-xs leading-6 text-fg-2"}>
          <Icon name={isWebsite ? "alert" : "info"} className="mt-0.5 shrink-0" />
          <span>
            {isWebsite
              ? "برای ذخیرهٔ کد و ساخت سایت، ابتدا حساب GitHub خود را متصل کنید (رایگان)."
              : "برای ساخت و دانلود APK نیازی به GitHub ندارید (از بیلد ابری بالا استفاده کنید). اتصال GitHub فقط برای ذخیرهٔ سورس در حساب شخصی شما یا استقرار اختصاصی لازم است."}
          </span>
        </div>
        <div>
          <a href="/api/auth/github" className={isWebsite ? "btn-primary" : "btn-secondary"}>
            <Icon name="github" size={16} />
            اتصال حساب GitHub (اختیاری)
          </a>
        </div>
        <GuideToggle id="github" />
      </div>
    </Section>
  ) : (
    <Section
      icon="git-branch"
      title={isWebsite ? "GitHub و Build سایت" : "مخزن GitHub شخصی و Build (اختیاری)"}
      description="هر ارسال به GitHub یک Build جدید در GitHub Actions اجرا می‌کند."
      actions={
        <button
          className="btn-primary btn-sm"
          disabled={disabled || pushedCurrent || running}
          onClick={onPush}
          title={
            running
              ? "یک Build هم‌اکنون در حال اجرا است"
              : pushedCurrent
                ? "آخرین نسخهٔ کد در GitHub است"
                : undefined
          }
        >
          <Icon name="upload" size={14} />
          {project.repo ? "ارسال نسخهٔ جدید" : "ساخت مخزن و شروع Build"}
        </button>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="panel-muted flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Icon name="github" className="text-fg-2" />
            {project.repo ? (
              <ExternalLink href={project.repo.url} className="ltr min-w-0 truncate text-sm">
                {project.repo.owner}/{project.repo.name}
              </ExternalLink>
            ) : (
              <span className="text-sm text-muted">مخزن هنوز ساخته نشده است.</span>
            )}
          </div>
          <span className={pushedCurrent ? "badge badge-success" : project.repo ? "badge badge-warning" : "badge"}>
            {pushedCurrent ? "آخرین نسخه ثبت شده" : project.repo ? "نسخهٔ جدید ارسال نشده" : "ارسال نشده"}
          </span>
        </div>

        {!personalBuild && project.repo && <p className="text-sm text-muted">هنوز Buildی در GitHub شخصی گزارش نشده است.</p>}

        {personalBuild && (
          <div className="panel overflow-hidden">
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
                  {running ? <span className="spinner" aria-hidden="true" /> : <Icon name={status.tone === "success" ? "check" : status.tone === "danger" ? "x" : "clock"} />}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-fg">
                    Build {personalBuild.runNumber ? `#${personalBuild.runNumber.toLocaleString("fa-IR")}` : ""}
                    <span className={TONE_BADGE[status.tone]}>{status.label}</span>
                  </div>
                  <div className="mt-0.5 text-xs text-muted">
                    <span className="ltr font-mono">commit {personalBuild.commitSha.slice(0, 7)}</span>
                    {running && <> · {runningHint(personalBuild.status, isWebsite)}</>}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {personalBuild.runUrl && (
                  <a href={personalBuild.runUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm">
                    <Icon name="terminal" size={14} />
                    گزارش Build
                  </a>
                )}
                {personalBuild.status === "completed" && (
                  <button className="btn-secondary btn-sm" disabled={disabled} onClick={onRebuild}>
                    <Icon name="refresh" size={14} />
                    Build مجدد
                  </button>
                )}
              </div>
            </div>

            {running && (
              <div className="progress mx-4 mb-4" aria-hidden="true">
                <span className="w-1/3 animate-pulse" />
              </div>
            )}

            {personalBuild.conclusion === "success" && !isWebsite && personalBuild.downloadable && (
              <div className="flex flex-col gap-3 border-t border-line bg-success-soft px-4 py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <a href={`/api/projects/${project.id}/apk?buildId=${personalBuild.id}`} className="btn-success">
                    <Icon name="download" size={16} />
                    دانلود فایل APK
                  </a>
                  <span className="text-xs text-success-fg">
                    <span className="ltr">{personalBuild.apkName}</span>
                    {personalBuild.apkSizeBytes ? ` · ${(personalBuild.apkSizeBytes / 1024 / 1024).toFixed(1)} MB` : ""} — نسخهٔ آزمایشی با امضای Debug
                  </span>
                </div>
                <GuideToggle id="install-apk" />
              </div>
            )}

            {personalBuild.conclusion === "success" && isWebsite && (
              <div className="border-t border-line px-4 py-3 text-sm">
                {deploy.phase === "ready" && liveUrl ? (
                  <div className="flex flex-wrap items-center gap-2 text-success-fg">
                    <Icon name="check-circle" size={16} />
                    {deploy.description}
                    <ExternalLink href={liveUrl} className="ltr break-all">
                      {liveUrl}
                    </ExternalLink>
                  </div>
                ) : deploy.phase === "failed" ? (
                  <div className="text-danger-fg">Build موفق بود، اما استقرار ناموفق است؛ بخش «استقرار» را ببینید.</div>
                ) : deploy.phase === "provisioning" || deploy.phase === "deploying" ? (
                  <div className="flex items-center gap-2 text-info-fg">
                    <span className="spinner" aria-hidden="true" />
                    Build موفق بود. {deploy.label}: {deploy.description}
                  </div>
                ) : (
                  <div className="text-success-fg">کد سایت با موفقیت ساخته شد. برای انتشار به بخش «استقرار» بروید.</div>
                )}
              </div>
            )}

            {personalBuild.conclusion === "failure" && (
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
                  <span className="text-xs leading-6 text-danger-fg">گزارش خطای Build برای مدل ارسال می‌شود و نسخهٔ اصلاح‌شده دوباره Build می‌شود.</span>
                </div>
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
              </div>
            )}
          </div>
        )}
      </div>
    </Section>
  );

  if (isWebsite) return githubSection;

  return (
    <div className="flex flex-col gap-5">
      <CloudApkBuildCard
        project={project}
        disabled={disabled}
        onStartCloudApk={onStartCloudApk}
        onFix={onFix}
        autoFix={autoFix}
      />
      {githubSection}
    </div>
  );
}
