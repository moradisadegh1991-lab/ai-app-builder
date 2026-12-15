"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Progress, Select, Spinner } from "glisse";
import { useLanguage } from "@/components/LanguageProvider";
import {
  agentRoleLabel,
  formatLocalizedNumber,
  formatLocalizedToman,
  pickLang,
  projectKindLabel,
  type AppLanguage,
} from "@/lib/i18n";
import type { ProjectView } from "@/lib/projects";
import { api, type ProviderInfo, type ProvidersResponse } from "./api";
import { FAST_TRACK_QUERY_PARAM, fastTrackStorageKey, nextFastTrackAction } from "@/lib/fast-track";
import { friendlyError } from "./friendly-error";
import { StatusBadge } from "./StatusBadge";
import { Icon } from "./ui/Icon";
import { SpotlightCard, StepJourneyStrip, type JourneyStepItem } from "./ui/StudioEffects";
import { TONE_BADGE } from "./ui/status";
import { ActivityPanel } from "./workspace/ActivityPanel";
import { AgentModelPreferences } from "./workspace/AgentModelPreferences";
import { AgentTeamPanel } from "./workspace/AgentTeamPanel";
import { BuildSection } from "./workspace/BuildSection";
import { CodeSection } from "./workspace/CodeSection";
import { CostEstimate } from "./workspace/CostEstimate";
import { VisualStudio } from "./workspace/VisualStudio";
import { CloudDeploySection, LocalDeploySection, VpsDeploySection } from "./workspace/DeploySection";
import { CustomDomainCard } from "./workspace/CustomDomainCard";
import { InstantPublishCard } from "./workspace/InstantPublishCard";
import { ProjectAnalyticsCard } from "./workspace/ProjectAnalyticsCard";
import {
  currentSection,
  initialWorkspaceError,
  nextAction,
  reconcileSyncedError,
  workspaceFacts,
  workspacePrimaryState,
  workspaceSections,
  type NextAction,
  type SectionId,
  type WorkspaceError,
  type WorkspaceFacts,
  type WorkspacePrimaryState,
  type WorkspaceSection,
} from "./workspace/model";
import { OverviewSection } from "./workspace/OverviewSection";
import { PreviewSection } from "./workspace/PreviewSection";
import { RequirementsSection } from "./workspace/RequirementsSection";
import { WorkspaceNav } from "./workspace/WorkspaceNav";
import { readTriggeredBuild, safeStorage, shouldAutoFix, writeTriggeredBuild } from "./workspace/autofix";
import { ResponseGate } from "./workspace/sync";
import { useAutoFixPreference } from "./workspace/useAutoFixPreference";
import { useProjectSync } from "./workspace/useProjectSync";

type Busy = null | "spec" | "approve" | "code" | "modules" | "publish" | "cloudApk" | "restore" | "github" | "rebuild" | "fix" | "edit" | "cloud";

function busyMessageText(kind: Exclude<Busy, null>, lang: AppLanguage): string {
  switch (kind) {
    case "spec":
      return pickLang(
        lang,
        "هوش مصنوعی در حال تحلیل ایده است (معمولاً کمتر از یک دقیقه)…",
        "يقوم الذكاء الاصطناعي بتحليل الفكرة الآن (عادةً أقل من دقيقة)…",
        "AI is analyzing your idea (usually under a minute)…",
      );
    case "approve":
      return pickLang(lang, "در حال ذخیره…", "جارٍ الحفظ…", "Saving…");
    case "code":
      return pickLang(
        lang,
        "موتور هوشمند در حال ساخت و اعتبارسنجی کد است (معمولاً ۳۰ تا ۹۰ ثانیه)…",
        "يقوم المحرّك الذكي ببناء الكود والتحقّق منه الآن (عادةً ٣٠ إلى ٩٠ ثانية)…",
        "The AI engine is generating and verifying your code (usually 30–90 seconds)…",
      );
    case "modules":
      return pickLang(
        lang,
        "در حال نصب و اعتبارسنجی ماژول‌های کسب‌وکار…",
        "جارٍ تثبيت وحدات الأعمال والتحقّق منها…",
        "Installing and verifying business modules…",
      );
    case "publish":
      return pickLang(
        lang,
        "در حال آماده‌سازی و انتشار فوری روی ساب‌دامین مدیریت‌شده…",
        "جارٍ التجهيز والنشر الفوري على النطاق الفرعي المُدار…",
        "Preparing and publishing to your managed subdomain…",
      );
    case "cloudApk":
      return pickLang(
        lang,
        "در حال ارسال کد به زیرساخت بیلد ابری برای ساخت فایل APK…",
        "جارٍ إرسال الكود إلى البنية السحابية لبناء ملف APK…",
        "Sending code to Cloud APK Builder to compile your APK…",
      );
    case "restore":
      return pickLang(
        lang,
        "در حال بازگردانی نسخهٔ انتخاب‌شده…",
        "جارٍ استعادة الإصدار المحدّد…",
        "Restoring selected version…",
      );
    case "github":
      return pickLang(
        lang,
        "در حال ساخت Repository و ثبت کد در GitHub…",
        "جارٍ إنشاء المستودع ورفع الكود إلى GitHub…",
        "Creating repository and pushing code to GitHub…",
      );
    case "rebuild":
      return pickLang(lang, "در حال شروع Build جدید…", "جارٍ بدء عملية بناء جديدة…", "Starting a new build…");
    case "fix":
      return pickLang(
        lang,
        "هوش مصنوعی در حال بررسی گزارش خطا و اصلاح کد است…",
        "يقوم الذكاء الاصطناعي بمراجعة سجل الخطأ وإصلاح الكود…",
        "AI is inspecting the error log and fixing the code…",
      );
    case "edit":
      return pickLang(
        lang,
        "هوش مصنوعی در حال اعمال تغییر روی کد است؛ بعد از آن Build جدید شروع می‌شود…",
        "يقوم الذكاء الاصطناعي بتطبيق التعديل على الكود؛ بعدها سيبدأ بناء جديد…",
        "AI is applying your changes to the code; a fresh build will follow…",
      );
    case "cloud":
      return pickLang(
        lang,
        "در حال ساخت دیتابیس Neon و پروژه Vercel…",
        "جارٍ إنشاء قاعدة بيانات Neon ومشروع Vercel…",
        "Provisioning Neon database and Vercel project…",
      );
  }
}

function localizedErrorText(raw: string, lang: AppLanguage): string {
  if (lang === "fa") return friendlyError(raw);
  if (/اعتبار درگاه هوش مصنوعی آروان/i.test(raw)) {
    return pickLang(
      lang,
      friendlyError(raw),
      "رصيد بوابة Arvan AI غير كافٍ. اشحن رصيد الحساب أو أدخل مفتاح API شخصياً في صفحة «الإعدادات».",
      "Insufficient Arvan AI gateway balance. Top up the gateway balance or add a personal API key in Settings.",
    );
  }
  if (/402|اعتبار سرویس هوش مصنوعی|balance must be higher/i.test(raw)) {
    return pickLang(
      lang,
      friendlyError(raw),
      "رصيد خدمة الذكاء الاصطناعي غير كافٍ. راجع الرصيد أو المفتاح الشخصي في قسم الاتصالات وحاول مجدداً.",
      "Insufficient AI service credit. Check your balance or personal API key in Connections and try again.",
    );
  }
  if (/429|محدودیت نرخ|rate limit/i.test(raw)) {
    return pickLang(
      lang,
      friendlyError(raw),
      "تم بلوغ حدّ الطلبات مؤقتاً لدى المزوّد. انتظر بضع لحظات ثم أعد المحاولة.",
      "The upstream AI provider temporarily hit a rate limit. Please wait a moment and try again.",
    );
  }
  if (/AI provider error 50[234]|HTTP 50[234]/i.test(raw)) {
    return pickLang(
      lang,
      friendlyError(raw),
      "واجهت خدمة الذكاء الاصطناعي خطأً مؤقتاً من الخادم. انتظر قليلاً وأعد المحاولة.",
      "The upstream AI service returned a temporary server error. Please try again shortly.",
    );
  }
  if (/AI provider error (?:400|404)|model.*not found|invalid.*model|مدل.*در دسترس نیست/i.test(raw)) {
    return pickLang(
      lang,
      friendlyError(raw),
      "نموذج الذكاء الاصطناعي المحدّد غير متاح حالياً. اختر نموذجاً آخر أو راجع إعدادات البوابة.",
      "The selected AI model is currently unavailable. Choose another model or check your provider settings.",
    );
  }
  if (/GitHub توکن|مجوز اجرای Workflow|دسترسی workflow/i.test(raw)) {
    return pickLang(
      lang,
      friendlyError(raw),
      "انتهت صلاحية ربط حساب GitHub أو أن أذوناته ناقصة. أعد ربط GitHub من «الإعدادات ← الاتصالات».",
      "Your GitHub token expired or lacks workflow permissions. Reconnect GitHub in Settings → Connections.",
    );
  }
  if (/401|unauthorized|نشست.*منقضی/i.test(raw)) {
    return pickLang(
      lang,
      friendlyError(raw),
      "انتهت جلستك؛ يُرجى تسجيل الدخول مجدداً.",
      "Your session has expired; please sign in again.",
    );
  }
  if (/سقف مصرف|بودجهٔ باقی|سهمیه|بیش از حد مجاز/i.test(raw)) {
    return pickLang(
      lang,
      friendlyError(raw),
      "حصة الذكاء الاصطناعي الحالية لا تكفي لهذا الطلب. يمكنك الترقية أو إضافة مفتاح شخصي في الإعدادات.",
      "Your current AI quota is not enough for this request. Upgrade your plan or add a personal API key in Settings.",
    );
  }
  if (/حساب GitHub متصل نیست/i.test(raw)) {
    return pickLang(
      lang,
      friendlyError(raw),
      "يرجى ربط حساب GitHub من صفحة «الإعدادات» أولاً لحفظ المشروع وبناء المخرجات.",
      "Connect your GitHub account in Settings first to store your code and run builds.",
    );
  }
  if (/توکن Vercel|کلید API نئون/i.test(raw)) {
    return pickLang(
      lang,
      friendlyError(raw),
      "لم تُضبط مفاتيح النشر السحابي بعد. أضف رمز Vercel أو مفتاح Neon في «الإعدادات».",
      "Cloud deploy credentials are not configured. Add your Vercel token or Neon key in Settings.",
    );
  }
  if (/در حال کار روی این پروژه|عملیاتی در صف است/i.test(raw)) {
    return pickLang(
      lang,
      friendlyError(raw),
      "الفريق يعمل حالياً على هذا المشروع. انتظر قليلاً حتى تكتمل المرحلة الجارية.",
      "The AI team is already working on this project. Please wait for the active stage to finish.",
    );
  }
  return pickLang(
    lang,
    friendlyError(raw),
    "لم تكتمل هذه الخطوة. يُرجى المحاولة مجدداً بعد لحظات، أو مراجعة الاتصالات وإعدادات المشروع.",
    "This step could not be completed. Please try again shortly, or check your project connections and settings.",
  );
}

