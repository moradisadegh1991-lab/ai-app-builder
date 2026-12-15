import type { PlanId } from "@/lib/db/schema";

export type AppLanguage = "fa" | "ar" | "en";

export const LANG_COOKIE_NAME = "i2a_lang";

export const SUPPORTED_LANGUAGES: readonly AppLanguage[] = ["fa", "ar", "en"] as const;

export function normalizeLang(value: string | null | undefined): AppLanguage {
  if (value === "ar" || value === "en" || value === "fa") return value;
  return "fa";
}

export function langDir(lang: AppLanguage): "rtl" | "ltr" {
  return lang === "en" ? "ltr" : "rtl";
}

/** Concise trilingual text selector for clean inline & dictionary localization. */
export function pickLang<T>(lang: AppLanguage, fa: T, ar: T, en: T): T {
  if (lang === "en") return en;
  if (lang === "ar") return ar;
  return fa;
}

export function projectKindLabel(kind: string, lang: AppLanguage): string {
  if (kind === "website") return pickLang(lang, "وب‌سایت", "موقع ويب", "Website");
  return pickLang(lang, "اپ اندروید", "تطبيق أندرويد", "Android App");
}

export function templateLabel(template: string, lang: AppLanguage): string {
  if (template === "web") return pickLang(lang, "وب‌سایت (Vite / React)", "موقع ويب (Vite / React)", "Web (Vite / React)");
  if (template === "expo") return pickLang(lang, "اپ اندروید (Expo)", "تطبيق أندرويد (Expo)", "Android App (Expo)");
  return pickLang(lang, "اپ اندروید (Capacitor)", "تطبيق أندرويد (Capacitor)", "Android App (Capacitor)");
}

export function roleLabel(role: "customer" | "admin" | "developer", lang: AppLanguage): string {
  if (role === "developer") {
    return pickLang(
      lang,
      "توسعه‌دهنده اصلی (بدون محدودیت توکن)",
      "المطوّر الرئيسي (رموز غير محدودة)",
      "Primary Developer (Unlimited Tokens)",
    );
  }
  if (role === "admin") {
    return pickLang(lang, "مدیر سیستم (دسترسی حرفه‌ای)", "مدير النظام (صلاحية احترافية)", "Platform Admin (Pro Access)");
  }
  return pickLang(lang, "کاربر پلتفرم", "مستخدم المنصة", "Platform Member");
}

export function agentRoleLabel(role: string, lang: AppLanguage): string {
  switch (role) {
    case "architect":
      return pickLang(lang, "معمار سیستم", "مهندس المعمارية", "System Architect");
    case "designer":
      return pickLang(lang, "طراح رابط کاربری", "مصمّم الواجهات", "UI/UX Designer");
    case "frontend":
      return pickLang(lang, "مهندس فرانت‌اند", "مهندس الواجهة الأمامية", "Frontend Engineer");
    case "backend":
      return pickLang(lang, "مهندس بک‌اند", "مهندس الخلفية", "Backend Engineer");
    case "reviewer":
      return pickLang(lang, "بازبین کد و امنیت", "مراجع الكود والأمان", "Code & Security Reviewer");
    case "debugger":
      return pickLang(lang, "عیب‌یاب و اصلاح خودکار", "مصحّح الأخطاء التلقائي", "Auto-Heal Debugger");
    default:
      return role;
  }
}

export function paymentProviderLabel(provider: string, lang: AppLanguage): string {
  if (provider === "zarinpal") return pickLang(lang, "زرین‌پال", "زرين‌بال", "Zarinpal");
  if (provider === "stripe") return "Stripe";
  if (provider === "crypto") return pickLang(lang, "رمزارز", "عملات رقمية", "Crypto");
  return provider;
}

export function paymentStatusLabel(status: string, lang: AppLanguage): string {
  if (status === "paid" || status === "approved") return pickLang(lang, "تأییدشده", "مؤكد", "Paid");
  if (status === "rejected" || status === "failed") return pickLang(lang, "ناموفق / ردشده", "فشل / مرفوض", "Failed");
  return pickLang(lang, "در انتظار", "قيد الانتظار", "Pending");
}

