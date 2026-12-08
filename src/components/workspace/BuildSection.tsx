"use client";

import { useLanguage } from "@/components/LanguageProvider";
import { formatLocalizedNumber, pickLang, type AppLanguage } from "@/lib/i18n";
import type { ProjectView } from "@/lib/projects";
import { Button, Switch } from "glisse";
import { GuideToggle } from "../guides/Guide";
import { Icon } from "../ui/Icon";
import { TONE_BADGE, buildStatus } from "../ui/status";
import { CloudApkBuildCard } from "./CloudApkBuildCard";
import { deployInfo, type DeployInfo } from "./model";
import { ExternalLink, Section } from "./parts";

export interface AutoFixControl {
  /** The saved choice has been read; until then the checkbox is disabled. */
  loaded: boolean;
  enabled: boolean;
  used: number;
  max: number;
  onChange: (value: boolean) => void;
}

function runningHint(status: string, isWebsite: boolean, lang: AppLanguage) {
  if (status === "in_progress") {
    return isWebsite
      ? pickLang(lang, "معمولاً ۱ تا ۳ دقیقه", "عادةً من ١ إلى ٣ دقائق", "Usually 1–3 minutes")
      : pickLang(lang, "معمولاً ۵ تا ۱۵ دقیقه", "عادةً من ٥ إلى ١٥ دقيقة", "Usually 5–15 minutes");
  }
  if (status === "waiting") {
    return pickLang(
      lang,
      "در انتظار شروع GitHub Actions (راه‌اندازی خودکار در صورت تأخیر)",
      "بانتظار بدء GitHub Actions (تشغيل تلقائي في حال التأخير)",
      "Waiting for GitHub Actions to start (auto-triggered on delay)",
    );
  }
  return pickLang(
    lang,
    "وضعیت هر چند ثانیه خودکار به‌روز می‌شود",
    "تتحدّث الحالة تلقائياً كل بضع ثوانٍ",
    "Status refreshes automatically every few seconds",
  );
}