function localizedDeployLabel(project: ProjectView, lang: AppLanguage): string {
  if (project.hosting === "none") return pickLang(lang, "اجرا روی گوشی", "التشغيل على الهاتف", "Run on device");
  if (project.hosting === "vercel") return "Vercel + Neon";
  return project.vpsProvider === "own"
    ? pickLang(lang, "VPS شخصی", "خادم VPS خاص", "Own VPS")
    : pickLang(lang, "VPS رایگان", "خادم VPS مجاني", "Free VPS");
}

function localizedDeployPhaseText(project: ProjectView, facts: WorkspaceFacts, lang: AppLanguage): { label: string; description: string } {
  const { deploy } = facts;
  if (lang === "fa") return { label: deploy.label, description: deploy.description };
  if (deploy.target === "vercel") {
    switch (deploy.phase) {
      case "provisioning":
        return {
          label: pickLang(lang, "در حال آماده‌سازی", "جارٍ التجهيز", "Provisioning"),
          description: project.spec?.needsBackend
            ? pickLang(lang, deploy.description, "جارٍ إنشاء قاعدة Neon ومشروع Vercel.", "Creating Neon database and Vercel project.")
            : pickLang(lang, deploy.description, "جارٍ إنشاء مشروع Vercel.", "Creating Vercel project."),
        };
      case "deploying":
        return {
          label: pickLang(lang, "در حال استقرار", "جارٍ النشر", "Deploying"),
          description: pickLang(lang, deploy.description, "يقوم Vercel بالبناء والنشر الآن.", "Vercel is building and deploying now."),
        };
      case "ready":
        return {
          label: pickLang(lang, "منتشر شده", "منشور وجاهز", "Live"),
          description: facts.previewUrl
            ? pickLang(lang, deploy.description, "الموقع منشور ومتاح على Vercel.", "Your site is live on Vercel.")
            : pickLang(lang, deploy.description, "اكتمل النشر لكن لم يُسجَّل رابط صالح بعد.", "Deployment finished, but no valid URL was recorded."),
        };
      case "failed":
        return {
          label: pickLang(lang, "استقرار ناموفق", "فشل النشر", "Deploy failed"),
          description: pickLang(lang, deploy.description, "توقف النشر بسبب خطأ؛ راجع التفاصيل وأعد المحاولة.", "Deployment failed; check the details and retry."),
        };
      default:
        return {
          label: pickLang(lang, "آماده استقرار", "جاهز للنشر", "Ready to deploy"),
          description: pickLang(lang, deploy.description, "لم يُسجَّل أي نشر لهذا المشروع بعد.", "No deployment has been created yet."),
        };
    }
  }
  if (deploy.target === "vps") {
    switch (deploy.phase) {
      case "waiting":
        return {
          label: pickLang(lang, "منتظر نصب روی سرور", "بانتظار التثبيت على الخادم", "Waiting for server"),
          description: pickLang(lang, deploy.description, "نفّذ أمر التثبيت على الخادم وستتحدّث الصفحة تلقائياً.", "Run the install command on your server; this page updates automatically."),
        };
      case "deploying":
        return {
          label: pickLang(lang, "در حال استقرار روی سرور", "جارٍ النشر على الخادم", "Deploying to server"),
          description: pickLang(lang, deploy.description, "يقوم الوكيل بجلب آخر نسخة وبنائها وتشغيلها.", "The agent is pulling, building, and launching the latest release."),
        };
      case "ready":
        return deploy.attention
          ? {
              label: pickLang(lang, "فعال، بدون گزارش اخیر", "نشط بلا تقرير حديث", "Online, stale heartbeat"),
              description: pickLang(lang, deploy.description, "لم يُرسل الوكيل تقريراً منذ أكثر من ١٠ دقائق.", "Agent hasn't reported in over 10 minutes."),
            }
          : {
              label: pickLang(lang, "فعال", "متصل ونشط", "Online"),
              description: pickLang(lang, deploy.description, "الموقع متاح الآن على خادمك.", "Your site is live on your server."),
            };
      case "failed":
        return {
          label: pickLang(lang, "استقرار ناموفق", "فشل النشر", "Deploy failed"),
          description: pickLang(lang, deploy.description, "فشل النشر على الخادم؛ راجع السجل أو استخدم الإصلاح التلقائي.", "Server deploy failed; check logs or run AI auto-fix."),
        };
      default:
        return {
          label: pickLang(lang, "سروری متصل نیست", "لا يوجد خادم متصل", "No server connected"),
          description: pickLang(lang, deploy.description, "أنشئ أمر التثبيت ونفّذه على الخادم.", "Generate the install command and run it on your server."),
        };
    }
  }
  return facts.buildSucceeded
    ? {
        label: pickLang(lang, "آماده نصب", "جاهز للتثبيت", "Ready to install"),
        description: pickLang(lang, deploy.description, "ملف APK جاهز للتنزيل والتثبيت.", "Your APK is built and ready to download."),
      }
    : {
        label: pickLang(lang, "اجرا روی گوشی", "التشغيل على الهاتف", "Run on device"),
        description: pickLang(lang, deploy.description, "بعد نجاح البناء سيصبح ملف APK متاحاً للتنزيل.", "Once the build succeeds, your APK will be ready to download."),
      };
}