export function localeOf(lang: AppLanguage): string {
  if (lang === "ar") return "ar-EG";
  if (lang === "en") return "en-US";
  return "fa-IR";
}

export function formatLocalizedNumber(n: number, lang: AppLanguage): string {
  return n.toLocaleString(localeOf(lang));
}

export function formatLocalizedTokens(n: number, lang: AppLanguage): string {
  if (n >= 1_000_000) {
    const m = n / 1_000_000;
    const text = (Number.isInteger(m) ? m : Number(m.toFixed(1))).toLocaleString(localeOf(lang));
    if (lang === "en") return `${text}M`;
    if (lang === "ar") return `${text} مليون`;
    return `${text} میلیون`;
  }
  if (n >= 1_000) {
    const k = Math.round(n / 1_000);
    const text = k.toLocaleString(localeOf(lang));
    if (lang === "en") return `${text}K`;
    if (lang === "ar") return `${text} ألف`;
    return `${text} هزار`;
  }
  return n.toLocaleString(localeOf(lang));
}

export function formatLocalizedToman(toman: number, lang: AppLanguage): string {
  const num = toman.toLocaleString(localeOf(lang));
  if (lang === "en") return `${num} Toman`;
  if (lang === "ar") return `${num} تومان`;
  return `${num} تومان`;
}

export function formatLocalizedUsd(usd: number, lang: AppLanguage): string {
  const formatted = Number.isInteger(usd)
    ? usd.toLocaleString(localeOf(lang))
    : usd.toLocaleString(localeOf(lang), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `$${formatted}`;
}

export function formatLocalizedDate(date: Date | string, lang: AppLanguage): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleDateString(localeOf(lang), {
    timeZone: lang === "fa" ? "Asia/Tehran" : "UTC",
  });
}

export function formatLocalizedDateTime(date: Date | string, lang: AppLanguage): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleString(localeOf(lang), {
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    timeZone: lang === "fa" ? "Asia/Tehran" : "UTC",
  });
}

export interface PlanLocalizedMeta {
  name: string;
  tagline: string;
  badge?: string;
}

export const PLAN_I18N: Record<PlanId, Record<AppLanguage, PlanLocalizedMeta>> = {
  free: {
    fa: { name: "رایگان", tagline: "شروع سریع و ساخت ۲ پروژه رایگان" },
    ar: { name: "مجاني", tagline: "بداية سريعة وبناء مشروعين مجاناً" },
    en: { name: "Free", tagline: "Quick start with up to 2 free projects" },
  },
  plus: {
    fa: { name: "پلاس", tagline: "برای سازندگان فعال و پروژه‌های بیشتر" },
    ar: { name: "بلس", tagline: "للمطوّرين النشطين ومشاريع أكثر" },
    en: { name: "Plus", tagline: "For active builders shipping more apps" },
  },
  pro: {
    fa: { name: "حرفه‌ای", tagline: "سهمیه بالا، مدل‌های پرچم‌دار و ساخت سریع‌تر", badge: "محبوب‌ترین" },
    ar: { name: "احترافي", tagline: "حصص عالية ونماذج رائدة وبناء أسرع", badge: "الأكثر شعبية" },
    en: { name: "Pro", tagline: "High quotas, flagship models & faster builds", badge: "Most Popular" },
  },
  max: {
    fa: { name: "مکس", tagline: "برای تیم‌ها و ساخت بی‌وقفه پروژه‌های بزرگ" },
    ar: { name: "ماكس", tagline: "للفِرق وبناء المشاريع الكبيرة بلا توقف" },
    en: { name: "Max", tagline: "For teams and non-stop large-scale builds" },
  },
};

