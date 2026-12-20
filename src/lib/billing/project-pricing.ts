import type { PlanId } from "@/lib/db/schema";
import { tomanToUsdt } from "./currency";
import { listPublicModelPrices, paygMarginPercent, type ModelPricingTier } from "./model-pricing";
import type { HostingCycle } from "@/lib/hosting-plans";

export interface HostingPlanPrices {
  monthlyToman: number;
  quarterlyToman: number;
  semiannualToman: number;
  annualToman: number;
}

export const DEFAULT_HOSTING_PLAN_PRICES: HostingPlanPrices = {
  monthlyToman: 290_000,
  quarterlyToman: 790_000,
  semiannualToman: 1_490_000,
  annualToman: 2_690_000,
};

export type ProjectPricingProfileId =
  | "landing"
  | "business_web"
  | "ecommerce_web"
  | "offline_app"
  | "online_app";

export interface ProjectPricingProfile {
  id: ProjectPricingProfileId;
  kind: "website" | "app";
  needsBackend: boolean;
  labelFa: string;
  labelAr: string;
  labelEn: string;
  summaryFa: string;
  summaryAr: string;
  summaryEn: string;
  /** Baseline total tokens (input + output) for initial build + 1 polish pass, grounded in real telemetry. */
  baseTokens: number;
  /** Additional tokens per extra screen/page requested beyond the baseline. */
  tokensPerExtraScreen: number;
  /** Baseline number of screens included in the profile. */
  baseScreens: number;
  /** Default number of in-server APK builds included for app profiles. */
  defaultApkBuilds: number;
  /** Typical agency/freelancer market cost in Toman for ROI comparison. */
  marketAgencyToman: number;
}

export const IN_SERVER_APK_BUILD_COMPUTE_TOMAN = 35_000;

/**
 * Empirically calibrated project profiles derived from live platform telemetry
 * (avg ~234K tokens for websites, ~220K-450K tokens for full-stack/mobile apps).
 */
export const PROJECT_PRICING_PROFILES: Record<ProjectPricingProfileId, ProjectPricingProfile> = {
  landing: {
    id: "landing",
    kind: "website",
    needsBackend: false,
    labelFa: "وب‌سایت معرفی / لندینگ",
    labelAr: "موقع تعريفي / صفحة هبوط",
    labelEn: "Landing / Showcase Website",
    summaryFa: "صفحه معرفی خدمات، نمونه‌کار، فرم تماس و سئوی استاندارد",
    summaryAr: "صفحة تعريفية احترافية مع معرض أعمال ونموذج تواصل",
    summaryEn: "Brand showcase, portfolio sections, contact form & SEO",
    baseTokens: 160_000,
    tokensPerExtraScreen: 32_000,
    baseScreens: 3,
    defaultApkBuilds: 0,
    marketAgencyToman: 12_000_000,
  },
  business_web: {
    id: "business_web",
    kind: "website",
    needsBackend: true,
    labelFa: "وب‌سایت کسب‌وکار / نوبت‌دهی",
    labelAr: "موقع أعمال / نظام حجوزات",
    labelEn: "Business / Booking Web App",
    summaryFa: "پنل مدیریت، رزرو نوبت، تقویم شمسی، احراز هویت و دیتابیس",
    summaryAr: "لوحة تحكم، نظام حجز، مصادقة وقاعدة بيانات",
    summaryEn: "Admin dashboard, booking workflow, auth & database",
    baseTokens: 280_000,
    tokensPerExtraScreen: 42_000,
    baseScreens: 5,
    defaultApkBuilds: 0,
    marketAgencyToman: 28_000_000,
  },
  ecommerce_web: {
    id: "ecommerce_web",
    kind: "website",
    needsBackend: true,
    labelFa: "فروشگاه آنلاین کامل",
    labelAr: "متجر إلكتروني متكامل",
    labelEn: "Full-Stack Online Store",
    summaryFa: "کاتالوگ محصولات، سبد خرید، تسویه حساب، مدیریت سفارش و موجودی",
    summaryAr: "كتالوج منتجات، سلة تسوق، طلبات ولوحة إدارة المخزون",
    summaryEn: "Product catalog, cart, checkout, order & inventory management",
    baseTokens: 420_000,
    tokensPerExtraScreen: 50_000,
    baseScreens: 7,
    defaultApkBuilds: 0,
    marketAgencyToman: 48_000_000,
  },
  offline_app: {
    id: "offline_app",
    kind: "app",
    needsBackend: false,
    labelFa: "اپلیکیشن اندروید آفلاین (APK)",
    labelAr: "تطبيق أندرويد بدون إنترنت (APK)",
    labelEn: "Offline Android App (APK)",
    summaryFa: "اپلیکیشن کاربردی با ذخیره‌سازی داخلی و بیلد مستقیم APK روی سرور",
    summaryAr: "تطبيق عملي بتخزين محلي وبناء APK مباشر على الخادم",
    summaryEn: "Native Android app with local storage & direct in-server APK build",
    baseTokens: 220_000,
    tokensPerExtraScreen: 38_000,
    baseScreens: 4,
    defaultApkBuilds: 1,
    marketAgencyToman: 25_000_000,
  },
  online_app: {
    id: "online_app",
    kind: "app",
    needsBackend: true,
    labelFa: "اپ اندروید آنلاین + سرور و APK",
    labelAr: "تطبيق أندرويد متصل + خادم وAPK",
    labelEn: "Online Android App + Backend & APK",
    summaryFa: "اپ اندروید متصل به زیردامنه API خودکار، پنل مدیریت و بیلد مستقیم APK",
    summaryAr: "تطبيق أندرويد مرتبط تلقائياً بخادم API مع بناء APK مباشر",
    summaryEn: "Online Android app auto-wired to subdomain API + direct APK build",
    baseTokens: 400_000,
    tokensPerExtraScreen: 52_000,
    baseScreens: 6,
    defaultApkBuilds: 2,
    marketAgencyToman: 55_000_000,
  },
};

