import type { PlanId } from "../db/schema";

// Plans follow the shape of the ChatGPT / Claude / Gemini consumer plans:
// a free tier on economy models, and paid tiers at the familiar $20 / $100 /
// $200 price points with larger usage windows. Limits are counted in tokens
// (input + output) on the platform's central AI keys, over a rolling 5-hour
// window and a rolling 7-day window — like Claude's session and weekly limits.
// Users who add their own API key are not limited by tokens.
//
// Economics: on standard models a code generation costs roughly 15 USD per
// million tokens, so weekly limits are sized to keep the API cost of a fully
// used plan close to its price. Adjust here if prices or models change.

export interface Plan {
  id: PlanId;
  name: string;
  tagline: string;
  priceUsd: number;
  /** Max tokens in any rolling 5-hour window. */
  windowTokens: number;
  /** Max tokens in any rolling 7-day window. */
  weeklyTokens: number;
  /** economy = small fast models; standard = the providers' flagship models. */
  modelTier: "economy" | "standard";
  maxProjects: number | null;
  /** Managed cloud APK builds (no personal GitHub needed) per rolling 30-day window; null = unlimited. */
  monthlyCloudApkBuilds: number | null;
  features: string[];
  highlighted?: boolean;
}

export const WINDOW_HOURS = 5;
export const DEFAULT_FREE_TIER_RPM = 5;
export const DEFAULT_FREE_TIER_RPD = 25;
export const PERIOD_DAYS = 30;

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: "free",
    name: "رایگان",
    tagline: "برای تست ایده و ساخت اولین نمونه",
    priceUsd: 0,
    windowTokens: 150_000,
    weeklyTokens: 400_000,
    modelTier: "economy",
    maxProjects: 2,
    monthlyCloudApkBuilds: 2,
    features: [
      "مدل‌های اقتصادی سریع برای ساخت نمونه‌اولیه",
      "۱۵۰ هزار توکن در هر ۵ ساعت، ۴۰۰ هزار توکن در هفته",
      "۲ پروژه فعال + پیش‌نمایش زنده",
      "۲ بیلد مستقیم APK روی سرور پلتفرم در ماه (بدون نیاز به GitHub)",
    ],
  },
  plus: {
    id: "plus",
    name: "پلاس",
    tagline: "بهترین انتخاب برای کسب‌وکارها و فریلنسرها",
    priceUsd: 20,
    windowTokens: 300_000,
    weeklyTokens: 1_200_000,
    modelTier: "standard",
    maxProjects: 10,
    monthlyCloudApkBuilds: 15,
    highlighted: true,
    features: [
      "مدل‌های پرچم‌دار و متعادل + اصلاح خودکار خطا",
      "۳۰۰ هزار توکن در هر ۵ ساعت، ۱٫۲ میلیون توکن در هفته (حدود ۳ تا ۵ پروژه)",
      "۱۰ پروژه فعال + دریافت بسته کامل ZIP پس از تسویه",
      "۱۵ بیلد مستقیم APK روی سرور پلتفرم در ماه (بدون نیاز به GitHub)",
    ],
  },
  pro: {
    id: "pro",
    name: "پرو",
    tagline: "مناسب استارتاپ‌ها و تیم‌های محصول",
    priceUsd: 59,
    windowTokens: 900_000,
    weeklyTokens: 3_500_000,
    modelTier: "standard",
    maxProjects: 50,
    monthlyCloudApkBuilds: 60,
    features: [
      "تمام امکانات طرح پلاس با اولویت اجرا",
      "۹۰۰ هزار توکن در هر ۵ ساعت، ۳٫۵ میلیون توکن در هفته",
      "۵۰ پروژه فعال · ۶۰ بیلد مستقیم APK روی سرور در ماه",
      "مناسب انتشار مستمر نسخه‌های جدید و ویرایش‌های پیشرفته",
    ],
  },
  max: {
    id: "max",
    name: "مکس",
    tagline: "مخصوص آژانس‌ها و تولید صنعتی چندپروژه‌ای",
    priceUsd: 149,
    windowTokens: 2_500_000,
    weeklyTokens: 10_000_000,
    modelTier: "standard",
    maxProjects: null,
    monthlyCloudApkBuilds: 200,
    features: [
      "تمام امکانات پرو بدون سقف تعداد پروژه",
      "۲٫۵ میلیون توکن در هر ۵ ساعت، ۱۰ میلیون توکن در هفته",
      "۲۰۰ بیلد مستقیم APK روی سرور در ماه",
      "بالاترین حاشیهٔ سود برای آژانس‌های طراحی سایت و اپلیکیشن",
    ],
  },
};

/** Token limits at or above this are shown as "unlimited". */
export const UNLIMITED_TOKENS = 1_000_000_000_000;

/** For developer accounts listed in UNLIMITED_EMAILS: flagship models, no token or project limits. */
export const DEVELOPER_PLAN: Plan = {
  id: "max",
  name: "توسعه‌دهنده",
  tagline: "حساب توسعه‌دهنده؛ بدون محدودیت",
  priceUsd: 0,
  windowTokens: UNLIMITED_TOKENS,
  weeklyTokens: UNLIMITED_TOKENS,
  modelTier: "standard",
  maxProjects: null,
  monthlyCloudApkBuilds: null,
  features: ["همه امکانات مکس", "بدون سقف توکن، پروژه و بیلد ابری APK"],
};

export const PAID_PLANS = (["plus", "pro", "max"] as const).map((id) => PLANS[id]);

export function isPaidPlan(value: string): value is Exclude<PlanId, "free"> {
  return value === "plus" || value === "pro" || value === "max";
}

/** Toman price, rounded to a thousand; null when the exchange rate is not configured. */
export function priceToman(plan: Plan, usdToToman: number): number | null {
  if (!usdToToman || usdToToman <= 0) return null;
  return Math.round((plan.priceUsd * usdToToman) / 1000) * 1000;
}
