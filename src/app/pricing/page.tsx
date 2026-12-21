import Link from "next/link";
import { CheckoutButtons } from "@/components/CheckoutButtons";
import { ProjectPriceCalculator } from "@/components/billing/ProjectPriceCalculator";
import { isOxaPayConfiguredAsync } from "@/billing/oxapay";
import { isZibalConfiguredAsync } from "@/billing/zibal";
import { TopUpAndCryptoPanel } from "@/components/billing/TopUpAndCryptoPanel";
import { Header } from "@/components/Header";
import { PricingAdvisor } from "@/components/PricingAdvisor";
import { PublicHeader } from "@/components/PublicHeader";
import { Icon } from "@/components/ui/Icon";
import { Guide } from "@/components/guides/Guide";
import { UsageMeter } from "@/components/UsageMeter";
import {
  getAllEffectivePlans,
  resolvePlanTomanPrice,
  type EffectivePlan,
} from "@/lib/billing/effective-plans";
import {
  configuredCryptoNetworks,
  resolvedPaymentGateways,
  resolvedRuntimeCryptoState,
} from "@/lib/billing/crypto-payments";
import {
  BILLING_CURRENCY_COOKIE,
  formatDisplayMoney,
  formatPerMillionRate,
  resolveDisplayCurrency,
} from "@/lib/billing/currency";
import { DEFAULT_FREE_TIER_RPD, DEFAULT_FREE_TIER_RPM } from "@/lib/billing/free-tier";
import { listPublicModelPrices, paygMarginPercent } from "@/lib/billing/model-pricing";
import { availableGateways, availableGatewaysRuntime } from "@/lib/billing/payments";
import { BILLING_REGION_COOKIE, paymentMethodsFor, resolveBillingRegion } from "@/lib/billing/region";
import { isPaidPlan, WINDOW_HOURS } from "@/lib/billing/plans";
import { usageSummary } from "@/lib/billing/subscription";
import type { PlanId } from "@/lib/db/schema";
import { env } from "@/lib/env";
import {
  formatLocalizedNumber,
  formatLocalizedTokens,
  formatLocalizedUsd,
  localizedPlanMeta,
  type AppLanguage,
} from "@/lib/i18n";
import { getServerLanguage } from "@/lib/i18n-server";
import { getPlatformConfig } from "@/lib/platform/config";
import { DEFAULT_HOSTING_PLAN_PRICES, getRuntimeHostingPrices } from "@/lib/platform/settings-store";
import { getCurrentUser } from "@/lib/session";
import { cookies } from "next/headers";

export const dynamic = "force-dynamic";

function getResultMessages(lang: AppLanguage): Record<string, { text: string; className: string }> {
  if (lang === "en") {
    return {
      paid: {
        text: "Payment succeeded! Your new plan is active on your account immediately.",
        className: "border-success-line bg-success-soft text-success-fg",
      },
      pending: {
        text: "Payment is still being confirmed; refresh this page in a few minutes.",
        className: "border-warning-line bg-warning-soft text-warning-fg",
      },
      failed: {
        text: "Payment failed or was declined. Any bank hold is automatically reversed by your bank.",
        className: "border-danger-line bg-danger-soft text-danger-fg",
      },
      cancelled: {
        text: "Checkout was cancelled at your request.",
        className: "border-line bg-surface-2 text-fg-2",
      },
    };
  }
  if (lang === "ar") {
    return {
      paid: {
        text: "تم الدفع بنجاح وتفعيل باقتك الجديدة فوراً على حسابك.",
        className: "border-success-line bg-success-soft text-success-fg",
      },
      pending: {
        text: "لا يزال الدفع قيد التأكيد؛ يُرجى تحديث الصفحة بعد بضع دقائق.",
        className: "border-warning-line bg-warning-soft text-warning-fg",
      },
      failed: {
        text: "تعذّرت عملية الدفع أو تم رفضها. في حال خصم المبلغ، يُعاد تلقائياً من البنك.",
        className: "border-danger-line bg-danger-soft text-danger-fg",
      },
      cancelled: {
        text: "تم إلغاء عملية الدفع بناءً على طلبك.",
        className: "border-line bg-surface-2 text-fg-2",
      },
    };
  }
  return {
    paid: {
      text: "پرداخت موفق بود و طرح جدید بلافاصله روی حساب شما فعال شد.",
      className: "border-success-line bg-success-soft text-success-fg",
    },
    pending: {
      text: "پرداخت هنوز تأیید نهایی نشده است؛ چند دقیقه دیگر صفحه را بررسی کنید.",
      className: "border-warning-line bg-warning-soft text-warning-fg",
    },
    failed: {
      text: "پرداخت انجام نشد یا لغو شد. در صورت کسر وجه، بازگشت مبلغ از سوی بانک به‌صورت خودکار انجام می‌شود.",
      className: "border-danger-line bg-danger-soft text-danger-fg",
    },
    cancelled: {
      text: "فرایند پرداخت به درخواست شما لغو شد.",
      className: "border-line bg-surface-2 text-fg-2",
    },
  };
}

const PLAN_AUDIENCE: Record<AppLanguage, Record<PlanId, string>> = {
  fa: {
    free: "مناسب ارزیابی اولیه و پروژه‌های سبک",
    plus: "بهترین انتخاب فریلنسرها و کسب‌وکارها",
    pro: "مناسب استارتاپ‌ها و تیم‌های پرتولید",
    max: "ویژه آژانس‌های دیجیتال و تولید انبوه",
  },
  ar: {
    free: "مناسب للتجربة والمشاريع الخفيفة",
    plus: "أفضل خيار للمستقلين والأعمال",
    pro: "مناسب للشركات الناشئة والفرق النشطة",
    max: "للوكالات الرقمية والإنتاج المكثّف",
  },
  en: {
    free: "Ideal for trying out & light prototypes",
    plus: "Best choice for freelancers & small businesses",
    pro: "Built for startups & high-output builders",
    max: "Designed for agencies & continuous production",
  },
};