function localizeSections(
  base: WorkspaceSection[],
  project: ProjectView,
  facts: WorkspaceFacts,
  lang: AppLanguage,
): WorkspaceSection[] {
  if (lang === "fa") return base;
  const managedBuild = project.build?.provider === "managed";
  const deployText = localizedDeployPhaseText(project, facts, lang);
  return base.map((section) => {
    switch (section.id) {
      case "overview":
        return {
          ...section,
          label: pickLang(lang, section.label, "نظرة عامة", "Overview"),
          hint: pickLang(lang, section.hint, "الملخص والخطوة التالية", "Summary & next step"),
        };
      case "requirements":
        return {
          ...section,
          label: pickLang(lang, section.label, "المتطلبات", "Blueprint"),
          hint: facts.specApproved
            ? pickLang(lang, section.hint, "معتمد", "Approved")
            : project.spec
              ? pickLang(lang, section.hint, "بانتظار التأكيد", "Awaiting approval")
              : pickLang(lang, section.hint, "لم يُحلّل بعد", "Not analyzed"),
        };
      case "code":
        return {
          ...section,
          label: pickLang(lang, section.label, "كود المشروع", "Code Studio"),
          hint: facts.hasCode
            ? pickLang(
                lang,
                section.hint,
                `${formatLocalizedNumber(project.generation?.files.length ?? 0, lang)} ملفات`,
                `${formatLocalizedNumber(project.generation?.files.length ?? 0, lang)} files`,
              )
            : facts.specApproved
              ? pickLang(lang, section.hint, "جاهز للتوليد", "Ready to generate")
              : pickLang(lang, section.hint, "مقفل", "Locked"),
        };
      case "preview":
        return {
          ...section,
          label: pickLang(lang, section.label, "معاينة مباشرة", "Live Preview"),
          hint: pickLang(lang, section.hint, "النسخة المنشورة", "Published version"),
        };
      case "build":
        return {
          ...section,
          label: facts.isWebsite
            ? pickLang(lang, section.label, "GitHub والبناء", "GitHub & Build")
            : pickLang(lang, section.label, "بناء APK", "Build APK"),
          hint: project.build
            ? facts.buildRunning
              ? managedBuild
                ? pickLang(lang, section.hint, "البناء السحابي جارٍ", "Cloud build running")
                : pickLang(lang, section.hint, "قيد التنفيذ", "In progress")
              : facts.buildSucceeded
                ? managedBuild && project.build.isOutdated
                  ? pickLang(lang, section.hint, "نسخة جديدة جاهزة للبناء", "New version ready")
                  : managedBuild
                    ? pickLang(lang, section.hint, "APK جاهز للتنزيل", "APK ready")
                    : pickLang(lang, section.hint, "بناء ناجح", "Build succeeded")
                : facts.buildFailed
                  ? pickLang(lang, section.hint, "فشل البناء", "Build failed")
                  : pickLang(lang, section.hint, "انتهى", "Completed")
            : project.repo
              ? pickLang(lang, section.hint, "على GitHub", "On GitHub")
              : facts.hasCode
                ? facts.isWebsite
                  ? pickLang(lang, section.hint, "جاهز للرفع", "Ready to push")
                  : project.cloudApk?.configured
                    ? pickLang(lang, section.hint, "البناء السحابي جاهز", "Cloud APK ready")
                    : pickLang(lang, section.hint, "جاهز للبناء", "Ready to build")
                : pickLang(lang, section.hint, "مقفل", "Locked"),
        };
      case "deploy":
        return {
          ...section,
          label: pickLang(lang, section.label, "النشر", "Deploy"),
          hint: facts.deploy.phase === "idle" ? localizedDeployLabel(project, lang) : deployText.label,
        };
    }
  });
}

function localizeNextAction(
  base: NextAction,
  project: ProjectView,
  facts: WorkspaceFacts,
  githubConnected: boolean,
  lang: AppLanguage,
): NextAction {
  if (lang === "fa") return base;
  const productAr = facts.isWebsite ? "الموقع" : "التطبيق";
  const productEn = facts.isWebsite ? "website" : "app";
  const deployText = localizedDeployPhaseText(project, facts, lang);

  if (!project.spec) {
    return {
      ...base,
      title: pickLang(lang, base.title, "تحليل الفكرة", "Analyze your idea"),
      description: pickLang(
        lang,
        base.description,
        "يُحوّل الذكاء الاصطناعي فكرتك إلى صفحات ومزايا ونموذج بيانات.",
        "AI turns your idea into screens, features, and a data model.",
      ),
    };
  }
  if (!facts.specApproved) {
    return {
      ...base,
      title: pickLang(lang, base.title, "مراجعة وتأكيد المتطلبات", "Review & approve blueprint"),
      description: pickLang(
        lang,
        base.description,
        "قبل توليد الكود، راجع الخطة وعدّل ما تشاء ثم اضغط تأكيد.",
        "Review your blueprint before generating code and customize anything you like.",
      ),
    };
  }
  if (!facts.hasCode) {
    return {
      ...base,
      title: pickLang(lang, base.title, `توليد كود ${productAr}`, `Generate ${productEn} code`),
      description: pickLang(
        lang,
        base.description,
        "يُبنى الكود الكامل للمشروع استناداً إلى الخطة المعتمدة.",
        "Complete project code will be built directly from your approved blueprint.",
      ),
    };
  }
  const managedBuild = project.build?.provider === "managed";
  const cloudApkReady = !facts.isWebsite && Boolean(project.cloudApk?.configured);

  if (facts.buildRunning) {
    return {
      ...base,
      title: managedBuild
        ? pickLang(lang, base.title, "البناء السحابي لـ APK قيد التنفيذ", "Cloud APK build in progress")
        : pickLang(lang, base.title, "عملية البناء قيد التنفيذ", "Build in progress"),
      description: pickLang(lang, base.description, "تتحدّث الحالة تلقائياً كل بضع ثوانٍ.", "Status updates automatically every few seconds."),
    };
  }
  if (facts.buildFailed) {
    return {
      ...base,
      title: pickLang(lang, base.title, "إصلاح خطأ البناء", "Fix build error"),
      description: pickLang(
        lang,
        base.description,
        "أرسل سجل الخطأ للذكاء الاصطناعي ليُصلح الكود ويعيد البناء تلقائياً.",
        "Send the error log to AI so it fixes the code and triggers a fresh build.",
      ),
    };
  }
  if (!githubConnected) {
    if (managedBuild && facts.buildSucceeded && project.build?.isOutdated) {
      return {
        ...base,
        title: pickLang(lang, base.title, "بناء APK من النسخة الجديدة", "Build APK from latest code"),
        description: pickLang(
          lang,
          base.description,
          "تغيّر كود المشروع؛ أنشئ النسخة الأحدث من ملف APK بنقرة واحدة.",
          "Your code changed — build an updated Android APK with 1 click.",
        ),
      };
    }
    if (managedBuild && facts.buildSucceeded && project.hosting === "none") {
      return {
        ...base,
        title: pickLang(lang, base.title, "تثبيت APK على الهاتف", "Install APK on your phone"),
        description: pickLang(lang, base.description, "ملف APK جاهز للتنزيل المباشر.", "Your APK file is ready for direct download."),
      };
    }
    if (!managedBuild || !facts.buildSucceeded) {
      if (cloudApkReady) {
        return {
          ...base,
          title: pickLang(lang, base.title, "بناء APK سحابي (بدون GitHub)", "Cloud APK Build (no GitHub needed)"),
          description: pickLang(
            lang,
            base.description,
            "أنشئ ملف تثبيت أندرويد (.apk) ونزّله بنقرة واحدة عبر سحابة المنصة.",
            "Compile and download your Android (.apk) installer in 1 click on our cloud builder.",
          ),
        };
      }
      return {
        ...base,
        title: pickLang(lang, base.title, "ربط حساب GitHub", "Connect GitHub"),
        description: pickLang(
          lang,
          base.description,
          "يُحفظ الكود في مستودع خاص بحسابك ويُبنى هناك تلقائياً.",
          "Your code is stored in a private repo in your account and built automatically.",
        ),
      };
    }
  }
  if (project.status !== "pushed" && !(managedBuild && facts.buildSucceeded && !project.build?.isOutdated)) {
    if (managedBuild && project.build?.isOutdated) {
      return {
        ...base,
        title: pickLang(lang, base.title, "بناء APK من النسخة الجديدة", "Build APK from latest version"),
        description: pickLang(
          lang,
          base.description,
          "تغيّر كود المشروع؛ أنشئ نسخة APK جديدة أو ارفع الكود إلى GitHub.",
          "Your code changed — compile a fresh APK or push to GitHub.",
        ),
      };
    }
    return {
      ...base,
      title: project.repo
        ? pickLang(lang, base.title, "رفع النسخة الجديدة إلى GitHub", "Push latest version to GitHub")
        : pickLang(lang, base.title, "إنشاء مستودع وبدء البناء", "Create repo & start build"),
      description: pickLang(lang, base.description, "لم تُرفع أحدث نسخة من الكود إلى GitHub بعد.", "The latest code version hasn't been pushed to GitHub yet."),
    };
  }
  if (!facts.buildSucceeded) {
    return {
      ...base,
      title: pickLang(lang, base.title, "البناء قيد الانتظار", "Build pending"),
      description: pickLang(lang, base.description, "لم يُسجَّل بناء لآخر Commit بعد.", "No build has been reported for the latest commit yet."),
    };
  }
  if (project.hosting === "none") {
    return {
      ...base,
      title: pickLang(lang, base.title, "تثبيت APK على الهاتف", "Install APK on your phone"),
      description: pickLang(lang, base.description, "ملف APK جاهز للتنزيل.", "Your APK file is ready to download."),
    };
  }
  switch (facts.deploy.phase) {
    case "failed":
      return {
        ...base,
        title: pickLang(lang, base.title, "مراجعة خطأ النشر", "Review deploy error"),
        description:
          facts.deploy.target === "vps"
            ? pickLang(lang, base.description, "راجع سجل النشر أو شغّل الإصلاح التلقائي بالذكاء الاصطناعي.", "Check the deploy log or run AI auto-fix.")
            : pickLang(
                lang,
                base.description,
                "اقرأ رسالة الخطأ في قسم النشر وراجع إعدادات Vercel وNeon ثم أعد المحاولة.",
                "Check the error in Deploy, verify your Vercel/Neon credentials, and retry.",
              ),
      };
    case "provisioning":
      return {
        ...base,
        title: pickLang(lang, base.title, "جارٍ تجهيز البنية التحتية", "Provisioning infrastructure"),
        description: deployText.description,
      };
    case "deploying":
      return {
        ...base,
        title: pickLang(lang, base.title, "جارٍ النشر", "Deployment in progress"),
        description: deployText.description,
      };
    case "waiting":
      return {
        ...base,
        title: pickLang(lang, base.title, "تثبيت الوكيل على الخادم", "Install agent on your server"),
        description: deployText.description,
      };
    case "idle":
      return {
        ...base,
        title: pickLang(lang, base.title, `نشر ${productAr}`, `Deploy ${productEn}`),
        description: pickLang(
          lang,
          base.description,
          `قم بإعداد ${localizedDeployLabel(project, lang)}.`,
          `Set up ${localizedDeployLabel(project, lang)}.`,
        ),
      };
    default:
      break;
  }
  if (facts.deploy.attention) {
    return {
      ...base,
      title: pickLang(lang, base.title, "فحص حالة الخادم", "Check server health"),
      description: deployText.description,
    };
  }
  if (facts.isWebsite && facts.deploy.target !== "device" && !facts.previewUrl) {
    return {
      ...base,
      title: pickLang(lang, base.title, "اكتمل النشر", "Deployment finished"),
      description: deployText.description,
    };
  }
  return {
    ...base,
    title: pickLang(lang, base.title, `${productAr} منشور الآن`, `Your ${productEn} is live`),
    description: pickLang(
      lang,
      base.description,
      "لإجراء تعديلات لاحقة استخدم «التعديل بالذكاء الاصطناعي».",
      "Use AI Edit anytime to iterate and add new features.",
    ),
  };
}