function localizeDeploySummary(deploy: DeployInfo, project: ProjectView, lang: AppLanguage): { label: string; description: string } {
  const needsBackend = Boolean(project.spec?.needsBackend);
  if (deploy.target === "vercel") {
    switch (deploy.phase) {
      case "provisioning":
        return {
          label: pickLang(lang, "در حال آماده‌سازی", "جارٍ التجهيز", "Provisioning"),
          description: needsBackend
            ? pickLang(
                lang,
                "دیتابیس Neon و پروژهٔ Vercel در حال ساخته شدن است؛ هنوز استقرار شروع نشده است.",
                "جارٍ إنشاء قاعدة بيانات Neon ومشروع Vercel؛ لم يبدأ النشر بعد.",
                "Creating Neon database and Vercel project; deployment has not started yet.",
              )
            : pickLang(
                lang,
                "پروژهٔ Vercel در حال ساخته شدن است؛ هنوز استقرار شروع نشده است.",
                "جارٍ إنشاء مشروع Vercel؛ لم يبدأ النشر بعد.",
                "Creating Vercel project; deployment has not started yet.",
              ),
        };
      case "deploying":
        return {
          label: pickLang(lang, "در حال استقرار", "جارٍ النشر", "Deploying"),
          description: pickLang(
            lang,
            "Vercel در حال Build و انتشار است؛ نشانی پس از آماده شدن نمایش داده می‌شود.",
            "يقوم Vercel بالبناء والنشر الآن؛ سيظهر الرابط فور الجاهزية.",
            "Vercel is building and deploying; the live URL will appear once ready.",
          ),
        };
      case "ready":
        return {
          label: pickLang(lang, "منتشر شده", "منشور وجاهز", "Live"),
          description: pickLang(
            lang,
            "سایت روی Vercel منتشر شده و در دسترس است.",
            "الموقع منشور ومتاح الآن على Vercel.",
            "Your website is live on Vercel.",
          ),
        };
      default:
        return { label: deploy.label, description: deploy.description };
    }
  }
  if (deploy.target === "vps") {
    if (deploy.phase === "deploying") {
      return {
        label: pickLang(lang, "در حال استقرار روی سرور", "جارٍ النشر على الخادم", "Deploying to server"),
        description: pickLang(
          lang,
          "ایجنت در حال دریافت، Build و راه‌اندازی آخرین نسخه است.",
          "يقوم الوكيل بجلب آخر نسخة وبنائها وتشغيلها.",
          "The agent is pulling, building, and starting the latest release.",
        ),
      };
    }
    if (deploy.phase === "ready") {
      return {
        label: pickLang(lang, "فعال", "متصل ونشط", "Online"),
        description: pickLang(
          lang,
          "سایت روی سرور شما در دسترس است.",
          "الموقع متاح الآن على خادمك.",
          "Your website is live on your server.",
        ),
      };
    }
  }
  return { label: deploy.label, description: deploy.description };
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
  const { lang } = useLanguage();
  const build = project.build;
  const personalBuild = build && build.provider !== "managed" ? build : null;
  const isWebsite = project.kind === "website";
  const pushedCurrent = Boolean(project.repo && project.status === "pushed" && !personalBuild?.isOutdated);
  const deploy = deployInfo(project);
  const deployText = localizeDeploySummary(deploy, project, lang);
  // Only a really deployed site has an address worth showing.
  const liveUrl = deploy.phase === "ready" && project.deployment?.url && /^https?:\/\//.test(project.deployment.url) ? project.deployment.url : null;
  const status = buildStatus(personalBuild, isWebsite, lang);
  const running = Boolean(personalBuild && personalBuild.status !== "completed");

  const githubSection = !githubConnected ? (
    <Section
      icon="git-branch"
      title={
        isWebsite
          ? pickLang(lang, "GitHub و Build سایت", "GitHub وبناء الموقع", "GitHub & website build")
          : pickLang(lang, "مخزن GitHub شخصی (اختیاری)", "مستودع GitHub الشخصي (اختياري)", "Personal GitHub repository (optional)")
      }
      description={
        isWebsite
          ? pickLang(
              lang,
              "کد در مخزن خصوصی شما ذخیره و با GitHub Actions ساخته می‌شود.",
              "يُحفظ الكود في مستودعك الخاص ويُبنى عبر GitHub Actions.",
              "Your code is saved to a private repository and built with GitHub Actions.",
            )
          : pickLang(
              lang,
              "اگر می‌خواهید مالکیت کامل مخزن سورس‌کد در حساب GitHub خودتان باشد یا از استقرار Vercel/VPS استفاده کنید، GitHub را متصل کنید.",
              "إذا أردت ملكية كاملة لمستودع الشيفرة في حسابك على GitHub أو استخدام النشر على Vercel/VPS، اربط حساب GitHub.",
              "Connect GitHub if you want full repository ownership in your own account or want to deploy via Vercel/VPS.",
            )
      }
    >
      <div className="flex flex-col gap-4">
        <div className={isWebsite ? "alert alert-warning" : "panel-muted flex items-start gap-2.5 px-4 py-3 text-xs leading-6 text-fg-2"}>
          <Icon name={isWebsite ? "alert" : "info"} className="mt-0.5 shrink-0" />
          <span>
            {isWebsite
              ? pickLang(
                  lang,
                  "برای ذخیرهٔ کد و ساخت سایت، ابتدا حساب GitHub خود را متصل کنید (رایگان).",
                  "لحفظ الكود وبناء الموقع، اربط حساب GitHub الخاص بك أولاً (مجاناً).",
                  "Connect your GitHub account first (free) to store your code and build the website.",
                )
              : pickLang(
                  lang,
                  "برای ساخت و دانلود APK نیازی به GitHub ندارید (از بیلد ابری بالا استفاده کنید). اتصال GitHub فقط برای ذخیرهٔ سورس در حساب شخصی شما یا استقرار اختصاصی لازم است.",
                  "لا تحتاج إلى GitHub لبناء ملف APK وتنزيله (استخدم البناء السحابي أعلاه). ربط GitHub مطلوب فقط لحفظ الكود في حسابك الشخصي أو للنشر المخصّص.",
                  "You don't need GitHub to build and download an APK (use Cloud APK Build above). Connecting GitHub is only needed to sync source code to your account or use custom Vercel/VPS deploys.",
                )}
          </span>
        </div>
        <div>
          <a href="/api/auth/github" className={isWebsite ? "btn-primary" : "btn-secondary"}>
            <Icon name="github" size={16} />
            {isWebsite
              ? pickLang(lang, "اتصال حساب GitHub", "ربط حساب GitHub", "Connect GitHub account")
              : pickLang(lang, "اتصال حساب GitHub (اختیاری)", "ربط حساب GitHub (اختياري)", "Connect GitHub (optional)")}
          </a>
        </div>
        <GuideToggle id="github" />
      </div>
    </Section>
  ) : (
    <Section
      icon="git-branch"
      title={
        isWebsite
          ? pickLang(lang, "GitHub و Build سایت", "GitHub وبناء الموقع", "GitHub & website build")
          : pickLang(lang, "مخزن GitHub شخصی و Build (اختیاری)", "مستودع GitHub الشخصي والبناء (اختياري)", "Personal GitHub & build (optional)")
      }
      description={pickLang(
        lang,
        "هر ارسال به GitHub یک Build جدید در GitHub Actions اجرا می‌کند.",
        "كل رفع إلى GitHub يُشغّل عملية بناء جديدة في GitHub Actions.",
        "Every push to GitHub triggers a fresh build in GitHub Actions.",
      )}
      actions={
        <button
          className="btn-primary btn-sm"
          disabled={disabled || pushedCurrent || running}
          onClick={onPush}
          title={
            running
              ? pickLang(lang, "یک Build هم‌اکنون در حال اجرا است", "هناك عملية بناء قيد التنفيذ حالياً", "A build is already running")
              : pushedCurrent
                ? pickLang(lang, "آخرین نسخهٔ کد در GitHub است", "أحدث نسخة من الكود مرفوعة بالفعل على GitHub", "The latest code is already pushed to GitHub")
                : undefined
          }
        >
          <Icon name="upload" size={14} />
          {project.repo
            ? pickLang(lang, "ارسال نسخهٔ جدید", "رفع النسخة الجديدة", "Push latest version")
            : pickLang(lang, "ساخت مخزن و شروع Build", "إنشاء مستودع وبدء البناء", "Create repo & start build")}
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
              <span className="text-sm text-muted">
                {pickLang(lang, "مخزن هنوز ساخته نشده است.", "لم يُنشأ المستودع بعد.", "Repository has not been created yet.")}
              </span>
            )}
          </div>
          <span className={pushedCurrent ? "badge badge-success" : project.repo ? "badge badge-warning" : "badge"}>
            {pushedCurrent
              ? pickLang(lang, "آخرین نسخه ثبت شده", "أحدث نسخة مرفوعة", "Up to date")
              : project.repo
                ? pickLang(lang, "نسخهٔ جدید ارسال نشده", "النسخة الجديدة لم تُرفع بعد", "Unpushed changes")
                : pickLang(lang, "ارسال نشده", "غير مرفوع", "Not pushed")}
          </span>
        </div>

        {!personalBuild && project.repo && (
          <p className="text-sm text-muted">
            {pickLang(
              lang,
              "هنوز Buildی در GitHub شخصی گزارش نشده است.",
              "لم يُسجَّل أي بناء في حساب GitHub الشخصي بعد.",
              "No personal GitHub Actions build has been reported yet.",
            )}
          </p>
        )}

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
                    {pickLang(lang, "Build", "البناء", "Build")}{" "}
                    {personalBuild.runNumber ? `#${formatLocalizedNumber(personalBuild.runNumber, lang)}` : ""}
                    <span className={TONE_BADGE[status.tone]}>{status.label}</span>
                  </div>
                  <div className="mt-0.5 text-xs text-muted">
                    <span className="ltr font-mono">commit {personalBuild.commitSha.slice(0, 7)}</span>
                    {running && <> · {runningHint(personalBuild.status, isWebsite, lang)}</>}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {personalBuild.runUrl && (
                  <a href={personalBuild.runUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm">
                    <Icon name="terminal" size={14} />
                    {pickLang(lang, "گزارش Build", "سجل البناء", "Build logs")}
                  </a>
                )}
                {personalBuild.status === "completed" && (
                  <button className="btn-secondary btn-sm" disabled={disabled} onClick={onRebuild}>
                    <Icon name="refresh" size={14} />
                    {pickLang(lang, "Build مجدد", "إعادة البناء", "Rebuild")}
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
                    {pickLang(lang, "دانلود فایل APK", "تنزيل ملف APK", "Download APK")}
                  </a>
                  <span className="text-xs text-success-fg">
                    <span className="ltr">{personalBuild.apkName}</span>
                    {personalBuild.apkSizeBytes ? ` · ${(personalBuild.apkSizeBytes / 1024 / 1024).toFixed(1)} MB` : ""}{" "}
                    {pickLang(lang, "— نسخهٔ آزمایشی با امضای Debug", "— نسخة تجريبية بتوقيع Debug", "— Debug-signed preview build")}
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
                    {deployText.description}
                    <ExternalLink href={liveUrl} className="ltr break-all">
                      {liveUrl}
                    </ExternalLink>
                  </div>
                ) : deploy.phase === "failed" ? (
                  <div className="text-danger-fg">
                    {pickLang(
                      lang,
                      "Build موفق بود، اما استقرار ناموفق است؛ بخش «استقرار» را ببینید.",
                      "نجح البناء، لكن النشر فشل؛ راجع قسم «النشر».",
                      "Build succeeded, but deployment failed; check the Deploy section.",
                    )}
                  </div>
                ) : deploy.phase === "provisioning" || deploy.phase === "deploying" ? (
                  <div className="flex items-center gap-2 text-info-fg">
                    <span className="spinner" aria-hidden="true" />
                    {pickLang(lang, "Build موفق بود.", "نجح البناء.", "Build succeeded.")}{" "}
                    {deployText.label}: {deployText.description}
                  </div>
                ) : (
                  <div className="text-success-fg">
                    {pickLang(
                      lang,
                      "کد سایت با موفقیت ساخته شد. برای انتشار به بخش «استقرار» بروید.",
                      "تم بناء كود الموقع بنجاح. انتقل إلى قسم «النشر» لإطلاقه.",
                      "Website built successfully. Head to the Deploy section to publish it.",
                    )}
                  </div>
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
                    {pickLang(lang, "اصلاح خودکار خطا با هوش مصنوعی", "إصلاح الخطأ تلقائياً بالذكاء الاصطناعي", "Auto-fix build error with AI")}
                  </Button>
                  <span className="text-xs leading-6 text-danger-fg">
                    {pickLang(
                      lang,
                      "گزارش خطای Build برای مدل ارسال می‌شود و نسخهٔ اصلاح‌شده دوباره Build می‌شود.",
                      "يُرسل سجل خطأ البناء إلى النموذج، وتُبنى النسخة المُصلَحة تلقائياً من جديد.",
                      "The build error log is sent to AI and the fixed version is rebuilt automatically.",
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs text-danger-fg">
                  <Switch
                    checked={autoFix.enabled}
                    disabled={!autoFix.loaded}
                    onCheckedChange={autoFix.onChange}
                    aria-label={pickLang(lang, "اصلاح خودکار بعد از هر شکست", "الإصلاح التلقائي بعد كل فشل", "Auto-fix after build failures")}
                  />
                  <span>
                    {pickLang(
                      lang,
                      `اصلاح خودکار بعد از هر شکست (حداکثر ${formatLocalizedNumber(autoFix.max, lang)} بار پشت‌سرهم؛ تا الان ${formatLocalizedNumber(autoFix.used, lang)} بار)`,
                      `الإصلاح التلقائي بعد كل فشل (بحد أقصى ${formatLocalizedNumber(autoFix.max, lang)} مرات متتالية؛ استُخدم ${formatLocalizedNumber(autoFix.used, lang)} حتى الآن)`,
                      `Auto-fix after failures (up to ${formatLocalizedNumber(autoFix.max, lang)} consecutive rounds; ${formatLocalizedNumber(autoFix.used, lang)} used so far)`,
                    )}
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