function formatProjectsCount(maxProjects: number | null, lang: AppLanguage): string {
  if (maxProjects === null) {
    return lang === "en" ? "Unlimited" : lang === "ar" ? "غير محدود" : "نامحدود";
  }
  const n = formatLocalizedNumber(maxProjects, lang);
  if (lang === "en") return `${n} projects`;
  if (lang === "ar") return `${n} مشاريع`;
  return `${n} پروژه`;
}

function formatApkBuildsCount(builds: number | null, lang: AppLanguage): string {
  if (builds === null) {
    return lang === "en" ? "Unlimited" : lang === "ar" ? "غير محدود" : "نامحدود";
  }
  const n = formatLocalizedNumber(builds, lang);
  if (lang === "en") return `${n} builds / mo`;
  if (lang === "ar") return `${n} بناء شهرياً`;
  return `${n} بیلد در ماه`;
}

function buildPlanFeatures(plan: EffectivePlan, lang: AppLanguage): string[] {
  const windowStr = formatLocalizedTokens(plan.windowTokens, lang);
  const weekStr = formatLocalizedTokens(plan.weeklyTokens, lang);
  const projStr = formatProjectsCount(plan.maxProjects, lang);
  const apkStr = formatApkBuildsCount(plan.monthlyCloudApkBuilds, lang);
  if (lang === "en") {
    return [
      plan.modelTier === "economy"
        ? "Economy models (GPT-5 mini, Claude Haiku, Gemini Flash)"
        : "Flagship models (GPT-5, Claude Opus/Sonnet, Gemini Pro, Kimi K2.6)",
      `${windowStr} tokens / ${WINDOW_HOURS}h · ${weekStr} tokens / week`,
      `${projStr} active`,
      `${apkStr} managed cloud APK builds (no GitHub required)`,
    ];
  }
  if (lang === "ar") {
    return [
      plan.modelTier === "economy"
        ? "النماذج الاقتصادية (GPT-5 mini، Claude Haiku، Gemini Flash)"
        : "النماذج الرائدة (GPT-5، Claude Opus/Sonnet، Gemini Pro، Kimi K2.6)",
      `${windowStr} رمز كل ${formatLocalizedNumber(WINDOW_HOURS, lang)} ساعات · ${weekStr} أسبوعياً`,
      `${projStr} نشطة`,
      `${apkStr} لبناء APK السحابي (دون الحاجة لحساب GitHub)`,
    ];
  }
  return [
    plan.modelTier === "economy"
      ? "مدل‌های اقتصادی (GPT-5 mini، Claude Haiku، Gemini Flash)"
      : "مدل‌های پرچم‌دار (GPT-5، Claude Opus/Sonnet، Gemini Pro، Kimi K2.6)",
    `${windowStr} توکن در هر ${formatLocalizedNumber(WINDOW_HOURS, lang)} ساعت، ${weekStr} در هفته`,
    `${projStr} فعال`,
    `${apkStr} بیلد ابری APK (بدون نیاز به GitHub شخصی)`,
  ];
}

