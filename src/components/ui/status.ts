// Display labels and tones for the real status values of projects, builds, deployments and VPS
// agents. Pure data (no server imports) so client and server components can share it.

import { pickLang, type AppLanguage } from "@/lib/i18n";

export type Tone = "neutral" | "brand" | "success" | "warning" | "danger" | "info";

export const TONE_BADGE: Record<Tone, string> = {
  neutral: "badge",
  brand: "badge badge-brand",
  success: "badge badge-success",
  warning: "badge badge-warning",
  danger: "badge badge-danger",
  info: "badge badge-info",
};

export const PROJECT_STATUS: Record<string, { label: string; tone: Tone }> = {
  draft: { label: "پیش‌نویس", tone: "neutral" },
  spec_ready: { label: "نیازمندی‌ها آماده", tone: "warning" },
  spec_approved: { label: "نیازمندی‌ها تأیید شد", tone: "info" },
  generating: { label: "در حال تولید", tone: "brand" },
  generated: { label: "کد آماده", tone: "brand" },
  pushed: { label: "در GitHub", tone: "success" },
  failed: { label: "خطا", tone: "danger" },
};

const PROJECT_STATUS_I18N: Record<string, { fa: string; ar: string; en: string; tone: Tone }> = {
  draft: { fa: "پیش‌نویس", ar: "مسوّدة", en: "Draft", tone: "neutral" },
  spec_ready: { fa: "نیازمندی‌ها آماده", ar: "المتطلبات جاهزة", en: "Spec Ready", tone: "warning" },
  spec_approved: { fa: "نیازمندی‌ها تأیید شد", ar: "تم تأكيد المتطلبات", en: "Spec Approved", tone: "info" },
  generating: { fa: "در حال تولید", ar: "جارٍ التوليد", en: "Generating", tone: "brand" },
  generated: { fa: "کد آماده", ar: "الكود جاهز", en: "Code Ready", tone: "brand" },
  pushed: { fa: "در GitHub", ar: "على GitHub", en: "Pushed to GitHub", tone: "success" },
  failed: { fa: "خطا", ar: "خطأ", en: "Failed", tone: "danger" },
};

export function projectStatus(status: string, lang: AppLanguage = "fa") {
  const entry = PROJECT_STATUS_I18N[status];
  if (!entry) return { label: status, tone: "neutral" as Tone };
  return { label: pickLang(lang, entry.fa, entry.ar, entry.en), tone: entry.tone };
}

export interface BuildLike {
  status: string;
  conclusion: string | null;
  provider?: "github" | "managed" | "local";
}

export function buildStatus(build: BuildLike | null, isWebsite: boolean, lang: AppLanguage = "fa"): { label: string; tone: Tone } {
  if (!build) {
    return { label: pickLang(lang, "هنوز Build نشده", "لم يُبنَ بعد", "Not built yet"), tone: "neutral" };
  }
  if (build.status !== "completed") {
    const running: Record<string, string> = {
      waiting: pickLang(lang, "در انتظار شروع", "بانتظار البدء", "Waiting to start"),
      queued:
        build.provider === "local"
          ? pickLang(lang, "در صف ساخت روی سرور", "في طابور البناء على الخادم", "Queued on Server Compiler")
          : build.provider === "managed"
            ? pickLang(lang, "در صف بیلد ابری", "في طابور البناء السحابي", "Queued in Cloud Builder")
            : pickLang(lang, "در صف GitHub Actions", "في طابور GitHub Actions", "Queued in GitHub Actions"),
      in_progress: isWebsite
        ? pickLang(lang, "در حال Build سایت", "جارٍ بناء الموقع", "Building Website")
        : pickLang(lang, "در حال ساخت APK", "جارٍ بناء APK", "Building Android APK"),
    };
    return { label: running[build.status] ?? build.status, tone: "info" };
  }
  if (build.conclusion === "success") {
    return { label: pickLang(lang, "Build موفق", "بناء ناجح", "Build Succeeded"), tone: "success" };
  }
  if (build.conclusion === "cancelled") {
    return { label: pickLang(lang, "Build لغو شد", "تم إلغاء البناء", "Build Cancelled"), tone: "neutral" };
  }
  return { label: pickLang(lang, "Build ناموفق", "فشل البناء", "Build Failed"), tone: "danger" };
}

export const DEPLOYMENT_STATUS: Record<string, { label: string; tone: Tone }> = {
  provisioning: { label: "در حال آماده‌سازی", tone: "info" },
  deploying: { label: "در حال استقرار", tone: "info" },
  ready: { label: "منتشر شده", tone: "success" },
  failed: { label: "استقرار ناموفق", tone: "danger" },
};

export function deploymentStatus(status: string, lang: AppLanguage = "fa"): { label: string; tone: Tone } {
  switch (status) {
    case "provisioning":
      return { label: pickLang(lang, "در حال آماده‌سازی", "جارٍ التجهيز", "Provisioning"), tone: "info" };
    case "deploying":
      return { label: pickLang(lang, "در حال استقرار", "جارٍ النشر", "Deploying"), tone: "info" };
    case "ready":
      return { label: pickLang(lang, "منتشر شده", "منشور وجاهز", "Live"), tone: "success" };
    case "failed":
      return { label: pickLang(lang, "استقرار ناموفق", "فشل النشر", "Deploy Failed"), tone: "danger" };
    default:
      return { label: status, tone: "neutral" };
  }
}

export const VPS_STATUS: Record<string, { label: string; tone: Tone }> = {
  pending: { label: "منتظر نصب روی سرور", tone: "warning" },
  deploying: { label: "در حال استقرار", tone: "info" },
  online: { label: "فعال", tone: "success" },
  error: { label: "استقرار ناموفق", tone: "danger" },
};

export function vpsStatus(status: string, lang: AppLanguage = "fa"): { label: string; tone: Tone } {
  switch (status) {
    case "pending":
      return { label: pickLang(lang, "منتظر نصب روی سرور", "بانتظار التثبيت على الخادم", "Waiting for server install"), tone: "warning" };
    case "deploying":
      return { label: pickLang(lang, "در حال استقرار", "جارٍ النشر", "Deploying"), tone: "info" };
    case "online":
      return { label: pickLang(lang, "فعال", "متصل ونشط", "Online"), tone: "success" };
    case "error":
      return { label: pickLang(lang, "استقرار ناموفق", "فشل النشر", "Deploy Error"), tone: "danger" };
    default:
      return { label: status, tone: "neutral" };
  }
}