function localizePrimaryState(
  base: WorkspacePrimaryState,
  project: ProjectView,
  next: NextAction,
  busyMessage: string | null,
  errorState: WorkspaceError,
  lang: AppLanguage,
): WorkspacePrimaryState {
  if (lang === "fa") return base;
  const wf = project.workflow;
  const teamActive = Boolean(wf && (wf.status === "queued" || wf.status === "running"));
  const wfFailed = wf?.status === "failed";
  const failedTask = wf ? wf.tasks.find((task) => task.status === "failed") : undefined;
  const failedStageLabel = failedTask ? agentRoleLabel(failedTask.role, lang) : null;
  const rawError =
    errorState?.message ??
    (wfFailed ? (wf?.error ?? failedTask?.error ?? null) : !teamActive ? (project.lastError ?? null) : null);
  const errorSummary = base.errorSummary && rawError ? localizedErrorText(rawError, lang) : base.errorSummary;
  const errorSolution = base.errorSolution
    ? wfFailed
      ? base.checkpointCount > 0
        ? pickLang(
            lang,
            base.errorSolution,
            `تم حفظ ${formatLocalizedNumber(base.checkpointCount, lang)} مراحل في Checkpoint؛ اضغط «استئناف من نقطة الحفظ» للمتابعة دون تكرار المراحل السابقة.`,
            `${formatLocalizedNumber(base.checkpointCount, lang)} completed stages are saved in a checkpoint — click "Resume from Checkpoint" to continue without repeating prior work.`,
          )
        : pickLang(
            lang,
            base.errorSolution,
            "بعد مراجعة سبب الخطأ، اضغط «استئناف من نقطة الحفظ» لإعادة المحاولة أو راجع إعدادات الاتصالات.",
            "After reviewing the error cause, click \"Resume from Checkpoint\" to retry or check your connection settings.",
          )
      : pickLang(lang, base.errorSolution, "أصلح الخطأ ثم أعد تشغيل هذه المرحلة.", "Resolve the error and re-run this step.")
    : null;

  if (busyMessage) {
    return {
      ...base,
      eyebrow: pickLang(lang, base.eyebrow, "الحالة الحالية", "Current status"),
      title: next.title,
      description: busyMessage,
      actionLabel: pickLang(lang, base.actionLabel, "قيد التنفيذ…", "Working…"),
      statusText: pickLang(lang, base.statusText, "جارٍ المعالجة", "Processing"),
      errorSummary: null,
      errorSolution: null,
      failedStageLabel: null,
    };
  }

  if (teamActive && wf) {
    const runningTask = wf.tasks.find((task) => task.status === "running");
    const runningRoleLabel = runningTask ? agentRoleLabel(runningTask.role, lang) : null;
    return {
      ...base,
      eyebrow: pickLang(lang, base.eyebrow, "حالة فريق الذكاء الاصطناعي", "AI team status"),
      title:
        wf.status === "queued"
          ? pickLang(lang, base.title, "الطلب في طابور التنفيذ", "Request queued")
          : pickLang(lang, base.title, "الفريق الذكي يعمل الآن", "AI team is working"),
      description: runningRoleLabel
        ? pickLang(
            lang,
            base.description,
            `المرحلة النشطة: ${runningRoleLabel} — يُحفظ التقدّم تلقائياً ولا حاجة لإبقاء الصفحة مفتوحة.`,
            `Active stage: ${runningRoleLabel} — progress is checkpointed automatically, so you can safely leave this page.`,
          )
        : pickLang(
            lang,
            base.description,
            "يستمر العمل في الخلفية وتتحدّث الحالة تلقائياً.",
            "Work continues in the background and status updates automatically.",
          ),
      actionLabel: pickLang(lang, base.actionLabel, "عرض المرحلة الحالية", "View current step"),
      statusText:
        wf.status === "queued"
          ? pickLang(lang, base.statusText, "في الطابور", "Queued")
          : pickLang(lang, base.statusText, "قيد العمل", "Working"),
      errorSummary,
      errorSolution,
      failedStageLabel: null,
    };
  }

  if (wfFailed && wf) {
    return {
      ...base,
      eyebrow: pickLang(lang, base.eyebrow, "يتطلّب إجراءً", "Action required"),
      title: failedStageLabel
        ? pickLang(lang, base.title, `توقّف عند مرحلة ${failedStageLabel}`, `Paused at ${failedStageLabel}`)
        : pickLang(lang, base.title, "توقّف عمل الفريق", "AI workflow paused"),
      description:
        errorSolution ??
        pickLang(
          lang,
          base.description,
          "راجع الخطأ المُسجَّل واستأنف عمل الفريق من نفس النقطة.",
          "Review the recorded error and resume the workflow from this checkpoint.",
        ),
      actionLabel: pickLang(lang, base.actionLabel, "استئناف من نقطة الحفظ", "Resume from Checkpoint"),
      statusText: pickLang(lang, base.statusText, "يحتاج مراجعة", "Needs review"),
      errorSummary,
      errorSolution,
      failedStageLabel,
    };
  }

  const allDone = base.completedSteps === base.totalSteps && !next.running;
  const canCelebrate = allDone && !base.settlementPending && !base.verificationPending && !errorSummary;

  return {
    ...base,
    eyebrow: errorSummary
      ? pickLang(lang, base.eyebrow, "يحتاج مراجعة", "Needs attention")
      : pickLang(lang, base.eyebrow, "الخطوة التالية", "Next step"),
    title: next.title,
    description: next.description,
    actionLabel: next.running
      ? pickLang(lang, base.actionLabel, "عرض الحالة الحالية", "View live status")
      : allDone
        ? pickLang(lang, base.actionLabel, "عرض النتيجة", "View output")
        : pickLang(lang, base.actionLabel, "الانتقال لهذه المرحلة", "Go to this step"),
    statusText: errorSummary
      ? pickLang(lang, base.statusText, "خطأ في آخر عملية", "Last action failed")
      : canCelebrate
        ? pickLang(lang, base.statusText, "جاهز ومعتمد", "Ready & verified")
        : base.settlementPending
          ? pickLang(lang, base.statusText, "بانتظار تسوية الاستهلاك", "Settling usage")
          : base.verificationPending
            ? pickLang(lang, base.statusText, "بانتظار تأكيد المراجعة", "Pending verification")
            : next.running
              ? pickLang(lang, base.statusText, "قيد التنفيذ", "In progress")
              : pickLang(
                  lang,
                  base.statusText,
                  `المرحلة ${formatLocalizedNumber(Math.min(base.completedSteps + 1, base.totalSteps), lang)} من ${formatLocalizedNumber(base.totalSteps, lang)}`,
                  `Step ${formatLocalizedNumber(Math.min(base.completedSteps + 1, base.totalSteps), lang)} of ${formatLocalizedNumber(base.totalSteps, lang)}`,
                ),
    errorSummary,
    errorSolution,
    failedStageLabel: null,
  };
}