function buildComparisonRows(plans: Record<PlanId, EffectivePlan>, lang: AppLanguage) {
  const tok = (n: number) =>
    `${formatLocalizedTokens(n, lang)} ${lang === "en" ? "tokens" : lang === "ar" ? "رمز" : "توکن"}`;
  if (lang === "en") {
    return [
      {
        feature: "AI Model Tier",
        free: "Economy (Mini / Haiku / Flash)",
        plus: "Flagship (GPT-5 / Opus / Pro)",
        pro: "Flagship (GPT-5 / Opus / Pro)",
        max: "Flagship (GPT-5 / Opus / Pro)",
      },
      {
        feature: `${WINDOW_HOURS}-Hour Quota`,
        free: tok(plans.free.windowTokens),
        plus: tok(plans.plus.windowTokens),
        pro: tok(plans.pro.windowTokens),
        max: tok(plans.max.windowTokens),
      },
      {
        feature: "Weekly Quota",
        free: tok(plans.free.weeklyTokens),
        plus: tok(plans.plus.weeklyTokens),
        pro: tok(plans.pro.weeklyTokens),
        max: tok(plans.max.weeklyTokens),
      },
      {
        feature: "Active Projects",
        free: formatProjectsCount(plans.free.maxProjects, lang),
        plus: formatProjectsCount(plans.plus.maxProjects, lang),
        pro: formatProjectsCount(plans.pro.maxProjects, lang),
        max: formatProjectsCount(plans.max.maxProjects, lang),
      },
      {
        feature: "Managed Cloud APK Builds (30 days)",
        free: formatApkBuildsCount(plans.free.monthlyCloudApkBuilds, lang),
        plus: formatApkBuildsCount(plans.plus.monthlyCloudApkBuilds, lang),
        pro: formatApkBuildsCount(plans.pro.monthlyCloudApkBuilds, lang),
        max: formatApkBuildsCount(plans.max.monthlyCloudApkBuilds, lang),
      },
      {
        feature: "6-Agent AI Engineering Team + Visual Studio",
        free: "✓",
        plus: "✓",
        pro: "✓",
        max: "✓",
      },
      {
        feature: "Auto-Heal Build & TypeScript Verifier",
        free: "Standard",
        plus: "Full flagship auto-fix",
        pro: "Full + high priority",
        max: "Full + unlimited projects",
      },
      {
        feature: "Personal API Keys (BYOK)",
        free: "✓ No platform token cap",
        plus: "✓ No platform token cap",
        pro: "✓ No platform token cap",
        max: "✓ No platform token cap",
      },
    ];
  }
  if (lang === "ar") {
    return [
      {
        feature: "مستوى نماذج الذكاء الاصطناعي",
        free: "اقتصادية (Mini / Haiku / Flash)",
        plus: "رائدة (GPT-5 / Opus / Pro)",
        pro: "رائدة (GPT-5 / Opus / Pro)",
        max: "رائدة (GPT-5 / Opus / Pro)",
      },
      {
        feature: `حصة كل ${formatLocalizedNumber(WINDOW_HOURS, lang)} ساعات`,
        free: tok(plans.free.windowTokens),
        plus: tok(plans.plus.windowTokens),
        pro: tok(plans.pro.windowTokens),
        max: tok(plans.max.windowTokens),
      },
      {
        feature: "الحصة الأسبوعية",
        free: tok(plans.free.weeklyTokens),
        plus: tok(plans.plus.weeklyTokens),
        pro: tok(plans.pro.weeklyTokens),
        max: tok(plans.max.weeklyTokens),
      },
      {
        feature: "المشاريع النشطة",
        free: formatProjectsCount(plans.free.maxProjects, lang),
        plus: formatProjectsCount(plans.plus.maxProjects, lang),
        pro: formatProjectsCount(plans.pro.maxProjects, lang),
        max: formatProjectsCount(plans.max.maxProjects, lang),
      },
      {
        feature: "بناء APK سحابي شهرياً (بدون GitHub)",
        free: formatApkBuildsCount(plans.free.monthlyCloudApkBuilds, lang),
        plus: formatApkBuildsCount(plans.plus.monthlyCloudApkBuilds, lang),
        pro: formatApkBuildsCount(plans.pro.monthlyCloudApkBuilds, lang),
        max: formatApkBuildsCount(plans.max.monthlyCloudApkBuilds, lang),
      },
      {
        feature: "فريق ٦ وكلاء ذكاء اصطناعي + الاستوديو المرئي",
        free: "✓",
        plus: "✓",
        pro: "✓",
        max: "✓",
      },
      {
        feature: "إصلاح أخطاء البناء تلقائياً (Auto-Fix)",
        free: "محدود",
        plus: "كامل بالنماذج الرائدة",
        pro: "كامل بأولوية عالية",
        max: "كامل وبلا حدود للمشاريع",
      },
      {
        feature: "مفاتيح API الشخصية (BYOK)",
        free: "✓ بلا سقف لرموز المنصة",
        plus: "✓ بلا سقف لرموز المنصة",
        pro: "✓ بلا سقف لرموز المنصة",
        max: "✓ بلا سقف لرموز المنصة",
      },
    ];
  }
  return [
    {
      feature: "سطح مدل‌های هوش مصنوعی",
      free: "اقتصادی (Mini / Haiku / Flash)",
      plus: "پرچم‌دار (GPT-5 / Opus / Pro)",
      pro: "پرچم‌دار (GPT-5 / Opus / Pro)",
      max: "پرچم‌دار (GPT-5 / Opus / Pro)",
    },
    {
      feature: `سهمیه در هر ${formatLocalizedNumber(WINDOW_HOURS, lang)} ساعت`,
      free: tok(plans.free.windowTokens),
      plus: tok(plans.plus.windowTokens),
      pro: tok(plans.pro.windowTokens),
      max: tok(plans.max.windowTokens),
    },
    {
      feature: "سهمیه هفتگی",
      free: tok(plans.free.weeklyTokens),
      plus: tok(plans.plus.weeklyTokens),
      pro: tok(plans.pro.weeklyTokens),
      max: tok(plans.max.weeklyTokens),
    },
    {
      feature: "تعداد پروژه‌های فعال",
      free: formatProjectsCount(plans.free.maxProjects, lang),
      plus: formatProjectsCount(plans.plus.maxProjects, lang),
      pro: formatProjectsCount(plans.pro.maxProjects, lang),
      max: formatProjectsCount(plans.max.maxProjects, lang),
    },
    {
      feature: "بیلد ابری APK (بدون نیاز به GitHub شخصی)",
      free: formatApkBuildsCount(plans.free.monthlyCloudApkBuilds, lang),
      plus: formatApkBuildsCount(plans.plus.monthlyCloudApkBuilds, lang),
      pro: formatApkBuildsCount(plans.pro.monthlyCloudApkBuilds, lang),
      max: formatApkBuildsCount(plans.max.monthlyCloudApkBuilds, lang),
    },
    {
      feature: "تیم ۶ ایجنت تخصصی + استودیوی بصری",
      free: "✓",
      plus: "✓",
      pro: "✓",
      max: "✓",
    },
    {
      feature: "اصلاح خودکار خطای Build (Auto-Fix)",
      free: "محدود",
      plus: "کامل با مدل استاندارد",
      pro: "کامل با اولویت بالا",
      max: "کامل و نامحدود در پروژه",
    },
    {
      feature: "اتصال کلید API شخصی (BYOK)",
      free: "✓ بدون سقف توکن پلتفرم",
      plus: "✓ بدون سقف توکن پلتفرم",
      pro: "✓ بدون سقف توکن پلتفرم",
      max: "✓ بدون سقف توکن پلتفرم",
    },
  ];
}

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ payment?: string }>;
}) {
  const [user, lang] = await Promise.all([
    getCurrentUser().catch(() => null),
    getServerLanguage(),
  ]);

  const platformCfg = getPlatformConfig();
  const [usage, cookieStore, cryptoState, activeGateways, hostingPrices] = await Promise.all([
    user ? usageSummary(user.id) : Promise.resolve(null),
    cookies(),
    resolvedRuntimeCryptoState().catch(() => null),
    availableGatewaysRuntime().catch(() => availableGateways()),
    getRuntimeHostingPrices().catch(() => DEFAULT_HOSTING_PLAN_PRICES),
  ]);
  const region = resolveBillingRegion(cookieStore.get(BILLING_REGION_COOKIE)?.value, lang);
  const displayCurrency = resolveDisplayCurrency(cookieStore.get(BILLING_CURRENCY_COOKIE)?.value, lang);
  const runtimePayments = cryptoState?.payments ?? resolvedPaymentGateways(platformCfg);
  const cryptoNetworks = cryptoState?.networks ?? configuredCryptoNetworks(platformCfg);
  const methods = paymentMethodsFor(region, {
    zarinpal: activeGateways.includes("zarinpal"),
    crypto: cryptoNetworks.length > 0,
  });
  const gateways: "zarinpal"[] = methods.includes("zarinpal") ? ["zarinpal"] : [];

  const { payment } = await searchParams;
  const rate = cryptoState?.settings.crypto.usdToToman ?? env.usdToToman();
  const modelPrices = listPublicModelPrices(rate);
  const marginPct = paygMarginPercent();
  const effectiveList = getAllEffectivePlans();
  const effectiveById = Object.fromEntries(effectiveList.map((p) => [p.id, p])) as Record<PlanId, EffectivePlan>;
  const resultMessages = getResultMessages(lang);
  const comparisonRows = buildComparisonRows(effectiveById, lang);

  const isEn = lang === "en";
  const isAr = lang === "ar";
  const alignClass = isEn ? "text-left" : "text-right";

  return (
    <div className="min-h-dvh">
      {user ? <Header user={user} /> : <PublicHeader />}

      <main id="main-content" className="page-container flex flex-col gap-10 pb-16 pt-8">
        {/* Hero */}
        <section className="glass-card animate-fade-up relative overflow-hidden px-6 py-12 sm:px-10 lg:px-14">
          <div className="pointer-events-none absolute -left-24 -top-24 size-72 rounded-full bg-primary/10 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-32 right-1/3 size-80 rounded-full bg-primary/10 blur-3xl" />

          <div className="relative mx-auto max-w-3xl text-center">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-primary-line bg-primary-soft px-4 py-2 text-xs font-bold text-primary-soft-fg">
              <Icon name="sparkles" size={15} />
              {isEn
                ? "Transparent investment to ship real products"
                : isAr
                  ? "استثمار شفاف لبناء منتجات حقيقية"
                  : "سرمایه‌گذاری شفاف برای ساخت محصولات واقعی"}
            </div>

            <h1 className="text-3xl font-black leading-tight tracking-tight text-fg sm:text-4xl lg:text-5xl">
              {isEn ? (
                <>
                  For the cost of one consulting hour,
                  <span className="mt-1 block text-primary">get a full AI engineering team on demand</span>
                </>
              ) : isAr ? (
                <>
                  بتكلفة ساعة استشارة واحدة،
                  <span className="mt-1 block text-primary">احصل على فريق هندسة ذكاء اصطناعي متكامل</span>
                </>
              ) : (
                <>
                  با هزینهٔ یک ساعت مشاوره،
                  <span className="mt-1 block text-primary">
                    یک تیم کامل مهندسی هوش مصنوعی در اختیار بگیر
                  </span>
                </>
              )}
            </h1>

            <p className="mx-auto mt-5 max-w-2xl text-sm leading-8 text-fg-2 sm:text-base">
              {isEn
                ? "Start free and scale to client production. One-time 30-day passes with no auto-renewal, secure card/bank or crypto checkout, and 100% code ownership."
                : isAr
                  ? "ابدأ مجاناً وتوسّع نحو الإنتاج الاحترافي؛ دفع لمرة واحدة لمدة ٣٠ يوماً بلا تجديد تلقائي، مع ملكية ١٠٠٪ للشيفرة المصدرية."
                  : "از شروع رایگان تا تولید حرفه‌ای برای مشتریان؛ بدون تمدید خودکار، با پرداخت امن ریالی/رمزارزی و مالکیت ۱۰۰٪ کد خروجی در GitHub شما."}
            </p>

            <div className="mt-8 grid gap-3 sm:grid-cols-3">
              <div className={`rounded-2xl border border-line bg-surface-2/80 px-4 py-3.5 ${alignClass}`}>
                <div className="text-base font-black text-fg">
                  {isEn ? "One-time 30-day pass" : isAr ? "دفع لمرة واحدة لمدة ٣٠ يوماً" : "پرداخت یک‌باره ۳۰ روزه"}
                </div>
                <div className="mt-0.5 text-xs text-muted">
                  {isEn ? "No automatic recurring charges" : isAr ? "بدون خصم شهري تلقائي" : "بدون کسر خودکار ماهانه"}
                </div>
              </div>

              <div className={`rounded-2xl border border-line bg-surface-2/80 px-4 py-3.5 ${alignClass}`}>
                <div className="text-base font-black text-fg">
                  {isEn ? "Personal API Keys (BYOK)" : isAr ? "دعم مفاتيح API الشخصية" : "پشتیبانی کلید شخصی (BYOK)"}
                </div>
                <div className="mt-0.5 text-xs text-muted">
                  {isEn ? "Bypass platform token caps on all tiers" : isAr ? "إلغاء سقف الرموز في جميع الباقات" : "حذف سقف توکن مرکزی در تمام طرح‌ها"}
                </div>
              </div>

              <div className={`rounded-2xl border border-line bg-surface-2/80 px-4 py-3.5 ${alignClass}`}>
                <div className="text-base font-black text-fg">
                  {isEn ? "Full commercial output" : isAr ? "مخرجات تجارية كاملة" : "خروجی تجاری کامل"}
                </div>
                <div className="mt-0.5 text-xs text-muted">
                  {isEn ? "Responsive Web App + Android APK" : isAr ? "موقع متجاوب + ملف تثبيت APK" : "وب‌سایت واکنش‌گرا + فایل نصب APK"}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Payment Result */}
        {payment && resultMessages[payment] && (
          <div
            role="status"
            className={`flex items-start gap-3 rounded-2xl border px-5 py-4 text-sm leading-7 ${resultMessages[payment].className}`}
          >
            <Icon
              name={payment === "paid" ? "check-circle" : payment === "pending" ? "clock" : "alert-circle"}
              size={19}
              className="mt-1 shrink-0"
            />
            <p>{resultMessages[payment].text}</p>
          </div>
        )}

        {/* Interactive Per-Project Cost Calculator */}
        <ProjectPriceCalculator
          currency={displayCurrency}
          usdToTomanRate={rate ?? null}
          hostingPrices={hostingPrices}
          marginPercent={marginPct}
          signedIn={Boolean(user)}
        />

        {/* Current Usage for Logged-in Users */}
        {usage && (
          <section className="space-y-3">
            <div>
              <span className="eyebrow">
                {isEn ? "YOUR ACCOUNT STATUS" : isAr ? "حالة حسابك" : "وضعیت حساب کاربری شما"}
              </span>
              <h2 className="mt-1 text-xl font-extrabold text-fg">
                {isEn ? "Active Subscription & Quota" : isAr ? "الاشتراك والحصة النشطة" : "اشتراک و سهمیهٔ فعال"}
              </h2>
              <p className="mt-1 text-sm text-muted">
                {isEn
                  ? "Live rolling token consumption and window reset schedule"
                  : isAr
                    ? "الاستهلاك الفوري وموعد إعادة تعيين الحصص"
                    : "میزان مصرف لحظه‌ای و زمان آزادسازی پنجره‌های سهمیه"}
              </p>
            </div>
            <UsageMeter usage={usage} />
          </section>
        )}

        {/* Interactive Plan Recommender */}
        <PricingAdvisor />

        {/* Plans Grid */}
        <section aria-labelledby="plans-heading" className="space-y-5">
          <div className="space-y-2 text-center">
            <span className="eyebrow">
              {isEn ? "PLANS & PRICING" : isAr ? "الباقات والأسعار" : "فهرست طرح‌ها و تعرفه‌ها"}
            </span>
            <h2 id="plans-heading" className="text-2xl font-black text-fg sm:text-3xl">
              {isEn
                ? "Choose the plan that fits your build scale"
                : isAr
                  ? "اختر الباقة المناسبة لحجم مشاريعك"
                  : "طرح متناسب با مقیاس کار خود را انتخاب کنید"}
            </h2>
            <p className="mx-auto max-w-2xl text-sm leading-7 text-muted">
              {isEn
                ? "All paid plans immediately unlock flagship AI models, higher cloud APK quotas, and full build auto-fix."
                : isAr
                  ? "جميع الباقات المدفوعة تفعّل فوراً النماذج الرائدة وحصص APK السحابية وإصلاح أخطاء البناء تلقائياً."
                  : "تمامی طرح‌های پولی بلافاصله مدل‌های استاندارد پرچم‌دار و امکان اصلاح خودکار خطای Build را فعال می‌کنند."}
            </p>
          </div>

          <div className="grid items-stretch gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {effectiveList.map((plan) => {
              const current = usage?.plan.id === plan.id;
              const toman = resolvePlanTomanPrice(plan, rate);
              const meta = localizedPlanMeta(plan.id, lang, plan.name);
              const features = buildPlanFeatures(plan, lang);

              return (
                <article
                  id={`plan-${plan.id}`}
                  key={plan.id}
                  className={`relative flex scroll-mt-24 flex-col overflow-hidden rounded-3xl border bg-surface p-6 shadow-xs transition duration-300 hover:-translate-y-1 hover:shadow-card ${
                    plan.highlighted ? "border-primary ring-2 ring-primary/20" : "border-line"
                  }`}
                >
                  {plan.highlighted && (
                    <div
                      className={`absolute top-0 bg-primary px-4 py-1.5 text-[11px] font-bold text-primary-fg ${
                        isEn ? "right-0 rounded-bl-2xl" : "left-0 rounded-br-2xl"
                      }`}
                    >
                      {isEn ? "Recommended" : isAr ? "الأكثر طلباً" : "پرفروش و پیشنهادی"}
                    </div>
                  )}

                  <div className="mb-4">
                    <div className="mb-2 flex items-center gap-2.5">
                      <span
                        className={`grid size-10 place-items-center rounded-xl ${
                          plan.highlighted ? "bg-primary-soft text-primary-soft-fg" : "bg-surface-3 text-fg-2"
                        }`}
                      >
                        <Icon name={plan.id === "free" ? "layers" : "sparkles"} size={19} />
                      </span>
                      <div>
                        <h3 className="text-lg font-black text-fg">{meta.name}</h3>
                        <p className="text-xs text-muted">{meta.tagline}</p>
                      </div>
                    </div>
                    <span className="inline-block rounded-lg bg-surface-2 px-2.5 py-1 text-[11px] font-semibold text-fg-2">
                      {PLAN_AUDIENCE[lang][plan.id]}
                    </span>
                  </div>

                  {/* Price */}
                  <div className="mb-5 min-h-20 border-y border-line py-4">
                    {plan.priceUsd === 0 && (!toman || toman === 0) ? (
                      <>
                        <div className="text-3xl font-black text-fg">
                          {isEn ? "Free" : isAr ? "مجاني" : "رایگان"}
                        </div>
                        <p className="mt-1.5 text-xs text-muted">
                          {isEn ? "No credit card required" : isAr ? "لا حاجة لبطاقة بنكية" : "بدون نیاز به کارت بانکی"}
                        </p>
                      </>
                    ) : displayCurrency === "USDT" ? (
                      <>
                        <div className="flex flex-wrap items-baseline gap-1.5">
                          <span className="text-2xl font-black text-fg">
                            {toman && toman > 0
                              ? formatDisplayMoney(toman, "USDT", rate, lang)
                              : formatLocalizedUsd(plan.priceUsd, lang)}
                          </span>
                          <span className="text-xs font-semibold text-muted">
                            {isEn ? "/ 30 days" : isAr ? "/ ٣٠ يوماً" : "/ ۳۰ روز"}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-muted">
                          {isEn
                            ? "30-day pass · no auto-renewal"
                            : isAr
                              ? "صلاحية ٣٠ يوماً · بدون تجديد تلقائي"
                              : `اعتبار ۳۰ روزه · معادل ${formatLocalizedNumber(toman ?? Math.round(plan.priceUsd * (rate ?? 65000)), lang)} تومان`}
                        </p>
                      </>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-baseline gap-1.5">
                          <span className="text-2xl font-black text-fg">
                            {formatLocalizedNumber(
                              toman && toman > 0 ? toman : Math.round(plan.priceUsd * (rate ?? 65000)),
                              lang,
                            )}
                          </span>
                          <span className="text-xs font-semibold text-muted">
                            {isEn ? "Toman / 30 days" : "تومان"}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-muted">
                          {isEn
                            ? `30-day pass · approx. ${formatLocalizedUsd(plan.priceUsd, lang)}`
                            : isAr
                              ? `صلاحية ٣٠ يوماً · يعادل ${formatLocalizedUsd(plan.priceUsd, lang)}`
                              : `اعتبار ۳۰ روزه · معادل ${formatLocalizedUsd(plan.priceUsd, lang)}`}
                        </p>
                      </>
                    )}
                  </div>

                  {/* Quota Box */}
                  <div className="mb-5 space-y-3 rounded-2xl bg-surface-2 p-4">
                    <div>
                      <div className="mb-0.5 text-xs text-muted">
                        {isEn
                          ? `Every ${WINDOW_HOURS} hours`
                          : isAr
                            ? `حصة كل ${formatLocalizedNumber(WINDOW_HOURS, lang)} ساعات`
                            : `سهمیه هر ${formatLocalizedNumber(WINDOW_HOURS, lang)} ساعت`}
                      </div>
                      <div className="font-extrabold text-fg">
                        {formatLocalizedTokens(plan.windowTokens, lang)}
                        <span className="ms-1 text-xs font-normal text-muted">
                          {isEn ? "tokens" : isAr ? "رمز" : "توکن"}
                        </span>
                      </div>
                    </div>

                    <div className="h-px bg-line" />

                    <div>
                      <div className="mb-0.5 text-xs text-muted">
                        {isEn ? "Weekly quota" : isAr ? "الحصة الأسبوعية" : "سهمیه هفتگی"}
                      </div>
                      <div className="font-extrabold text-fg">
                        {formatLocalizedTokens(plan.weeklyTokens, lang)}
                        <span className="ms-1 text-xs font-normal text-muted">
                          {isEn ? "tokens" : isAr ? "رمز" : "توکن"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Features */}
                  <div className="flex-1">
                    <div className="mb-3 text-xs font-bold text-muted">
                      {isEn ? "Key features" : isAr ? "المزايا الرئيسية" : "امکانات کلیدی"}
                    </div>
                    <ul className="space-y-2.5 text-sm leading-6 text-fg-2">
                      {features.map((feature) => (
                        <li key={feature} className="flex items-start gap-2">
                          <Icon name="check" size={15} className="mt-1 shrink-0 text-success-fg" />
                          <span>{feature}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* CTA */}
                  <div className="mt-6">
                    {current && (
                      <div className="mb-3 flex items-center justify-center gap-2 rounded-xl border border-success-line bg-success-soft px-3 py-2.5 text-xs font-bold text-success-fg">
                        <Icon name="check-circle" size={15} />
                        {isEn ? "Your active plan" : isAr ? "باقتك النشطة حالياً" : "طرح فعال حساب شما"}
                      </div>
                    )}

                    {isPaidPlan(plan.id) && (
                      <CheckoutButtons
                        plan={plan.id}
                        gateways={gateways}
                        cryptoAvailable={methods.includes("crypto")}
                        tomanPrice={toman}
                        usdPrice={plan.priceUsd}
                        loggedIn={Boolean(user)}
                      />
                    )}

                    {!isPaidPlan(plan.id) && !user && (
                      <Link href="/#login" className="btn-secondary block w-full text-center">
                        {isEn ? "Start Free" : isAr ? "ابدأ مجاناً" : "شروع رایگان"}
                      </Link>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Feature Comparison Matrix */}
        <section aria-labelledby="compare-heading" className="rounded-3xl border border-line bg-surface p-6 shadow-xs sm:p-8">
          <div className="mb-6">
            <span className="eyebrow">
              {isEn ? "CAPACITY COMPARISON" : isAr ? "مقارنة السعات بالتفصيل" : "مقایسه دقیق ظرفیت‌ها"}
            </span>
            <h2 id="compare-heading" className="mt-1 text-xl font-black text-fg sm:text-2xl">
              {isEn ? "Full Plan Comparison" : isAr ? "جدول المقارنة الكامل للباقات" : "جدول مقایسهٔ کامل طرح‌ها"}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className={`w-full min-w-[640px] text-xs sm:text-sm ${alignClass}`}>
              <thead>
                <tr className="border-b border-line text-muted">
                  <th className="pb-3 font-bold text-fg">
                    {isEn ? "Feature" : isAr ? "الميزة / السعة" : "ویژگی / قابلیت"}
                  </th>
                  <th className="pb-3 font-bold">{localizedPlanMeta("free", lang, effectiveById.free.name).name}</th>
                  <th className="pb-3 font-bold text-primary">
                    {localizedPlanMeta("plus", lang, effectiveById.plus.name).name}
                  </th>
                  <th className="pb-3 font-bold">{localizedPlanMeta("pro", lang, effectiveById.pro.name).name}</th>
                  <th className="pb-3 font-bold">{localizedPlanMeta("max", lang, effectiveById.max.name).name}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {comparisonRows.map((row) => (
                  <tr key={row.feature} className="hover:bg-surface-2/60">
                    <td className="py-3.5 font-semibold text-fg">{row.feature}</td>
                    <td className="py-3.5 text-muted">{row.free}</td>
                    <td className="py-3.5 font-semibold text-fg">{row.plus}</td>
                    <td className="py-3.5 text-fg-2">{row.pro}</td>
                    <td className="py-3.5 text-fg-2">{row.max}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Done-With-You B2B Pilot Funnel */}
        <section className="rounded-3xl border border-primary-line bg-primary-soft/35 p-6 sm:p-8">
          <div className="grid items-center gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <span className="badge badge-brand">
                {isEn
                  ? "For Businesses & Enterprise Teams"
                  : isAr
                    ? "للشركات والمؤسسات"
                    : "ویژه شرکت‌ها و کسب‌وکارهای صنفی"}
              </span>
              <h2 className="mt-3 text-xl font-black text-fg sm:text-2xl">
                {isEn
                  ? "Need custom delivery and direct engineering onboarding?"
                  : isAr
                    ? "هل تحتاج إلى تسليم مخصّص ومرافقة فنية مباشرة؟"
                    : "نیاز به تحویل سفارشی و همراهی مستقیم تیم فنی دارید؟"}
              </h2>
              <p className="mt-2 text-sm leading-7 text-fg-2">
                {isEn
                  ? "For internal ops dashboards, field-inspection apps, booking portals, or private VPS deployments, draft your requirements in the studio to get a full architecture spec and repository setup."
                  : isAr
                    ? "للمشاريع المؤسسية مثل أنظمة التفتيش الميداني والصيانة والحجز، سجّل متطلباتك أولاً في الاستوديو لإعداد المواصفات والمستودع وخطة النشر."
                    : "برای پروژه‌های سازمانی مانند سامانه‌های گزارش‌دهی بازرسی میدانی، پیگیری تعمیرات و نگهداری (PM) و نوبت‌دهی یا سفارش‌گیری اختصاصی، می‌توانید ابتدا نیازمندی‌های خود را در استودیو ثبت کنید تا دامنهٔ دقیق، مخزن اختصاصی و برنامهٔ استقرار روی سرور شما تدوین شود."}
              </p>
            </div>
            <div className="flex flex-col gap-2.5 rounded-2xl border border-line bg-surface p-5">
              <div className="text-xs font-bold text-muted">
                {isEn ? "Step 1 — Free" : isAr ? "الخطوة الأولى مجاناً" : "گام اول بدون هزینه"}
              </div>
              <div className="text-base font-black text-fg">
                {isEn
                  ? "Generate your product technical spec"
                  : isAr
                    ? "أنشئ وثيقة المواصفات الفنية لمنتجك"
                    : "ساخت سند مشخصات فنی محصول شما"}
              </div>
              <Link href={user ? "/dashboard#new-project" : "/#login"} className="btn-primary mt-2 w-full justify-center">
                {isEn ? "Start Defining Project" : isAr ? "ابدأ بتعريف المشروع" : "شروع تعریف پروژه"}
                <Icon name={isEn ? "arrow-right" : "arrow-left"} size={15} />
              </Link>
            </div>
          </div>
        </section>

        {/* Public Pay-as-You-Go Per-Model Pricing Table (Toman / USDT) */}
        {modelPrices.length > 0 && (
          <section id="model-pricing" className="rounded-3xl border border-line bg-surface p-6 shadow-card">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <span className="eyebrow">
                  {isEn ? "PAY-AS-YOU-GO MODEL RATES" : isAr ? "أسعار النماذج حسب الاستخدام" : "تعرفهٔ شفاف پرداخت بر اساس مصرف"}
                </span>
                <h2 className="mt-1 text-xl font-black text-fg">
                  {isEn
                    ? "Per-Model Token Pricing (per 1M tokens)"
                    : isAr
                      ? "سعر كل نموذج ذكاء اصطناعي (لكل مليون توكن)"
                      : "جدول قیمت عمومی هر مدل هوش مصنوعی (به ازای هر ۱ میلیون توکن)"}
                </h2>
                <p className="mt-1 text-xs leading-6 text-muted">
                  {isEn
                    ? `Charged from your wallet only when you exceed plan quotas — transparent gateway tariff + ${marginPct}% platform margin.`
                    : isAr
                      ? `يُخصم من محفظتك فقط عند تجاوز حصة الباقة — تعرفة البوابة + هامش ${marginPct}٪.`
                      : `پس از پایان سهمیهٔ طرح، هزینهٔ واقعی هر تماس به‌صورت دقیق از کیف پول کسر می‌شود (تعرفهٔ درگاه + ${marginPct}٪ کارمزد زیرساخت).`}
                </p>
              </div>
              <Link
                href={user ? "/settings#preferences" : "/account"}
                className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-xs font-semibold text-fg-2 transition hover:border-primary-line hover:text-primary"
              >
                <Icon name="settings" size={13} />
                {isEn
                  ? `Currency: ${displayCurrency === "USDT" ? "USDT" : "Toman"}`
                  : isAr
                    ? `العملة: ${displayCurrency === "USDT" ? "USDT" : "تومان"}`
                    : `واحد نمایش: ${displayCurrency === "USDT" ? "تتر (USDT)" : "تومان"}`}
              </Link>
            </div>

            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[36rem] border-collapse text-xs">
                <thead>
                  <tr className="border-b border-line text-muted">
                    <th className="py-2.5 text-start font-bold">
                      {isEn ? "Model" : isAr ? "النموذج" : "مدل هوش مصنوعی"}
                    </th>
                    <th className="py-2.5 text-start font-bold">
                      {isEn ? "Tier" : isAr ? "الفئة" : "رده"}
                    </th>
                    <th className="py-2.5 text-start font-bold">
                      {isEn ? "Input / 1M tokens" : isAr ? "الإدخال / ١ مليون" : "ورودی (هر ۱ میلیون توکن)"}
                    </th>
                    <th className="py-2.5 text-start font-bold">
                      {isEn ? "Output / 1M tokens" : isAr ? "الإخراج / ١ مليون" : "خروجی (هر ۱ میلیون توکن)"}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/70">
                  {modelPrices.map((row) => (
                    <tr key={row.model} className="hover:bg-surface-2/60">
                      <td className="py-3 font-bold text-fg">
                        <div>{row.displayName}</div>
                        <div className="font-mono text-[10px] text-muted" dir="ltr">
                          {row.model}
                        </div>
                      </td>
                      <td className="py-3">
                        <span className={`badge text-[10px] ${row.tier === "economy" ? "badge-success" : row.tier === "balanced" ? "badge-brand" : ""}`}>
                          {row.tier === "economy"
                            ? isEn ? "Economy" : isAr ? "اقتصادي" : "اقتصادی"
                            : row.tier === "balanced"
                              ? isEn ? "Balanced" : isAr ? "متوازن" : "متعادل"
                              : isEn ? "Flagship" : isAr ? "متقدّم" : "پیشرفته"}
                        </span>
                      </td>
                      <td className="py-3 font-extrabold text-fg">
                        {formatPerMillionRate(row.inputTomanPerMillion, displayCurrency, rate, lang)}
                      </td>
                      <td className="py-3 font-extrabold text-primary">
                        {formatPerMillionRate(row.outputTomanPerMillion, displayCurrency, rate, lang)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Extra Token Top-Up & Crypto Checkout */}
        <TopUpAndCryptoPanel
          payments={runtimePayments}
          extraTokenPricing={platformCfg.extraTokenPricing}
          plans={platformCfg.plans}
          signedIn={Boolean(user)}
          region={region}
          currency={displayCurrency}
          usdToTomanRate={rate ?? undefined}
          zarinpalAvailable={methods.includes("zarinpal")}
          zibalAvailable={await isZibalConfiguredAsync()}
          oxapayAvailable={await isOxaPayConfiguredAsync()}
          cryptoNetworks={cryptoNetworks}
        />

        {/* Subscription Rules */}
        <section className="rounded-2xl border border-line bg-surface-2 p-6">
          <div className="flex items-start gap-3">
            <Icon name="info" className="mt-0.5 shrink-0 text-info-fg" />
            <div>
              <h3 className="font-bold text-fg">
                {isEn
                  ? "Subscription & Usage Terms"
                  : isAr
                    ? "شروط الاشتراك والاستهلاك"
                    : "ضوابط اشتراک و مصرف"}
              </h3>
              <ul className="mt-3 space-y-2 text-sm leading-7 text-fg-2">
                {isEn ? (
                  <>
                    <li>• Paid plans remain active for 30 calendar days without automatic renewal.</li>
                    <li>• Renewing extends your expiry by 30 days; upgrading takes effect immediately.</li>
                    <li>• Free tier includes {DEFAULT_FREE_TIER_RPM} req/min and {DEFAULT_FREE_TIER_RPD} req/day; wallet top-up lifts rate limits.</li>
                    <li>• Project source ZIP export is available once project billing is settled.</li>
                  </>
                ) : isAr ? (
                  <>
                    <li>• تظل الباقات المدفوعة نشطة ٣٠ يوماً بدون تجديد تلقائي.</li>
                    <li>• الترقية تُفعّل فوراً، ويمكن تصدير كود المشروع بصيغة ZIP بعد التسوية المالية.</li>
                  </>
                ) : (
                  <>
                    <li>• تمام طرح‌ها دارای اعتبار ۳۰ روزه بدون تمدید خودکار هستند و ارتقا از همان لحظه اعمال می‌شود.</li>
                    <li>• طرح رایگان شامل تا {formatLocalizedNumber(DEFAULT_FREE_TIER_RPM, lang)} درخواست در دقیقه و {formatLocalizedNumber(DEFAULT_FREE_TIER_RPD, lang)} درخواست در روز است؛ شارژ کیف پول این محدودیت را برمی‌دارد.</li>
                    <li>• پس از تسویه حساب پروژه، خروجی کامل ZIP کد قابل دریافت است و میزبانی زیردامنه در دوره‌های ۱ تا ۱۲ ماهه فعال می‌شود.</li>
                  </>
                )}
              </ul>
            </div>
          </div>
        </section>

        {/* Payment Guide */}
        <section className="space-y-3">
          <div>
            <span className="eyebrow">
              {isEn ? "STEP-BY-STEP GUIDE" : isAr ? "دليل خطوة بخطوة" : "راهنمای گام‌به‌گام"}
            </span>
            <h2 className="mt-1 text-xl font-extrabold text-fg">
              {isEn
                ? "How Payment & Plan Activation Works"
                : isAr
                  ? "كيفية الدفع وتفعيل الاشتراك"
                  : "نحوهٔ پرداخت و فعال‌سازی اشتراک"}
            </h2>
          </div>
          <Guide id="payment" />
        </section>

        {/* Footer */}
        <footer className="border-t border-line pt-6 text-center">
          <Link href="/" className="text-sm font-bold text-fg-2 transition hover:text-primary">
            {isEn
              ? "Back to Idea2App AI Home"
              : isAr
                ? "العودة إلى الصفحة الرئيسية لـ Idea2App AI"
                : "بازگشت به صفحه اصلی Idea2App AI"}
          </Link>
          <p className="mt-3 text-xs text-faint">
            Idea2App AI · {isEn ? "AI Web & Android App Studio" : isAr ? "استوديو بناء المواقع وتطبيقات أندرويد بالذكاء الاصطناعي" : "استودیوی هوشمند ساخت وب‌سایت و اپلیکیشن"}
          </p>
        </footer>
      </main>
    </div>
  );
}
