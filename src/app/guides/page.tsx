import Link from "next/link";
import { Header } from "@/components/Header";
import { Guide } from "@/components/guides/Guide";
import { GUIDES, type GuideId } from "@/components/guides/data";
import { pickLang, type AppLanguage } from "@/lib/i18n";
import { getServerLanguage } from "@/lib/i18n-server";
import { requirePageUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const ORDER: GuideId[] = [
  "studio-build",
  "delivery-hosting",
  "android-apk",
  "wallet-billing",
  "smart-support",
  "github",
  "install-apk",
  "own-vps",
  "oracle",
  "gcp",
  "aws",
  "payment",
  "login",
];

const GUIDE_TITLES: Record<GuideId, Record<Exclude<AppLanguage, "fa">, string>> = {
  "studio-build": {
    ar: "بناء المنتج في الاستوديو الذكي",
    en: "Building Products in Smart Studio",
  },
  "delivery-hosting": {
    ar: "تصدير ZIP والاستضافة على نطاق فرعي",
    en: "ZIP Export & Subdomain Hosting",
  },
  "android-apk": {
    ar: "بناء تطبيق أندرويد (APK) والربط بالخادم",
    en: "Android APK Build & Auto API Wiring",
  },
  "wallet-billing": {
    ar: "المحفظة، عملة العرض والدفع",
    en: "Wallet, Display Currency & Billing",
  },
  "smart-support": {
    ar: "الدعم الذكي ومتابعة التذاكر",
    en: "Smart Support & Tickets",
  },
  login: {
    ar: "التسجيل والدخول (Google أو GitHub أو رمز البريد)",
    en: "Sign Up & Sign In (Google, GitHub, or Email Code)",
  },
  github: {
    ar: "ربط حساب GitHub (لتطبيقات أندرويد APK)",
    en: "Connect GitHub (Android APK Only)",
  },
  "install-apk": {
    ar: "تثبيت ملف APK على هاتف أندرويد",
    en: "Install an APK on Android",
  },
  "own-vps": {
    ar: "النشر على خادمك الخاص VPS (عبر الوكيل)",
    en: "Deploy to Your Own VPS (with Agent)",
  },
  oracle: {
    ar: "خادم VPS مجاني دائم على Oracle Cloud",
    en: "Always-Free VPS on Oracle Cloud",
  },
  gcp: {
    ar: "خادم VPS مجاني على Google Cloud (e2-micro)",
    en: "Free VPS on Google Cloud (e2-micro)",
  },
  aws: {
    ar: "خادم VPS على Amazon AWS (الرصيد المجاني)",
    en: "Amazon AWS VPS (Free Tier)",
  },
  payment: {
    ar: "شراء الباقة وشحن المحفظة",
    en: "Purchasing Plans & Wallet Top-Up",
  },
};

export default async function GuidesPage({ searchParams }: { searchParams: Promise<{ g?: string }> }) {
  const [user, lang] = await Promise.all([requirePageUser(), getServerLanguage()]);
  const { g } = await searchParams;
  const selected = (ORDER as string[]).includes(g ?? "") ? (g as GuideId) : "studio-build";

  return (
    <>
      <Header user={user} />
      <main className="page-container flex flex-col gap-6 py-8">
        <section className="glass-card animate-fade-up p-6">
          <h1 className="page-title">
            {pickLang(lang, "آموزش‌های جامع پلتفرم", "الأدلة الإرشادية المصوّرة", "Platform Visual Guides")}
          </h1>
          <p className="page-subtitle mt-1">
            {pickLang(
              lang,
              "راهنمای دقیق ساخت محصول، دریافت بسته کامل ZIP، استقرار روی زیردامنه، ساخت APK اندروید و مدیریت کیف پول.",
              "دليل مصوّر لبناء المنتجات، تصدير ZIP، الاستضافة، بناء أندرويد APK وإدارة المحفظة.",
              "Illustrated step-by-step guides covering product creation, ZIP export, subdomain hosting, Android APKs, and billing.",
            )}
          </p>
        </section>

        <div className="grid items-start gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
          <nav
            aria-label={pickLang(lang, "فهرست آموزش‌ها", "قائمة الأدلة", "Guides navigation")}
            className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4 lg:sticky lg:top-20 lg:mx-0 lg:flex-col lg:px-0"
          >
            {ORDER.map((id) => (
              <Link
                key={id}
                href={`/guides?g=${id}`}
                aria-current={id === selected ? "page" : undefined}
                className="nav-link shrink-0 lg:whitespace-normal"
              >
                {lang === "fa" ? GUIDES[id].title : GUIDE_TITLES[id][lang]}
              </Link>
            ))}
          </nav>
          <Guide key={selected} id={selected} />
        </div>
      </main>
    </>
  );
}
