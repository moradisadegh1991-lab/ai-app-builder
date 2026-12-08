"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { formatLocalizedDateTime, formatLocalizedNumber, pickLang, type AppLanguage } from "@/lib/i18n";
import type { ProjectView } from "@/lib/projects";
import { api } from "../api";
import { GuideToggle } from "../guides/Guide";
import type { GuideId } from "../guides/data";
import { Icon } from "../ui/Icon";
import { TONE_BADGE, vpsStatus, type Tone } from "../ui/status";
import { deployInfo, type DeployPhase } from "./model";
import { useAfterDelay } from "./useAfterDelay";
import { CopyBox, ExternalLink, Fact, Section } from "./parts";

/** On-device app: nothing to host, just install the APK. */
export function LocalDeploySection() {
  const { lang } = useLanguage();
  return (
    <Section
      icon="smartphone"
      title={pickLang(lang, "اجرا روی گوشی", "التشغيل على الهاتف", "Run on device")}
      description={pickLang(
        lang,
        "این اپ محلی است و به سرور یا فضای ابری نیاز ندارد.",
        "هذا التطبيق يعمل محلياً ولا يحتاج إلى خادم أو سحابة.",
        "This app runs locally on your phone and does not require a server or cloud database.",
      )}
    >
      <div className="flex flex-col gap-4">
        <div className="alert">
          <Icon name="info" className="mt-1" />
          <span>
            {pickLang(
              lang,
              "همهٔ داده‌ها روی خود گوشی ذخیره می‌شوند. کافی است فایل APK را از بخش «ساخت APK» دانلود و نصب کنید.",
              "تُحفظ جميع البيانات على هاتفك مباشرة. يكفي تنزيل ملف APK من قسم «بناء APK» وتثبيته.",
              "All data is stored locally on the device. Just download and install the APK from the Build section.",
            )}
          </span>
        </div>
        <GuideToggle id="install-apk" />
      </div>
    </Section>
  );
}

const PHASE_TONE: Record<DeployPhase, Tone> = { idle: "neutral", waiting: "warning", provisioning: "info", deploying: "info", ready: "success", failed: "danger" };

/** How long the user may watch "provisioning" before we say it looks stuck (client-side observation only). */
const PROVISIONING_SLOW_MS = 5 * 60_000;