export function localizedPlanMeta(planId: PlanId, lang: AppLanguage, customFaName?: string): PlanLocalizedMeta {
  const base = PLAN_I18N[planId][lang];
  if (lang === "fa" && customFaName && customFaName.trim().length > 0) {
    return { ...base, name: customFaName.trim() };
  }
  return base;
}

export const USAGE_COPY: Record<
  AppLanguage,
  {
    activePlan: string;
    activeUntil: (date: string) => string;
    upgradePlan: string;
    upgradeToHigher: string;
    unlimitedBadge: string;
    unlimitedNotice: string;
    bonusTokensBadge: (tokens: string) => string;
    windowLabel: (hours: number) => string;
    weekLabel: string;
    tokensUnit: string;
    remaining: (pct: string) => string;
    resetsAt: (time: string) => string;
    quotaReachedNotice: string;
    byokHint: string;
    byokSettings: string;
  }
> = {
  fa: {
    activePlan: "طرح فعال:",
    activeUntil: (date) => `فعال تا ${date}`,
    upgradePlan: "ارتقای طرح",
    upgradeToHigher: "ارتقا به طرح بالاتر",
    unlimitedBadge: "نامحدود",
    unlimitedNotice: "حساب شما دارای دسترسی نامحدود است و محدودیتی در مصرف توکن ندارد.",
    bonusTokensBadge: (tokens) => `موجودی ${tokens} توکن خریداری‌شده`,
    windowLabel: (hours) => `سهمیه ${hours} ساعته`,
    weekLabel: "سهمیه هفتگی",
    tokensUnit: "توکن",
    remaining: (pct) => `${pct}٪ باقی‌مانده`,
    resetsAt: (time) => `تمدید خودکار: ${time}`,
    quotaReachedNotice: "سهمیهٔ فعلی شما تمام شده است. می‌توانید طرح خود را ارتقا دهید یا توکن اضافی بخرید.",
    byokHint: "کلید شخصی خودتان را دارید؟ بدون مصرف سهمیهٔ پلتفرم در",
    byokSettings: "تنظیمات کلیدها",
  },
  ar: {
    activePlan: "الباقة النشطة:",
    activeUntil: (date) => `نشطة حتى ${date}`,
    upgradePlan: "ترقية الباقة",
    upgradeToHigher: "الترقية لباقة أعلى",
    unlimitedBadge: "غير محدود",
    unlimitedNotice: "حسابك يملك صلاحية غير محدودة دون سقف لاستخدام الرموز (Tokens).",
    bonusTokensBadge: (tokens) => `رصيد ${tokens} رمز مشترى`,
    windowLabel: (hours) => `حصة كل ${hours} ساعات`,
    weekLabel: "الحصة الأسبوعية",
    tokensUnit: "رمز",
    remaining: (pct) => `المتبقي ${pct}٪`,
    resetsAt: (time) => `إعادة التعيين: ${time}`,
    quotaReachedNotice: "انتهت حصتك الحالية. يمكنك ترقية الباقة أو شراء رموز إضافية.",
    byokHint: "لديك مفتاح API خاص بك؟ استخدمه بلا استهلاك لحصتك من",
    byokSettings: "إعدادات المفاتيح",
  },
  en: {
    activePlan: "Active plan:",
    activeUntil: (date) => `Active until ${date}`,
    upgradePlan: "Upgrade plan",
    upgradeToHigher: "Upgrade to a higher tier",
    unlimitedBadge: "Unlimited",
    unlimitedNotice: "Your account has unlimited platform token access.",
    bonusTokensBadge: (tokens) => `${tokens} credit tokens left`,
    windowLabel: (hours) => `${hours}-hour quota`,
    weekLabel: "Weekly quota",
    tokensUnit: "tokens",
    remaining: (pct) => `${pct}% remaining`,
    resetsAt: (time) => `Resets: ${time}`,
    quotaReachedNotice: "Your current quota is exhausted. Upgrade your plan or purchase extra tokens to continue.",
    byokHint: "Have your own API key? Use it without platform quota in",
    byokSettings: "API key settings",
  },
};