export const ORDERED_PROJECT_PROFILES: ProjectPricingProfileId[] = [
  "landing",
  "business_web",
  "ecommerce_web",
  "offline_app",
  "online_app",
];

export interface ProjectPriceEstimateInput {
  profileId: ProjectPricingProfileId;
  extraScreens?: number;
  modelTier?: ModelPricingTier;
  includeApkBuilds?: number;
  hostingCycle?: HostingCycle | "none";
  usdToTomanRate?: number | null;
  hostingPrices?: HostingPlanPrices;
  marginPercent?: number;
}

export interface ProjectPriceEstimate {
  profile: ProjectPricingProfile;
  modelTier: ModelPricingTier;
  totalScreens: number;
  estimatedTokens: number;
  inputTokens: number;
  outputTokens: number;
  /** AI build cost in Toman (including configured platform infrastructure margin). */
  aiBuildToman: number;
  /** In-server APK build compute cost in Toman (covered by plan quota or PAYG). */
  apkBuildToman: number;
  apkBuildsCount: number;
  /** Optional managed subdomain hosting cost in Toman. */
  hostingToman: number;
  hostingCycle: HostingCycle | "none";
  /** Combined estimated Toman cost (AI + APK + optional Hosting). */
  totalToman: number;
  totalUsdt: number;
  /** Recommended subscription tier for this project scale. */
  recommendedPlan: PlanId;
  /** Estimated agency market cost in Toman and % saved. */
  marketAgencyToman: number;
  savingsPercent: number;
}

const FALLBACK_TIER_RATES_TOMAN_PER_M: Record<ModelPricingTier, { input: number; output: number }> = {
  economy: { input: 65_000, output: 260_000 },
  balanced: { input: 165_000, output: 520_000 },
  flagship: { input: 360_000, output: 1_250_000 },
};

function tierRatesPerMillion(
  tier: ModelPricingTier,
  usdToTomanRate: number | null | undefined,
  marginPercentOverride?: number,
): { inputTomanPerM: number; outputTomanPerM: number } {
  const rows = listPublicModelPrices(usdToTomanRate).filter((r) => r.tier === tier);
  if (rows.length > 0) {
    const avgBaseIn = rows.reduce((s, r) => s + r.baseInputTomanPerMillion, 0) / rows.length;
    const avgBaseOut = rows.reduce((s, r) => s + r.baseOutputTomanPerMillion, 0) / rows.length;
    const margin = marginPercentOverride ?? paygMarginPercent();
    const mult = 1 + margin / 100;
    return {
      inputTomanPerM: Math.round(avgBaseIn * mult),
      outputTomanPerM: Math.round(avgBaseOut * mult),
    };
  }
  const fb = FALLBACK_TIER_RATES_TOMAN_PER_M[tier];
  const mult = 1 + (marginPercentOverride ?? paygMarginPercent()) / 100;
  return {
    inputTomanPerM: Math.round(fb.input * mult),
    outputTomanPerM: Math.round(fb.output * mult),
  };
}