const SECTION_IDS: SectionId[] = ["overview", "requirements", "code", "preview", "build", "deploy"];

function isAiProviderId(value: string): value is ProviderInfo["id"] {
  return value === "openai" || value === "anthropic" || value === "gemini";
}

export function ProjectWorkspace({
  initialProject,
  githubConnected,
}: {
  initialProject: ProjectView;
  githubConnected: boolean;
}) {
  const { lang } = useLanguage();
  const [project, setProject] = useState(initialProject);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [provider, setProvider] = useState<ProviderInfo["id"]>(
    isAiProviderId(initialProject.aiProvider) ? initialProject.aiProvider : "openai",
  );
  const [busy, setBusy] = useState<Busy>(null);
  const [errorState, setErrorState] = useState<WorkspaceError>(() => initialWorkspaceError(initialProject));
  const [section, setSection] = useState<SectionId>(() => currentSection(initialProject));
  const [estimate, setEstimate] = useState<{ kind: "spec" | "code"; feedback?: string } | null>(null);
  const [showAdvancedEngine, setShowAdvancedEngine] = useState(false);
  const [fastTrackActive, setFastTrackActive] = useState(false);
  const fastTrackLastFiredRef = useRef<string | null>(null);
  const error = errorState?.message ?? null;

  const setRequestError = useCallback((message: string | null) => {
    setErrorState(message ? { message, source: "request" } : null);
  }, []);

  const applySyncedProject = useCallback((nextProject: ProjectView) => {
    setProject(nextProject);
    setErrorState((current) => reconcileSyncedError(current, nextProject));
  }, []);

  useEffect(() => {
    api<ProvidersResponse>("/api/ai/providers")
      .then((data) => setProviders(data.providers))
      .catch(() => undefined);
  }, []);

  // Stops a slow poll response from overwriting the result of an operation started from this page.
  const [gate] = useState(() => new ResponseGate());
  const track = useCallback(
    async <T,>(operation: () => Promise<T>): Promise<T> => {
      gate.beginOperation();
      try {
        return await operation();
      } finally {
        gate.endOperation();
      }
    },
    [gate],
  );

  const run = useCallback(
    async (kind: Exclude<Busy, null>, url: string, method: string, body?: unknown) => {
      gate.beginOperation();
      setBusy(kind);
      setErrorState(null);
      try {
        const data = await api<{ project: ProjectView }>(url, {
          method,
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        setProject(data.project);
        setErrorState(reconcileSyncedError(null, data.project));
        return true;
      } catch (e) {
        setErrorState({ message: (e as Error).message, source: "request" });
        return false;
      } finally {
        gate.endOperation();
        setBusy(null);
      }
    },
    [gate],
  );

  const base = `/api/projects/${project.id}`;
  const teamActive = Boolean(project.workflow && ["queued", "running"].includes(project.workflow.status));
  const disabled = busy !== null || teamActive;

  // ---------------------------------------------------------------- navigation
  const go = useCallback((id: SectionId) => {
    setSection(id);
    try {
      window.history.replaceState(null, "", `#${id}`);
    } catch {
      // ignore: the hash is only a convenience
    }
  }, []);

  // A #section in the address opens that section (read after mount to keep hydration identical).
  useEffect(() => {
    const hash = window.location.hash.slice(1) as SectionId;
    if (SECTION_IDS.includes(hash)) setSection(hash);

    const params = new URLSearchParams(window.location.search);
    const key = fastTrackStorageKey(initialProject.id);
    const storage = safeStorage("session");
    const requestedByQuery = params.get(FAST_TRACK_QUERY_PARAM) === "1";
    const requestedByStorage = storage?.getItem(key) === "1";

    if ((requestedByQuery || requestedByStorage) && !initialProject.generation?.files?.length) {
      setFastTrackActive(true);
      try {
        storage?.setItem(key, "1");
        if (requestedByQuery) {
          params.delete(FAST_TRACK_QUERY_PARAM);
          const cleanQuery = params.toString();
          const nextUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ""}${window.location.hash}`;
          window.history.replaceState(null, "", nextUrl);
        }
      } catch {
        /* ignore storage/history errors */
      }
    }
  }, [initialProject.id, initialProject.generation?.files?.length]);

  const stopFastTrack = useCallback(() => {
    setFastTrackActive(false);
    fastTrackLastFiredRef.current = null;
    try {
      window.sessionStorage.removeItem(fastTrackStorageKey(project.id));
    } catch {
      /* ignore */
    }
  }, [project.id]);

  const startFastTrack = useCallback(() => {
    fastTrackLastFiredRef.current = null;
    setErrorState(null);
    setEstimate(null);
    setFastTrackActive(true);
    try {
      safeStorage("session")?.setItem(fastTrackStorageKey(project.id), "1");
    } catch {
      /* ignore */
    }
  }, [project.id]);

  /** Runs an action and, on success, moves to the section where its result is shown. */
  const runThen = useCallback(
    async (target: SectionId | null, ...args: Parameters<typeof run>) => {
      const ok = await run(...args);
      if (ok && target) go(target);
      return ok;
    },
    [run, go],
  );

  // ---------------------------------------------------------------- Fast-Track Prompt-to-Live orchestrator
  useEffect(() => {
    const action = nextFastTrackAction({
      enabled: fastTrackActive,
      busy: busy !== null,
      teamActive,
      hasError: Boolean(error),
      project,
    });

    if (action === "done") {
      stopFastTrack();
      go("code");
      return;
    }
    if (action === "stop-error") {
      stopFastTrack();
      return;
    }
    if (action === "wait") return;

    const stageSignature = `${action}:${project.spec ? "1" : "0"}:${project.specApprovedAt ?? ""}:${project.generation?.id ?? ""}`;
    if (fastTrackLastFiredRef.current === stageSignature) return;
    fastTrackLastFiredRef.current = stageSignature;

    if (action === "generate-spec") {
      void run("spec", `${base}/spec`, "POST", { provider });
    } else if (action === "approve-spec") {
      void runThen("code", "approve", `${base}/spec`, "PUT", {});
    } else if (action === "generate-code") {
      void runThen("code", "code", `${base}/generate`, "POST", { provider });
    }
  }, [fastTrackActive, busy, teamActive, error, project, base, provider, run, runThen, go, stopFastTrack]);

  // ---------------------------------------------------------------- automatic build repair
  // After a failed build the page repairs it by itself, up to project.autoFix.max rounds in a row.
  // Nothing starts before the saved preference has been read (see useAutoFixPreference).
  const {
    preference: autoFixPreference,
    loaded: autoFixLoaded,
    setPreference: setAutoFixPreference,
  } = useAutoFixPreference();
  const autoFixedBuild = useRef<string | null>(null);

  useEffect(() => {
    const build = project.build;
    const session = safeStorage("session");
    const start = shouldAutoFix({
      preference: autoFixPreference,
      busy: busy !== null,
      projectStatus: project.status,
      build: build
        ? {
            id: build.id,
            conclusion: build.conclusion,
            createdAt: build.createdAt,
          }
        : null,
      used: project.autoFix.used,
      max: project.autoFix.max,
      alreadyTriggeredFor: autoFixedBuild.current ?? readTriggeredBuild(session),
      now: Date.now(),
    });
    if (!start || !build) return;
    // Mark first: a re-render, a second tab or StrictMode must never start a second repair for this build.
    autoFixedBuild.current = build.id;
    writeTriggeredBuild(session, build.id);
    void run("fix", `${base}/fix`, "POST", { provider, auto: true });
  }, [autoFixPreference, busy, project.build, project.status, project.autoFix, base, provider, run]);

  // ---------------------------------------------------------------- following long-running work
  // One interval for builds, Vercel provisioning/deployment and VPS installs; cleared on terminal states.
  useProjectSync(project, base, applySyncedProject, gate);

  // ---------------------------------------------------------------- derived view
  const facts = useMemo(() => workspaceFacts(project), [project]);
  const sections = useMemo(
    () => localizeSections(workspaceSections(project, disabled), project, facts, lang),
    [project, disabled, facts, lang],
  );
  const next = useMemo(
    () => localizeNextAction(nextAction(project, githubConnected), project, facts, githubConnected, lang),
    [project, facts, githubConnected, lang],
  );
  const busyMessage = busy ? busyMessageText(busy, lang) : null;
  const primary = useMemo(
    () =>
      localizePrimaryState(
        workspacePrimaryState(project, githubConnected, busyMessage, errorState),
        project,
        next,
        busyMessage,
        errorState,
        lang,
      ),
    [project, githubConnected, busyMessage, errorState, next, lang],
  );
  // The live preview disappears when the site is no longer deployed.
  const activeSection: SectionId = section === "preview" && !facts.previewUrl ? "overview" : section;
  const activeProvider = providers.find((item) => item.id === provider);
  const providerItems = useMemo(
    () =>
      providers.length === 0
        ? [{ value: provider, label: pickLang(lang, "در حال بارگذاری…", "جارٍ التحميل…", "Loading…") }]
        : providers.map((item) => ({
            value: item.id,
            label: `${item.label} — ${item.model}${
              !item.available ? pickLang(lang, " (غیرفعال)", " (غير متاح)", " (Unavailable)") : ""
            }`,
            disabled: !item.available,
          })),
    [providers, provider, lang],
  );

  const handleResumeWorkflow = useCallback(() => {
    const kind = project.workflow?.kind ?? "spec";
    void run(kind, `${base}/workflow`, "POST", {});
  }, [project.workflow?.kind, run, base]);

  const handlePrimaryAction = useCallback(() => {
    if (primary.actionKind === "resume-workflow") {
      handleResumeWorkflow();
      return;
    }
    go(primary.targetSection);
    document.getElementById("workspace-content")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [primary.actionKind, primary.targetSection, handleResumeWorkflow, go]);

  const journeySteps = useMemo<JourneyStepItem[]>(() => {
    const mapState = (id: SectionId): JourneyStepItem["state"] => {
      const s = sections.find((item) => item.id === id);
      if (!s) return "upcoming";
      if (s.state === "done") return "done";
      if (s.state === "error") return "error";
      if (s.state === "running" || s.state === "current" || s.id === activeSection) return "active";
      return "upcoming";
    };
    return [
      {
        id: "requirements",
        label: pickLang(lang, "۱. نقشهٔ محصول", "١. خريطة المنتج", "1. Blueprint"),
        icon: "file",
        state: mapState("requirements"),
      },
      {
        id: "code",
        label: pickLang(lang, "۲. ساخت هوشمند", "٢. البناء الذكي", "2. AI Build"),
        icon: "sparkles",
        state: mapState("code"),
        disabled: !facts.specApproved,
      },
      {
        id: "build",
        label: pickLang(lang, "۳. خروجی و APK", "٣. البناء وAPK", "3. Build & APK"),
        icon: "hammer",
        state: mapState("build"),
        disabled: !facts.hasCode,
      },
      {
        id: "deploy",
        label: pickLang(lang, "۴. انتشار آنلاین", "٤. النشر المباشر", "4. Go Live"),
        icon: "globe",
        state: mapState("deploy"),
        disabled: !facts.hasCode,
      },
    ];
  }, [sections, activeSection, facts.specApproved, facts.hasCode, lang]);

  return (
    <div className="flex flex-col gap-5" data-glisse-refraction="off">
      {/* Clean Project Header — technical model/provider controls tucked into collapsible Advanced pill */}
      <div className="workspace-project-bar flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <nav
            aria-label={pickLang(lang, "مسیر صفحه", "مسار الصفحة", "Breadcrumb")}
            className="mb-1.5 flex items-center gap-1.5 text-xs text-muted"
          >
            <Link href="/dashboard" className="touch-target inline-flex items-center hover:text-fg">
              {pickLang(lang, "پروژه‌ها", "المشاريع", "Projects")}
            </Link>
            <Icon name={lang === "en" ? "chevron-right" : "chevron-left"} size={13} />
            <span aria-current="page" className="truncate text-fg-2">
              {project.name}
            </span>
          </nav>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="page-title truncate">{project.name}</h1>
            <StatusBadge status={project.status} />
            <span className="badge">
              <Icon name={facts.isWebsite ? "globe" : "smartphone"} size={13} />
              {projectKindLabel(project.kind, lang)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
          {!facts.hasCode && !fastTrackActive && (
            <button
              type="button"
              disabled={disabled}
              onClick={startFastTrack}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-primary-line bg-primary-soft px-3.5 text-xs font-bold text-primary-soft-fg transition hover:bg-primary hover:text-primary-fg disabled:opacity-50"
            >
              <Icon name="rocket" size={14} />
              <span>{pickLang(lang, "ساخت سریع تا پیش‌نمایش زنده", "بناء سريع للمعاينة الحية", "Fast-Track to Live Preview")}</span>
            </button>
          )}
          <button
            type="button"
            aria-expanded={showAdvancedEngine}
            onClick={() => setShowAdvancedEngine((prev) => !prev)}
            className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-3.5 text-xs font-bold transition ${
              showAdvancedEngine
                ? "border-primary bg-primary-soft text-primary-soft-fg"
                : "border-line bg-surface-2 text-fg-2 hover:border-primary-line hover:text-fg"
            }`}
          >
            <span className="ai-pulse-ring size-2 rounded-full bg-success" aria-hidden="true" />
            <span>{pickLang(lang, "موتور هوشمند · خودکار", "المحرّك الذكي · تلقائي", "Smart Engine · Auto")}</span>
            <Icon name="chevron-down" size={14} className={`transition-transform ${showAdvancedEngine ? "rotate-180" : ""}`} />
          </button>
        </div>
      </div>

      {/* Collapsible Advanced Engine & Model Drawer (zero clutter by default) */}
      {showAdvancedEngine && (
        <section
          aria-label={pickLang(lang, "تنظیمات پیشرفته موتور هوش مصنوعی", "الإعدادات المتقدّمة لمحرّك الذكاء الاصطناعي", "Advanced AI engine settings")}
          className="flex flex-col gap-4 rounded-2xl border border-primary-line/70 bg-surface p-4 shadow-xs sm:p-5"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-extrabold text-fg">
                <Icon name="sparkles" size={14} className="text-primary" />
                <span>
                  {pickLang(lang, "تنظیمات پیشرفتهٔ موتور هوش مصنوعی", "الإعدادات المتقدّمة لمحرّك الذكاء الاصطناعي", "Advanced AI engine settings")}
                </span>
              </div>
              <p className="text-xs leading-6 text-muted">
                {pickLang(
                  lang,
                  "در حالت پیش‌فرض، سریع‌ترین و به‌صرفه‌ترین مدل برای هر مرحله به‌صورت خودکار انتخاب می‌شود (اسکلت پایه بدون مصرف توکن ساخته می‌شود).",
                  "في الوضع الافتراضي يُختار أسرع وأكفأ نموذج لكل مرحلة تلقائياً (ويُبنى الهيكل الأساسي دون استهلاك رموز).",
                  "By default, the fastest and most cost-effective model is selected automatically for each stage (base scaffolding uses zero tokens).",
                )}
              </p>
            </div>
            <div className="flex w-full flex-col gap-1 sm:w-72">
              <label htmlFor="workspace-ai-provider" className="text-[11px] font-semibold text-muted">
                {pickLang(lang, "ارائه‌دهندهٔ ترجیحی", "المزوّد المفضّل", "Preferred provider")}
              </label>
              <Select
                id="workspace-ai-provider"
                size="md"
                items={providerItems}
                value={provider}
                onValueChange={(value) => {
                  if (isAiProviderId(value)) setProvider(value);
                }}
                className="w-full"
              />
              {activeProvider && !activeProvider.available && (
                <span className="text-xs text-warning-fg">
                  {pickLang(
                    lang,
                    "این مدل در دسترس نیست؛ در صفحهٔ اتصال‌ها کلید آن را وارد کنید.",
                    "هذا النموذج غير متاح؛ أضف مفتاحه من صفحة الاتصالات.",
                    "This provider is unavailable; add its API key on the Connections page.",
                  )}
                </span>
              )}
            </div>
          </div>
          <AgentModelPreferences needsBackend={project.spec?.needsBackend ?? project.needsCloud ?? false} />
        </section>
      )}

      {/* Fast-Track Live Progress Banner (Google AI Studio Prompt-to-Live Mode) */}
      {fastTrackActive && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-2xl border border-primary bg-primary-soft/50 p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex min-w-0 items-start gap-3">
            <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-primary text-primary-fg">
              <Spinner size="sm" aria-hidden="true" />
            </span>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold text-fg sm:text-sm">
                <span>
                  {pickLang(
                    lang,
                    "حالت ساخت سریع فعال است — در حال تبدیل خودکار ایده به پیش‌نمایش زنده",
                    "وضع البناء السريع نشط — جارٍ التحويل التلقائي إلى المعاينة الحية",
                    "Fast-Track Mode active — building straight to Live Preview",
                  )}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-fg-2">
                <span className={project.spec ? "text-success-fg" : "text-primary"}>
                  {project.spec ? "✓" : "●"} {pickLang(lang, "۱. تحلیل ایده", "١. تحليل الفكرة", "1. Analyze idea")}
                </span>
                <span className="text-muted">←</span>
                <span className={facts.specApproved ? "text-success-fg" : project.spec ? "text-primary" : "text-muted"}>
                  {facts.specApproved ? "✓" : "●"} {pickLang(lang, "۲. تأیید نقشه", "٢. اعتماد الخطة", "2. Approve blueprint")}
                </span>
                <span className="text-muted">←</span>
                <span className={facts.hasCode ? "text-success-fg" : facts.specApproved ? "text-primary" : "text-muted"}>
                  {facts.hasCode ? "✓" : "●"} {pickLang(lang, "۳. ساخت کد و پیش‌نمایش", "٣. توليد الكود والمعاينة", "3. Generate code & preview")}
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={stopFastTrack}
            className="btn-secondary btn-sm shrink-0"
          >
            <Icon name="x" size={14} />
            {pickLang(lang, "توقف حالت سریع", "إيقاف الوضع السريع", "Pause Fast-Track")}
          </button>
        </div>
      )}

      {/* Current state, visual 4-step journey, single primary next action, and compact cost summary */}
      <SpotlightCard
        as="section"
        ariaLabel={pickLang(lang, "وضعیت فعلی و اقدام بعدی", "الحالة الحالية والخطوة التالية", "Current status and next action")}
        beam={primary.running}
        className="overflow-hidden shadow-xs"
      >
        <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="eyebrow">{primary.eyebrow}</span>
              <span className={`${TONE_BADGE[primary.tone]} badge-dot`} role="status">
                {primary.running && <Spinner size="sm" aria-hidden="true" />}
                {primary.statusText}
              </span>
              {primary.settlementPending && (
                <span className="badge badge-warning">
                  {pickLang(
                    lang,
                    `${formatLocalizedNumber(project.cost.heldCalls, lang)} درخواست در حال تسویه`,
                    `${formatLocalizedNumber(project.cost.heldCalls, lang)} طلبات قيد التسوية`,
                    `${formatLocalizedNumber(project.cost.heldCalls, lang)} calls settling`,
                  )}
                </span>
              )}
              {primary.verificationPending && !primary.running && (
                <span className="badge badge-warning">
                  {pickLang(lang, "بازبینی در انتظار تأیید", "المراجعة بانتظار التأكيد", "Verification pending")}
                </span>
              )}
            </div>
            <h2 className="text-base font-extrabold text-fg sm:text-lg">{primary.title}</h2>
            <p className="text-xs leading-6 text-muted sm:text-sm">{primary.description}</p>
            <div className="pt-1">
              <StepJourneyStrip
                steps={journeySteps}
                onSelect={(id) => {
                  if (SECTION_IDS.includes(id as SectionId)) go(id as SectionId);
                }}
              />
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="filled"
              size="lg"
              loading={primary.actionLoading}
              disabled={primary.actionKind === "resume-workflow" && disabled}
              onClick={handlePrimaryAction}
              icon={
                primary.actionKind === "resume-workflow" ? (
                  <Icon name="refresh" size={16} />
                ) : (
                  <Icon name={lang === "en" ? "arrow-right" : "arrow-left"} size={16} />
                )
              }
              className="btn-magic min-h-11 w-full justify-center text-sm font-bold sm:w-auto"
            >
              {primary.actionLabel}
            </Button>
          </div>
        </div>

        {primary.errorSummary && (
          <div role="alert" className="mx-4 mb-4 flex items-start gap-3 rounded-xl border border-danger-line bg-danger-soft px-3.5 py-3 text-danger-fg sm:mx-5">
            <Icon name="alert-circle" className="mt-0.5 shrink-0" size={17} />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-xs font-bold sm:text-sm">
                {primary.failedStageLabel
                  ? pickLang(
                      lang,
                      `علت توقف در مرحلهٔ ${primary.failedStageLabel}`,
                      `سبب التوقّف عند مرحلة ${primary.failedStageLabel}`,
                      `Why it paused at ${primary.failedStageLabel}`,
                    )
                  : pickLang(lang, "علت خطا و راه‌حل پیشنهادی", "سبب الخطأ والحل المقترح", "Error cause & suggested fix")}
              </div>
              <p dir="auto" className="text-xs leading-6 break-words">
                {primary.errorSummary}
              </p>
              {primary.errorSolution && (
                <p className="text-[11px] leading-5 opacity-90">{primary.errorSolution}</p>
              )}
            </div>
            {error && (
              <button
                type="button"
                className="btn-ghost btn-sm !min-h-8 !px-1.5 !text-danger-fg"
                onClick={() => setErrorState(null)}
                aria-label={pickLang(lang, "بستن پیام خطا", "إغلاق رسالة الخطأ", "Dismiss error message")}
              >
                <Icon name="x" size={14} />
              </button>
            )}
          </div>
        )}

        <div className="flex flex-col gap-3 border-t border-line bg-surface-2/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="shrink-0 text-xs font-semibold text-muted">
              {pickLang(
                lang,
                `پیشرفت: ${formatLocalizedNumber(primary.completedSteps, lang)} از ${formatLocalizedNumber(primary.totalSteps, lang)}`,
                `التقدّم: ${formatLocalizedNumber(primary.completedSteps, lang)} من ${formatLocalizedNumber(primary.totalSteps, lang)}`,
                `Progress: ${formatLocalizedNumber(primary.completedSteps, lang)} of ${formatLocalizedNumber(primary.totalSteps, lang)}`,
              )}
            </span>
            <Progress
              value={primary.completedSteps}
              max={Math.max(1, primary.totalSteps)}
              aria-label={pickLang(lang, "پیشرفت مراحل پروژه", "تقدّم مراحل المشروع", "Project stage progress")}
              className="flex-1"
            />
          </div>

          <div
            className="flex flex-wrap items-center gap-2 text-xs text-muted"
            aria-label={pickLang(lang, "خلاصه هزینه مصرف", "ملخص تكلفة الاستخدام", "Usage cost summary")}
          >
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 font-medium text-fg-2">
              <Icon name="credit-card" size={13} className="text-primary" />
              {project.cost.pricedCalls > 0
                ? pickLang(
                    lang,
                    `${formatLocalizedToman(project.cost.estimatedToman, lang)} (تخمینی)`,
                    `${formatLocalizedToman(project.cost.estimatedToman, lang)} (تقديري)`,
                    `${formatLocalizedToman(project.cost.estimatedToman, lang)} (est.)`,
                  )
                : pickLang(lang, "بدون مصرف ثبت‌شده", "لا يوجد استهلاك مسجّل", "No usage recorded yet")}
            </span>
            {project.cost.unpricedCalls > 0 && (
              <span className="text-[11px] text-warning-fg">
                {pickLang(
                  lang,
                  `${formatLocalizedNumber(project.cost.unpricedCalls, lang)} مورد بدون نرخ`,
                  `${formatLocalizedNumber(project.cost.unpricedCalls, lang)} طلبات دون تسعير`,
                  `${formatLocalizedNumber(project.cost.unpricedCalls, lang)} unpriced calls`,
                )}
              </span>
            )}
          </div>
        </div>
      </SpotlightCard>

      <WorkspaceNav variant="tabs" sections={sections} active={activeSection} onSelect={go} />

      <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
        {/* Side rail: section navigation and the assistant (stacks under the content on small screens). */}
        <div className="order-2 flex min-w-0 flex-col gap-5 lg:sticky lg:top-20 lg:order-none lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:pb-2 scroll-thin">
          <div className="hidden lg:block">
            <WorkspaceNav variant="sidebar" sections={sections} active={activeSection} onSelect={go} />
          </div>
          <ActivityPanel
            project={project}
            busyMessage={busyMessage}
            next={next}
            activeSection={activeSection}
            onNavigate={go}
            canEdit={facts.hasCode}
            editDisabled={disabled}
            onEdit={(instruction) =>
              runThen("code", "edit", `${base}/edit`, "POST", {
                instruction,
                provider,
              })
            }
          />
        </div>

        <main id="workspace-content" className="order-1 flex min-w-0 flex-col gap-5 lg:order-none">
          {/* On small screens the assistant rail sits below the content, so the running operation is repeated here. */}
          {busy && busyMessage && (
            <div role="status" className="alert alert-brand lg:hidden">
              <span className="spinner mt-1" aria-hidden="true" />
              <span>{busyMessage}</span>
            </div>
          )}

          {error && !busy && !primary.errorSummary && (
            <div role="alert" className="alert alert-danger">
              <Icon name="alert-circle" className="mt-1" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold">
                  {pickLang(lang, "عملیات انجام نشد", "تعذّر إتمام العملية", "Action failed")}
                </div>
                {/* Provider and API errors are often English JSON: let the text pick its own direction. */}
                <p dir="auto" className="mt-1 max-h-40 overflow-auto text-xs leading-6 break-words whitespace-pre-wrap">
                  {localizedErrorText(error, lang)}
                </p>
              </div>
              <button
                type="button"
                className="btn-ghost btn-sm !min-h-7 !px-1.5 !text-danger-fg"
                onClick={() => setErrorState(null)}
                aria-label={pickLang(lang, "بستن پیام خطا", "إغلاق رسالة الخطأ", "Dismiss error message")}
              >
                <Icon name="x" size={14} />
              </button>
            </div>
          )}

          <AgentTeamPanel
            workflow={project.workflow}
            base={base}
            cost={project.cost}
            needsBackend={project.spec?.needsBackend ?? project.needsCloud ?? false}
            onResume={handleResumeWorkflow}
          />

          {estimate && (
            <CostEstimate
              key={`${estimate.kind}-${provider}`}
              kind={estimate.kind}
              base={base}
              idea={project.idea}
              spec={project.spec}
              textLength={project.idea.length}
              screens={project.spec?.screens.length ?? 1}
              needsBackend={project.spec?.needsBackend ?? project.needsCloud ?? false}
              attachments={project.attachments.length}
              template={project.template}
              provider={activeProvider?.label ?? provider}
              model={activeProvider?.model}
              disabled={disabled}
              onCancel={() => setEstimate(null)}
              onConfirm={(qualityProfile) => {
                const selected = estimate;
                setEstimate(null);
                void run(
                  selected.kind,
                  `${base}/${selected.kind === "spec" ? "spec" : "generate"}`,
                  "POST",
                  selected.kind === "spec"
                    ? { feedback: selected.feedback, provider, qualityProfile }
                    : { provider, qualityProfile },
                );
              }}
            />
          )}

          <div hidden={activeSection !== "overview"}>
            <OverviewSection project={project} sections={sections} next={next} onNavigate={go} />
            <VisualStudio base={base} canCreate={!project.generation} />
          </div>

          {activeSection === "requirements" && (
            <RequirementsSection
              spec={project.spec}
              productKind={project.kind}
              approved={facts.specApproved}
              disabled={disabled}
              onGenerate={(feedback) => setEstimate({ kind: "spec", feedback })}
              onApprove={(spec) => runThen("code", "approve", `${base}/spec`, "PUT", spec ? { spec } : {})}
            />
          )}

          {activeSection === "code" &&
            (facts.specApproved ? (
              <CodeSection
                project={project}
                base={base}
                disabled={disabled}
                providerLabel={activeProvider?.label ?? provider}
                onGenerate={(qualityProfile) =>
                  void run("code", `${base}/generate`, "POST", {
                    provider,
                    ...(qualityProfile ? { qualityProfile } : {}),
                  })
                }
                onEdit={(instruction, target) =>
                  run("edit", `${base}/edit`, "POST", {
                    instruction,
                    provider,
                    ...(target ? { target } : {}),
                  })
                }
                onApplyModules={(modules, applyWithAi) =>
                  run("modules", `${base}/modules`, "POST", {
                    modules,
                    applyWithAi,
                    provider,
                  })
                }
                onPublishManaged={(subdomain) =>
                  run("publish", `${base}/publish`, "POST", subdomain ? { subdomain } : {})
                }
                onUnpublishManaged={() => run("publish", `${base}/publish`, "DELETE")}
                onToggleShowcase={(input) => run("publish", `${base}/publish`, "PATCH", input)}
                onStartCloudApk={() => run("cloudApk", `${base}/cloud-apk`, "POST")}
                onRestoreGeneration={(generationId) =>
                  run("restore", `${base}/generations/${generationId}/restore`, "POST")
                }
                onSaveManualFile={(path, content) =>
                  run("approve", `${base}/files`, "PATCH", { path, content })
                }
                onEditRequirements={() => go("requirements")}
                onContinue={() => go("build")}
              />
            ) : (
              <LockedSection
                message={pickLang(
                  lang,
                  "ابتدا نیازمندی‌ها را تأیید کنید؛ کد بر اساس آن‌ها ساخته می‌شود.",
                  "أكّد المتطلبات أولاً؛ يُبنى الكود انطلاقاً منها.",
                  "Approve the blueprint first — your code is generated directly from it.",
                )}
                onGo={() => go("requirements")}
                action={pickLang(lang, "رفتن به نیازمندی‌ها", "الانتقال للمتطلبات", "Go to Blueprint")}
              />
            ))}

          {activeSection === "preview" && facts.previewUrl && <PreviewSection url={facts.previewUrl} />}

          {activeSection === "build" &&
            (facts.hasCode ? (
              <BuildSection
                project={project}
                githubConnected={githubConnected}
                disabled={disabled}
                onStartCloudApk={() => run("cloudApk", `${base}/cloud-apk`, "POST")}
                onPush={() => run("github", `${base}/github`, "POST")}
                onRebuild={() => run("rebuild", `${base}/build`, "POST")}
                onFix={() => run("fix", `${base}/fix`, "POST", { provider })}
                autoFix={{
                  loaded: autoFixLoaded,
                  enabled: autoFixPreference !== "off",
                  used: project.autoFix.used,
                  max: project.autoFix.max,
                  onChange: (value) => setAutoFixPreference(value ? "on" : "off"),
                }}
              />
            ) : (
              <LockedSection
                message={pickLang(lang, "ابتدا کد پروژه را تولید کنید.", "قم بتوليد كود المشروع أولاً.", "Generate your project code first.")}
                onGo={() => go("code")}
                action={pickLang(lang, "رفتن به کد پروژه", "الانتقال لكود المشروع", "Go to Code Studio")}
              />
            ))}

          {activeSection === "deploy" && (
            <div className="flex flex-col gap-5">
              {facts.hasCode && project.template !== "expo" && (
                <>
                  <InstantPublishCard
                    project={project}
                    disabled={disabled}
                    onPublish={(subdomain) =>
                      run("publish", `${base}/publish`, "POST", subdomain ? { subdomain } : {})
                    }
                    onUnpublish={() => run("publish", `${base}/publish`, "DELETE")}
                    onToggleShowcase={(input) => run("publish", `${base}/publish`, "PATCH", input)}
                  />
                  <CustomDomainCard
                    project={project}
                    disabled={disabled}
                    onProjectUpdate={applySyncedProject}
                  />
                </>
              )}

              {facts.hasCode && <ProjectAnalyticsCard project={project} />}

              {project.hosting === "none" ? (
                facts.hasCode ? (
                  <LocalDeploySection />
                ) : (
                  <LockedSection
                    message={pickLang(lang, "ابتدا کد پروژه را تولید کنید.", "قم بتوليد كود المشروع أولاً.", "Generate your project code first.")}
                    onGo={() => go("code")}
                    action={pickLang(lang, "رفتن به کد پروژه", "الانتقال لكود المشروع", "Go to Code Studio")}
                  />
                )
              ) : !project.repo ? (
                <LockedSection
                  message={pickLang(
                    lang,
                    "برای استقرار اختصاصی روی Vercel یا VPS شخصی، ابتدا کد را به GitHub بفرستید (یا از انتشار فوری ساب‌دامین رایگان بالا استفاده کنید).",
                    "للنشر المخصّص على Vercel أو خادم VPS شخصي، ارفع الكود إلى GitHub أولاً (أو استخدم النشر الفوري على النطاق المجاني أعلاه).",
                    "For custom deployment on Vercel or your own VPS, push your code to GitHub first (or use Instant Subdomain Publish above).",
                  )}
                  onGo={() => go("build")}
                  action={pickLang(lang, "رفتن به GitHub و Build", "الانتقال إلى GitHub والبناء", "Go to GitHub & Build")}
                />
              ) : project.hosting === "vercel" ? (
                <CloudDeploySection
                  project={project}
                  disabled={disabled}
                  onProvision={() => run("cloud", `${base}/cloud`, "POST")}
                />
              ) : (
                <VpsDeploySection
                  project={project}
                  disabled={disabled}
                  onChange={applySyncedProject}
                  onError={setRequestError}
                  onFix={() => run("fix", `${base}/fix`, "POST", { provider })}
                  canFix={project.vps?.status === "error"}
                  track={track}
                />
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function LockedSection({ message, action, onGo }: { message: string; action: string; onGo: () => void }) {
  return (
    <div className="empty-state">
      <span className="empty-state-icon">
        <Icon name="lock" />
      </span>
      <p className="max-w-md text-sm leading-7">{message}</p>
      <button type="button" className="btn-secondary mt-1" onClick={onGo}>
        {action}
      </button>
    </div>
  );
}
