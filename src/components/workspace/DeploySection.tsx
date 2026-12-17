"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { formatLocalizedDateTime, pickLang } from "@/lib/i18n";
import type { ProjectView } from "@/lib/projects";
import { api } from "../api";
import { GuideToggle } from "../guides/Guide";
import type { GuideId } from "../guides/data";
import { Icon } from "../ui/Icon";
import { TONE_BADGE, vpsStatus } from "../ui/status";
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