function hostingPriceFor(cycle: HostingCycle | "none", prices: HostingPlanPrices): number {
  switch (cycle) {
    case "monthly":
      return prices.monthlyToman;
    case "quarterly":
      return prices.quarterlyToman;
    case "semiannual":
      return prices.semiannualToman;
    case "annual":
      return prices.annualToman;
    default:
      return 0;
  }
}

function roundToThousand(n: number): number {
  return Math.max(0, Math.round(n / 1_000) * 1_000);
}

export function estimateProjectPrice(input: ProjectPriceEstimateInput): ProjectPriceEstimate {
  const profile = PROJECT_PRICING_PROFILES[input.profileId];
  const modelTier: ModelPricingTier = input.modelTier ?? "balanced";
  const extraScreens = Math.min(20, Math.max(0, Math.round(input.extraScreens ?? 0)));
  const totalScreens = profile.baseScreens + extraScreens;
  const estimatedTokens = profile.baseTokens + extraScreens * profile.tokensPerExtraScreen;

  // Empirical split across architect -> frontend -> backend -> evaluator: ~68% input, ~32% output
  const inputTokens = Math.round(estimatedTokens * 0.68);
  const outputTokens = estimatedTokens - inputTokens;

  const { inputTomanPerM, outputTomanPerM } = tierRatesPerMillion(
    modelTier,
    input.usdToTomanRate,
    input.marginPercent,
  );
  const rawAiToman =
    (inputTokens / 1_000_000) * inputTomanPerM + (outputTokens / 1_000_000) * outputTomanPerM;
  const aiBuildToman = roundToThousand(Math.max(15_000, rawAiToman));

  const apkBuildsCount =
    profile.kind === "app"
      ? Math.min(20, Math.max(0, Math.round(input.includeApkBuilds ?? profile.defaultApkBuilds)))
      : 0;
  const apkBuildToman = apkBuildsCount * IN_SERVER_APK_BUILD_COMPUTE_TOMAN;

  const hostingCycle: HostingCycle | "none" = input.hostingCycle ?? "none";
  const hostingToman = hostingPriceFor(hostingCycle, input.hostingPrices ?? DEFAULT_HOSTING_PLAN_PRICES);

  const totalToman = aiBuildToman + apkBuildToman + hostingToman;
  const totalUsdt = Number(tomanToUsdt(totalToman, input.usdToTomanRate).toFixed(2));

  const recommendedPlan: PlanId =
    modelTier === "economy" && estimatedTokens <= 260_000
      ? "free"
      : estimatedTokens <= 550_000
        ? "plus"
        : estimatedTokens <= 1_100_000
          ? "pro"
          : "max";

  const marketAgencyToman = profile.marketAgencyToman + extraScreens * 2_000_000;
  const savingsPercent = Math.max(
    50,
    Math.min(99, Math.round(((marketAgencyToman - totalToman) / marketAgencyToman) * 100)),
  );

  return {
    profile,
    modelTier,
    totalScreens,
    estimatedTokens,
    inputTokens,
    outputTokens,
    aiBuildToman,
    apkBuildToman,
    apkBuildsCount,
    hostingToman,
    hostingCycle,
    totalToman,
    totalUsdt,
    recommendedPlan,
    marketAgencyToman,
    savingsPercent,
  };
}

/** Convenience mapper for NewProjectForm live estimate preview. */
export function inferPricingProfile(kind: "website" | "app", needsCloud: boolean, ideaLength: number): ProjectPricingProfileId {
  if (kind === "app") {
    return needsCloud ? "online_app" : "offline_app";
  }
  if (ideaLength >= 260) return "ecommerce_web";
  if (needsCloud || ideaLength >= 100) return "business_web";
  return "landing";
}