export const CHECKOUT_COPY: Record<
  AppLanguage,
  {
    currentPlan: string;
    lowerPlan: string;
    freeIncluded: string;
    signInToBuy: string;
    noGatewayNotice: string;
    connectingGateway: string;
    payZarinpal: (amount: string) => string;
    payStripe: (usd: string) => string;
    checkoutFailed: string;
  }
> = {
  fa: {
    currentPlan: "طرح فعلی شما",
    lowerPlan: "شما طرح بالاتری دارید",
    freeIncluded: "در حساب شما فعال است",
    signInToBuy: "ورود و خرید طرح",
    noGatewayNotice: "درگاه پرداخت آنلاین هنوز روی این سرور فعال نشده است؛ می‌توانید از بخش رمزارز یا پشتیبانی اقدام کنید.",
    connectingGateway: "در حال اتصال به درگاه…",
    payZarinpal: (amount) => `پرداخت با زرین‌پال (${amount})`,
    payStripe: (usd) => `پرداخت با کارت بین‌المللی (${usd})`,
    checkoutFailed: "شروع پرداخت ناموفق بود.",
  },
  ar: {
    currentPlan: "باقتك الحالية",
    lowerPlan: "لديك باقة أعلى بالفعل",
    freeIncluded: "مفعّلة في حسابك",
    signInToBuy: "تسجيل الدخول والشراء",
    noGatewayNotice: "لم يتم تفعيل بوابة الدفع البنكي بعد؛ يمكنك الدفع بالعملات الرقمية أدناه.",
    connectingGateway: "جارٍ التحويل لبوابة الدفع…",
    payZarinpal: (amount) => `الدفع عبر زرين‌بال (${amount})`,
    payStripe: (usd) => `الدفع ببطاقة دولية (${usd})`,
    checkoutFailed: "تعذّر بدء عملية الدفع.",
  },
  en: {
    currentPlan: "Your current plan",
    lowerPlan: "You're on a higher plan",
    freeIncluded: "Included in your account",
    signInToBuy: "Sign in to upgrade",
    noGatewayNotice: "Online card gateway isn't configured yet; use Crypto payment below or contact support.",
    connectingGateway: "Redirecting to checkout…",
    payZarinpal: (amount) => `Pay with Zarinpal (${amount})`,
    payStripe: (usd) => `Pay with Card / Stripe (${usd})`,
    checkoutFailed: "Could not start checkout.",
  },
};

export const PUBLIC_HEADER_COPY: Record<
  AppLanguage,
  {
    skipToContent: string;
    homeAria: string;
    navAria: string;
    backToHome: string;
    showcase: string;
    pricing: string;
    dashboard: string;
    login: string;
    startFree: string;
  }
> = {
  fa: {
    skipToContent: "رفتن به محتوای اصلی",
    homeAria: "صفحه اصلی ایده به اپ",
    navAria: "ناوبری اصلی",
    backToHome: "بازگشت به خانه",
    showcase: "ویترین نمونه‌کار",
    pricing: "تعرفه‌ها",
    dashboard: "ورود به پنل",
    login: "ورود",
    startFree: "شروع رایگان",
  },
  ar: {
    skipToContent: "الانتقال إلى المحتوى الرئيسي",
    homeAria: "الصفحة الرئيسية لفكرة إلى تطبيق",
    navAria: "التنقل الرئيسي",
    backToHome: "العودة للرئيسية",
    showcase: "معرض النماذج",
    pricing: "الباقات والأسعار",
    dashboard: "لوحة التحكم",
    login: "تسجيل الدخول",
    startFree: "ابدأ مجاناً",
  },
  en: {
    skipToContent: "Skip to main content",
    homeAria: "Idea to App home",
    navAria: "Main navigation",
    backToHome: "Back to home",
    showcase: "Showcase",
    pricing: "Pricing",
    dashboard: "Open Dashboard",
    login: "Sign in",
    startFree: "Start free",
  },
};