function localizedVercelDeployText(project: ProjectView, phase: DeployPhase, lang: AppLanguage): { label: string; description: string } {
  const needsBackend = Boolean(project.spec?.needsBackend);
  const hasLiveUrl = Boolean(project.deployment?.url && /^https?:\/\//.test(project.deployment.url));
  switch (phase) {
    case "provisioning":
      return {
        label: pickLang(lang, "در حال آماده‌سازی", "جارٍ التجهيز", "Provisioning"),
        description: needsBackend
          ? pickLang(
              lang,
              "دیتابیس Neon و پروژهٔ Vercel در حال ساخته شدن است؛ هنوز استقرار شروع نشده است.",
              "جارٍ إنشاء قاعدة بيانات Neon ومشروع Vercel؛ لم يبدأ النشر بعد.",
              "Creating your Neon database and Vercel project; deployment has not started yet.",
            )
          : pickLang(
              lang,
              "پروژهٔ Vercel در حال ساخته شدن است؛ هنوز استقرار شروع نشده است.",
              "جارٍ إنشاء مشروع Vercel؛ لم يبدأ النشر بعد.",
              "Creating your Vercel project; deployment has not started yet.",
            ),
      };
    case "deploying":
      return {
        label: pickLang(lang, "در حال استقرار", "جارٍ النشر", "Deploying"),
        description: pickLang(
          lang,
          "Vercel در حال Build و انتشار است؛ نشانی پس از آماده شدن نمایش داده می‌شود.",
          "يقوم Vercel بالبناء والنشر الآن؛ سيظهر الرابط فور الجاهزية.",
          "Vercel is building and deploying; your live URL will appear once ready.",
        ),
      };
    case "ready":
      return {
        label: pickLang(lang, "منتشر شده", "منشور وجاهز", "Live"),
        description: hasLiveUrl
          ? pickLang(lang, "سایت روی Vercel منتشر شده و در دسترس است.", "الموقع منشور ومتاح الآن على Vercel.", "Your website is live on Vercel.")
          : pickLang(
              lang,
              "استقرار تمام شده اما نشانی معتبری ثبت نشده است.",
              "اكتمل النشر لكن لم يُسجَّل رابط صالح بعد.",
              "Deployment completed, but no valid public URL was recorded.",
            ),
      };
    case "failed":
      return {
        label: pickLang(lang, "استقرار ناموفق", "فشل النشر", "Deploy failed"),
        description: pickLang(
          lang,
          "ساخت زیرساخت یا استقرار با خطا متوقف شد؛ پیام خطا را بخوانید و دوباره تلاش کنید.",
          "توقف تجهيز البنية أو النشر بسبب خطأ؛ راجع رسالة الخطأ وأعد المحاولة.",
          "Infrastructure provisioning or deployment failed; review the error and retry.",
        ),
      };
    default:
      return {
        label: pickLang(lang, "آماده استقرار", "جاهز للنشر", "Ready to deploy"),
        description: pickLang(
          lang,
          "هنوز استقراری برای این پروژه ثبت نشده است.",
          "لم يُسجَّل أي نشر لهذا المشروع بعد.",
          "No deployment has been created for this project yet.",
        ),
      };
  }
}

function PhaseSteps({ phase }: { phase: DeployPhase }) {
  const { lang } = useLanguage();
  const steps: { id: DeployPhase; label: string }[] = [
    { id: "provisioning", label: pickLang(lang, "آماده‌سازی زیرساخت", "تجهيز البنية التحتية", "Provisioning") },
    { id: "deploying", label: pickLang(lang, "استقرار روی Vercel", "النشر على Vercel", "Deploying on Vercel") },
    { id: "ready", label: pickLang(lang, "منتشر شده", "منشور وجاهز", "Live") },
  ];
  const current = steps.findIndex((step) => step.id === phase);
  return (
    <ol className="flex flex-col gap-2 sm:flex-row sm:items-center" aria-label={pickLang(lang, "مراحل استقرار", "مراحل النشر", "Deployment steps")}>
      {steps.map((step, index) => {
        const done = index < current || phase === "ready";
        const active = index === current && phase !== "ready";
        return (
          <li key={step.id} aria-current={active ? "step" : undefined} className="flex items-center gap-2 sm:flex-1">
            <span
              className={`grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-bold ${
                done ? "bg-success text-white" : active ? "bg-info-soft text-info-fg ring-1 ring-info-line" : "border border-line-strong text-muted"
              }`}
            >
              {done ? <Icon name="check" size={12} strokeWidth={3} /> : active ? <span className="spinner !size-3" aria-hidden="true" /> : formatLocalizedNumber(index + 1, lang)}
            </span>
            <span className={`text-sm ${active ? "font-semibold text-fg" : done ? "text-fg-2" : "text-muted"}`}>{step.label}</span>
            {index < steps.length - 1 && <span className={`hidden h-px flex-1 sm:block ${done ? "bg-success" : "bg-line"}`} aria-hidden="true" />}
          </li>
        );
      })}
    </ol>
  );
}

/** Vercel (+ Neon when the project needs a database). */
export function CloudDeploySection({ project, disabled, onProvision }: { project: ProjectView; disabled: boolean; onProvision: () => void }) {
  const { lang } = useLanguage();
  const deployment = project.deployment;
  const info = deployInfo(project);
  const needsBackend = Boolean(project.spec?.needsBackend);
  const isWebsite = project.kind === "website";
  const phase = info.phase;
  const text = localizedVercelDeployText(project, phase, lang);
  const busy = phase === "provisioning" || phase === "deploying";
  const ready = phase === "ready";
  const failed = phase === "failed";
  const slowProvisioning = useAfterDelay(phase === "provisioning", PROVISIONING_SLOW_MS);
  // The address is shown only once the deployment is really ready.
  const liveUrl = ready && deployment?.url && /^https?:\/\//.test(deployment.url) ? deployment.url : null;

  return (
    <Section
      icon="cloud"
      title={pickLang(lang, "استقرار روی Vercel + Neon", "النشر على Vercel + Neon", "Deploy on Vercel + Neon")}
      description={
        needsBackend
          ? isWebsite
            ? pickLang(
                lang,
                "یک دیتابیس PostgreSQL در Neon ساخته و schema.sql اجرا می‌شود، سپس سایت و API روی Vercel مستقر می‌شود.",
                "تُنشأ قاعدة بيانات PostgreSQL في Neon ويُنفَّذ schema.sql، ثم يُنشر الموقع وواجهة API على Vercel.",
                "Creates a Neon PostgreSQL database, applies schema.sql, and deploys the website and API to Vercel.",
              )
            : pickLang(
                lang,
                "یک دیتابیس PostgreSQL در Neon ساخته و schema.sql اجرا می‌شود، سپس API روی Vercel مستقر می‌شود و نشانی API در Build بعدی APK قرار می‌گیرد.",
                "تُنشأ قاعدة بيانات PostgreSQL في Neon ويُنفَّذ schema.sql، ثم تُنشر واجهة API على Vercel ويُضمَّن رابطها في بناء APK القادم.",
                "Creates a Neon PostgreSQL database, applies schema.sql, deploys the API to Vercel, and embeds the API URL in your next APK build.",
              )
          : isWebsite
            ? pickLang(
                lang,
                "سایت روی Vercel منتشر می‌شود و یک نشانی ‎*.vercel.app‎ با HTTPS می‌گیرد.",
                "يُنشر الموقع على Vercel ويحصل على رابط ‎*.vercel.app‎ مع شهادة HTTPS.",
                "Publishes your site on Vercel with an automatic HTTPS *.vercel.app URL.",
              )
            : pickLang(
                lang,
                "این اپلیکیشن بدون سرور اجرا می‌شود.",
                "هذا التطبيق يعمل بدون خادم.",
                "This app runs without a backend server.",
              )
      }
      actions={deployment && <span className={`${TONE_BADGE[PHASE_TONE[phase]]} badge-dot`}>{text.label}</span>}
    >
      <div className="flex flex-col gap-4 text-sm">
        {!needsBackend && !isWebsite ? (
          <div className="alert alert-success">
            <Icon name="check-circle" className="mt-1" />
            <span>
              {pickLang(
                lang,
                "این اپلیکیشن به استقرار ابری نیاز ندارد؛ نسخهٔ قابل نصب را از بخش Build بگیرید.",
                "لا يحتاج هذا التطبيق إلى نشر سحابي؛ يمكنك تنزيل النسخة القابلة للتثبيت من قسم البناء.",
                "This app does not require cloud deployment; download the installable APK from the Build section.",
              )}
            </span>
          </div>
        ) : (
          <>
            {!deployment && (
              <div className="empty-state">
                <span className="empty-state-icon">
                  <Icon name="rocket" />
                </span>
                <p className="font-semibold text-fg">
                  {pickLang(lang, "هنوز استقراری ثبت نشده است", "لم يُسجَّل أي نشر بعد", "No deployment yet")}
                </p>
                <p className="max-w-md text-xs leading-6">
                  {needsBackend
                    ? pickLang(
                        lang,
                        "پیش‌نیاز: توکن Vercel و کلید Neon در صفحهٔ «اتصال‌ها و کلیدها» و نصب اپ GitHub روی حساب Vercel.",
                        "المتطلب: رمز Vercel ومفتاح Neon في صفحة «الاتصالات والمفاتيح»، وتثبيت تطبيق GitHub على حساب Vercel.",
                        "Prerequisite: Vercel token & Neon API key in Connections & Keys, plus the GitHub app installed on your Vercel account.",
                      )
                    : pickLang(
                        lang,
                        "پیش‌نیاز: توکن Vercel در صفحهٔ «اتصال‌ها و کلیدها» و نصب اپ GitHub روی حساب Vercel.",
                        "المتطلب: رمز Vercel في صفحة «الاتصالات والمفاتيح»، وتثبيت تطبيق GitHub على حساب Vercel.",
                        "Prerequisite: Vercel token in Connections & Keys, plus the GitHub app installed on your Vercel account.",
                      )}
                </p>
                <button type="button" className="btn-primary mt-2" disabled={disabled} onClick={onProvision}>
                  <Icon name="rocket" size={16} />
                  {needsBackend
                    ? pickLang(lang, "ساخت دیتابیس Neon و استقرار روی Vercel", "إنشاء قاعدة Neon والنشر على Vercel", "Provision Neon DB & deploy to Vercel")
                    : pickLang(lang, "انتشار سایت روی Vercel", "نشر الموقع على Vercel", "Deploy website to Vercel")}
                </button>
              </div>
            )}

            {deployment && (
              <>
                {(busy || ready) && <PhaseSteps phase={phase} />}

                <div className={`grid gap-3 ${needsBackend ? "sm:grid-cols-2" : ""}`}>
                  {needsBackend && (
                    <div className="panel-muted flex items-start gap-3 p-3">
                      <Icon name="database" className="mt-0.5 text-muted" />
                      <div>
                        <div className="font-semibold text-fg">Neon PostgreSQL</div>
                        <div className={`mt-0.5 text-xs ${deployment.hasDatabase ? "text-success-fg" : phase === "provisioning" ? "text-info-fg" : "text-warning-fg"}`}>
                          {deployment.hasDatabase
                            ? pickLang(lang, "دیتابیس متصل است", "قاعدة البيانات متصلة", "Database connected")
                            : phase === "provisioning"
                              ? pickLang(lang, "در حال ساخت دیتابیس", "جارٍ إنشاء قاعدة البيانات", "Creating database")
                              : pickLang(lang, "اتصال دیتابیس تأیید نشده است", "لم يُؤكَّد اتصال قاعدة البيانات", "Database connection not confirmed")}
                        </div>
                      </div>
                    </div>
                  )}
                  <div className="panel-muted flex items-start gap-3 p-3">
                    <Icon name="cloud" className="mt-0.5 text-muted" />
                    <div>
                      <div className="font-semibold text-fg">Vercel</div>
                      <div className={`mt-0.5 text-xs ${ready ? "text-success-fg" : failed ? "text-danger-fg" : phase === "deploying" ? "text-info-fg" : "text-muted"}`}>
                        {ready
                          ? pickLang(lang, "منتشر شده است", "تم النشر", "Live")
                          : failed
                            ? pickLang(lang, "استقرار ناموفق", "فشل النشر", "Deploy failed")
                            : phase === "deploying"
                              ? pickLang(lang, "در حال Build و انتشار", "جارٍ البناء والنشر", "Building & deploying")
                              : phase === "provisioning"
                                ? pickLang(lang, "در حال ساخت پروژه", "جارٍ إنشاء المشروع", "Creating project")
                                : pickLang(lang, "پروژه هنوز ساخته نشده است", "لم يُنشأ المشروع بعد", "Project not created yet")}
                      </div>
                    </div>
                  </div>
                </div>

                {busy && (
                  <div role="status" className="alert alert-info">
                    <span className="spinner mt-1.5" aria-hidden="true" />
                    <div>
                      <div className="font-semibold">{text.label}</div>
                      <div className="text-xs leading-6">
                        {text.description}{" "}
                        {pickLang(lang, "وضعیت خودکار به‌روز می‌شود.", "تتحدّث الحالة تلقائياً.", "Status updates automatically.")}
                      </div>
                    </div>
                  </div>
                )}

                {slowProvisioning && (
                  <div role="note" className="alert alert-warning">
                    <Icon name="alert" className="mt-1" />
                    <span className="text-xs leading-6">
                      {pickLang(
                        lang,
                        "بیش از ۵ دقیقه است که این مرحله تغییری نکرده است. اگر درخواست ساخت در میانهٔ کار قطع شده باشد، از داخل صفحه قابل ادامه نیست و نیاز به بازیابی سمت سرور دارد؛ صفحه را دوباره باز کنید؛ اگر وضعیت همچنان همین بود، این حالت از داخل برنامه قابل ادامه نیست.",
                        "لم تتغير هذه المرحلة منذ أكثر من ٥ دقائق. إذا انقطع طلب التجهيز أثناء العمل، فلن يمكن متابعته من داخل الصفحة ويحتاج إلى استعادة من جهة الخادم؛ أعد فتح الصفحة للتحقق.",
                        "This step has not changed for over 5 minutes. If the provisioning request was interrupted mid-flight, refresh the page to verify whether server-side recovery is needed.",
                      )}
                    </span>
                  </div>
                )}

                {ready && !liveUrl && (
                  <div className="alert alert-warning">
                    <Icon name="alert" className="mt-1" />
                    <span>{text.description}</span>
                  </div>
                )}

                {liveUrl && (
                  <>
                    <div className="alert alert-success">
                      <Icon name="check-circle" className="mt-1" />
                      <span>
                        {needsBackend
                          ? pickLang(lang, "زیرساخت ابری پروژه آمادهٔ استفاده است.", "البنية السحابية للمشروع جاهزة للاستخدام.", "Your cloud infrastructure is live and ready.")
                          : text.description}
                      </span>
                    </div>
                    <div className="panel-muted flex flex-wrap items-center justify-between gap-3 p-3">
                      <div className="min-w-0">
                        <div className="text-xs text-muted">
                          {pickLang(lang, "نشانی سایت / API", "رابط الموقع / API", "Website / API URL")}
                        </div>
                        <ExternalLink href={liveUrl} className="ltr mt-0.5 break-all">
                          {liveUrl}
                        </ExternalLink>
                      </div>
                      <a href={liveUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm">
                        <Icon name="external" size={14} />
                        {pickLang(lang, "باز کردن", "فتح", "Open")}
                      </a>
                    </div>
                  </>
                )}

                {failed && (
                  <div role="alert" className="flex flex-col gap-3 rounded-xl border border-danger-line bg-danger-soft p-3 text-danger-fg">
                    <div className="font-semibold">
                      {pickLang(lang, "استقرار با خطا مواجه شد.", "واجه النشر خطأً.", "Deployment failed.")}
                    </div>
                    <p className="text-xs">
                      {pickLang(
                        lang,
                        "آماده‌سازی سایت کامل نشد؛ می‌توانید تنظیمات اتصال را بررسی و دوباره تلاش کنید.",
                        "لم يكتمل تجهيز الموقع؛ يمكنك مراجعة إعدادات الاتصال والمحاولة مجدداً.",
                        "Site setup did not complete; check your connection settings and try again.",
                      )}
                    </p>
                    <p className="text-xs leading-6">
                      {text.description}{" "}
                      {pickLang(
                        lang,
                        "تنظیمات اتصال Vercel و Neon را در صفحهٔ «اتصال‌ها و کلیدها» بررسی کنید.",
                        "راجع إعدادات اتصال Vercel وNeon في صفحة «الاتصالات والمفاتيح».",
                        "Verify your Vercel and Neon credentials on the Connections & Keys page.",
                      )}
                    </p>
                    <div>
                      <button type="button" className="btn-primary btn-sm" disabled={disabled} onClick={onProvision}>
                        <Icon name="refresh" size={14} />
                        {pickLang(lang, "تلاش دوباره", "إعادة المحاولة", "Retry")}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}
        <GuideToggle id="vercel-neon" />
      </div>
    </Section>
  );
}

interface InstallInstructions {
  token: string;
  command: string;
  cloudInit: string;
  expiresAt: string;
}

const VPS_GUIDES: Record<string, GuideId> = { own: "own-vps", oracle: "oracle", gcp: "gcp", aws: "aws" };

const CLOUD_INIT_LABEL: Record<string, string> = {
  oracle: "Initialization script (Oracle)",
  gcp: "Startup script (Google Cloud)",
  aws: "User data (AWS)",
};

/** The deploy agent on the user's own or a free VPS: install command, live status, logs, repair. */
export function VpsDeploySection({
  project,
  disabled,
  onChange,
  onError,
  onFix,
  canFix,
  track,
}: {
  project: ProjectView;
  disabled: boolean;
  onChange: (project: ProjectView) => void;
  onError: (message: string | null) => void;
  onFix: () => void;
  canFix: boolean;
  /** Runs a request as a tracked operation so background polling cannot overwrite its result. */
  track: <T>(operation: () => Promise<T>) => Promise<T>;
}) {
  const { lang } = useLanguage();
  const [install, setInstall] = useState<InstallInstructions | null>(null);
  const [busy, setBusy] = useState(false);
  const vps = project.vps;
  const own = project.vpsProvider === "own";
  const status = vps ? vpsStatus(vps.status, lang) : null;

  async function createCommand() {
    setBusy(true);
    onError(null);
    try {
      await track(async () => {
        const data = await api<{ install: InstallInstructions; project: ProjectView }>(`/api/projects/${project.id}/vps`, { method: "POST" });
        setInstall(data.install);
        onChange(data.project);
      });
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    if (
      !confirm(
        pickLang(
          lang,
          "اتصال این سرور حذف شود؟ کلید استقرار از GitHub پاک می‌شود؛ خود سرور دست نمی‌خورد.",
          "هل تريد فصل هذا الخادم؟ سيُحذف مفتاح النشر من GitHub ولن يُمسّ الخادم نفسه.",
          "Disconnect this server? The deploy key will be removed from GitHub; your server itself won't be touched.",
        ),
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await track(async () => {
        const data = await api<{ project: ProjectView }>(`/api/projects/${project.id}/vps`, { method: "DELETE" });
        setInstall(null);
        onChange(data.project);
      });
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section
      icon="server"
      title={
        own
          ? pickLang(lang, "استقرار روی VPS شخصی", "النشر على خادم VPS خاص", "Deploy to your own VPS")
          : pickLang(lang, "استقرار روی VPS رایگان", "النشر على خادم VPS مجاني", "Deploy to a free VPS")
      }
      description={
        project.spec?.needsBackend
          ? pickLang(
              lang,
              "ایجنت Idea2App کد را با یک کلید فقط‌خواندنی از GitHub می‌گیرد، Build می‌کند، PostgreSQL و API را راه می‌اندازد، با HTTPS منتشر می‌کند و هر ۲ دقیقه Commit جدید را خودکار مستقر می‌کند.",
              "يجلب وكيل Idea2App الكود من GitHub بمفتاح للقراءة فقط، ويبنيه، ويشغّل PostgreSQL وAPI، وينشره بـ HTTPS، ويحدّث كل Commit جديد تلقائياً كل دقيقتين.",
              "The Idea2App agent pulls your code from GitHub with a read-only key, builds it, starts PostgreSQL and the API, serves it over HTTPS, and auto-deploys new commits every 2 minutes.",
            )
          : pickLang(
              lang,
              "ایجنت Idea2App کد را با یک کلید فقط‌خواندنی از GitHub می‌گیرد، Build می‌کند، با HTTPS منتشر می‌کند و هر ۲ دقیقه Commit جدید را خودکار مستقر می‌کند.",
              "يجلب وكيل Idea2App الكود من GitHub بمفتاح للقراءة فقط، ويبنيه، وينشره بـ HTTPS، ويحدّث كل Commit جديد تلقائياً كل دقيقتين.",
              "The Idea2App agent pulls your code from GitHub with a read-only key, builds it, serves it over HTTPS, and auto-deploys new commits every 2 minutes.",
            )
      }
      actions={
        status &&
        vps?.registered && (
          // An online agent that stopped reporting is not shown as a plain success.
          <span className={`${TONE_BADGE[vps.stale && vps.status === "online" ? "warning" : status.tone]} badge-dot`}>
            {vps.stale && vps.status === "online"
              ? pickLang(lang, "فعال، بدون گزارش اخیر", "نشط بلا تقرير حديث", "Online, no recent heartbeat")
              : status.label}
          </span>
        )
      }
    >
      <div className="flex flex-col gap-4 text-sm">
        {vps && vps.registered && status && (
          <div className="panel overflow-hidden">
            <dl className="divide-y divide-line px-4">
              <Fact label={pickLang(lang, "سرور", "الخادم", "Server")}>
                <span className="ltr">
                  {vps.hostname}
                  {vps.ip ? ` · ${vps.ip}` : ""}
                </span>
              </Fact>
              {vps.url && vps.status === "online" && (
                <Fact label={pickLang(lang, "نشانی", "الرابط", "URL")}>
                  <ExternalLink href={vps.url} className="ltr">
                    {vps.url}
                  </ExternalLink>
                </Fact>
              )}
              {vps.deployedCommit && (
                <Fact label={pickLang(lang, "Commit مستقر", "الـ Commit المنشور", "Deployed commit")}>
                  <span className="ltr font-mono text-xs">{vps.deployedCommit.slice(0, 7)}</span>
                </Fact>
              )}
              {vps.lastReportAt && (
                <Fact label={pickLang(lang, "آخرین گزارش", "آخر تقرير", "Last heartbeat")}>
                  {formatLocalizedDateTime(vps.lastReportAt, lang)}
                </Fact>
              )}
            </dl>
            {vps.lastMessage && <p className="border-t border-line px-4 py-2.5 text-xs text-muted">{vps.lastMessage}</p>}

            {vps.stale && (
              <div className="alert alert-warning m-3">
                <Icon name="alert" className="mt-1" />
                <span>
                  {pickLang(
                    lang,
                    "بیش از ۱۰ دقیقه است که سرور گزارشی نفرستاده؛ ممکن است خاموش یا بدون اینترنت باشد. روی سرور بزنید: ",
                    "لم يُرسل الخادم أي تقرير منذ أكثر من ١٠ دقائق؛ قد يكون متوقفاً أو بلا إنترنت. نفّذ على الخادم: ",
                    "Your server hasn't reported in over 10 minutes; it may be offline or disconnected. Run on the server: ",
                  )}
                  <code className="kbd">sudo idea2app status</code>
                </span>
              </div>
            )}

            {canFix && (
              <div className="flex flex-wrap items-center gap-3 border-t border-danger-line bg-danger-soft px-4 py-3">
                <button className="btn-primary" disabled={disabled} onClick={onFix}>
                  <Icon name="hammer" size={16} />
                  {pickLang(lang, "اصلاح خودکار خطا با هوش مصنوعی", "إصلاح الخطأ تلقائياً بالذكاء الاصطناعي", "Auto-fix error with AI")}
                </button>
                <span className="text-xs leading-6 text-danger-fg">
                  {pickLang(
                    lang,
                    "گزارش استقرار برای مدل ارسال می‌شود؛ کد اصلاح‌شده Commit و روی سرور دوباره مستقر می‌شود.",
                    "يُرسل سجل النشر إلى النموذج؛ ويُرفع الكود المُصلَح ليُعاد نشره تلقائياً على الخادم.",
                    "The deploy log is sent to AI; the fixed code is committed and re-deployed to your server automatically.",
                  )}
                </span>
              </div>
            )}

            <div className="flex flex-wrap gap-2 border-t border-line px-4 py-3">
              <button className="btn-secondary btn-sm" disabled={disabled || busy} onClick={createCommand}>
                <Icon name="refresh" size={14} />
                {pickLang(lang, "نصب روی سرور دیگر / نصب دوباره", "التثبيت على خادم آخر / إعادة التثبيت", "Install on another server / Reinstall")}
              </button>
              <button className="btn-danger btn-sm" disabled={busy} onClick={disconnect}>
                <Icon name="trash" size={14} />
                {pickLang(lang, "قطع اتصال سرور", "فصل الخادم", "Disconnect server")}
              </button>
            </div>
          </div>
        )}

        {(!vps || !vps.registered) && !install && (
          <div className="empty-state">
            <span className="empty-state-icon">
              <Icon name="server" />
            </span>
            {vps && !vps.registered ? (
              <p className="max-w-md text-xs leading-6 text-warning-fg">
                {pickLang(
                  lang,
                  "منتظر اجرای نصب‌کننده روی سرور. اگر دستور قبلی را ندارید، دستور تازه بسازید (دستور قبلی باطل می‌شود).",
                  "بانتظار تشغيل أمر التثبيت على الخادم. إذا فقدت الأمر السابق، أنشئ أمراً جديداً (سيبطل الأمر السابق).",
                  "Waiting for the installer to run on your server. If you lost the previous command, generate a new one (invalidates the old token).",
                )}
              </p>
            ) : (
              <p className="font-semibold text-fg">
                {pickLang(lang, "سروری متصل نیست", "لا يوجد خادم متصل", "No server connected")}
              </p>
            )}
            <button className="btn-primary mt-2" disabled={disabled || busy} onClick={createCommand}>
              {busy ? <span className="spinner" aria-hidden="true" /> : <Icon name="terminal" size={16} />}
              {busy
                ? pickLang(lang, "در حال ساخت…", "جارٍ الإنشاء…", "Generating…")
                : own
                  ? pickLang(lang, "ساخت دستور نصب", "إنشاء أمر التثبيت", "Generate install command")
                  : pickLang(lang, "ساخت اسکریپت نصب خودکار", "إنشاء سكربت التثبيت التلقائي", "Generate auto-install script")}
            </button>
          </div>
        )}

        {install && (
          <div className="flex flex-col gap-4 rounded-xl border border-primary-line bg-primary-soft/40 p-4">
            <div className="alert alert-warning">
              <Icon name="shield" className="mt-1" />
              <span>
                {pickLang(
                  lang,
                  `این دستور یک توکن یک‌بارمصرف دارد و تا ${formatLocalizedDateTime(install.expiresAt, lang)} معتبر است. آن را با کسی به اشتراک نگذارید. بعد از اجرا، این صفحه خودکار وضعیت سرور را نشان می‌دهد.`,
                  `يحتوي هذا الأمر على رمز للاستخدام مرة واحدة صالح حتى ${formatLocalizedDateTime(install.expiresAt, lang)}. لا تشاركه مع أحد. بعد التنفيذ، ستعرض هذه الصفحة حالة الخادم تلقائياً.`,
                  `This command contains a one-time token valid until ${formatLocalizedDateTime(install.expiresAt, lang)}. Do not share it. Once executed, this page will automatically show your server status.`,
                )}
              </span>
            </div>
            {own ? (
              <>
                <CopyBox
                  label={pickLang(lang, "روی سرور (با SSH) این دستور را اجرا کنید:", "نفّذ هذا الأمر على الخادم عبر SSH:", "Run this command on your server via SSH:")}
                  value={install.command}
                />
                <details>
                  <summary className="text-xs font-medium text-muted hover:text-fg">
                    {pickLang(
                      lang,
                      "سرور را تازه می‌سازید؟ اسکریپت cloud-init / user-data",
                      "تُنشئ خادماً جديداً؟ سكربت cloud-init / user-data",
                      "Creating a brand-new server? Use the cloud-init / user-data script",
                    )}
                  </summary>
                  <div className="mt-2">
                    <CopyBox label="cloud-init" value={install.cloudInit} />
                  </div>
                </details>
              </>
            ) : (
              <>
                <CopyBox
                  label={pickLang(
                    lang,
                    `این اسکریپت را هنگام ساخت سرور در ${CLOUD_INIT_LABEL[project.vpsProvider ?? "oracle"] ?? "cloud-init"} قرار دهید:`,
                    `ضع هذا السكربت أثناء إنشاء الخادم في حقل ${CLOUD_INIT_LABEL[project.vpsProvider ?? "oracle"] ?? "cloud-init"}:`,
                    `Paste this script into ${CLOUD_INIT_LABEL[project.vpsProvider ?? "oracle"] ?? "cloud-init"} when creating your server:`,
                  )}
                  value={install.cloudInit}
                />
                <details>
                  <summary className="text-xs font-medium text-muted hover:text-fg">
                    {pickLang(
                      lang,
                      "سرور را قبلاً ساخته‌اید؟ دستور SSH",
                      "هل أنشأت الخادم مسبقاً؟ أمر SSH",
                      "Already created your server? Use the SSH command",
                    )}
                  </summary>
                  <div className="mt-2">
                    <CopyBox
                      label={pickLang(lang, "روی سرور اجرا کنید:", "نفّذ على الخادم:", "Run on your server:")}
                      value={install.command}
                    />
                  </div>
                </details>
              </>
            )}
          </div>
        )}

        <GuideToggle id={VPS_GUIDES[project.vpsProvider ?? "own"] ?? "own-vps"} />
      </div>
    </Section>
  );
}
