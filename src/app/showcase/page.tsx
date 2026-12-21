import type { Metadata } from "next";
import Link from "next/link";
import { Header } from "@/components/Header";
import { PublicHeader } from "@/components/PublicHeader";
import { ShowcaseGallery } from "@/components/ShowcaseGallery";
import { Icon } from "@/components/ui/Icon";
import { formatLocalizedNumber, pickLang } from "@/lib/i18n";
import { getServerLanguage } from "@/lib/i18n-server";
import { getCurrentUser } from "@/lib/session";
import { listPublicShowcaseItems } from "@/lib/showcase";
import { listPersianStarterTemplates } from "@/templates";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getServerLanguage();
  return {
    title: pickLang(
      lang,
      "گالری نمونه‌کارها و ریمیکس ۱-کلیکی · Idea2App AI",
      "معرض النماذج والاستنساخ بنقرة واحدة · Idea2App AI",
      "Live Showcase & 1-Click Remix · Idea2App AI",
    ),
    description: pickLang(
      lang,
      "وب‌سایت‌ها و اپلیکیشن‌های واقعی ساخته‌شده با Idea2App AI را زنده امتحان کنید و با ۱ کلیک روی «شبیه این بساز» نسخهٔ اختصاصی خودتان را بسازید.",
      "جرّب المواقع والتطبيقات الحقيقية المبنية بواسطة Idea2App AI مباشرة، وبنقرة واحدة على «ابنِ مثله» أنشئ نسختك الخاصة.",
      "Try real websites and apps built with Idea2App AI live, and click “Remix This” to create your own customizable copy in seconds.",
    ),
  };
}

export default async function ShowcasePage() {
  const [user, lang, { items, stats }] = await Promise.all([
    getCurrentUser().catch(() => null),
    getServerLanguage(),
    listPublicShowcaseItems({ limit: 48 }),
  ]);

  return (
    <div className="min-h-dvh">
      {user ? <Header user={user} /> : <PublicHeader />}

      <main id="main-content" className="page-container flex flex-col gap-8 pb-16 pt-8">
        {/* Hero */}
        <section className="relative overflow-hidden rounded-3xl border border-primary-line bg-surface px-6 py-10 shadow-card sm:px-10 lg:px-12">
          <div className="pointer-events-none absolute -left-24 -top-24 size-72 rounded-full bg-primary/10 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-28 right-1/4 size-72 rounded-full bg-primary/10 blur-3xl" />

          <div className="relative mx-auto max-w-3xl text-center">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-primary-line bg-primary-soft px-4 py-1.5 text-xs font-bold text-primary-soft-fg">
              <Icon name="sparkles" size={14} />
              {pickLang(
                lang,
                "گالری عمومی نمونه‌کارها و ریمیکس اجتماعی",
                "معرض النماذج العام والاستنساخ المجتمعي",
                "Public Showcase Gallery & 1-Click Social Remix",
              )}
            </div>

            <h1 className="text-2xl font-black leading-tight tracking-tight text-fg sm:text-4xl">
              {pickLang(
                lang,
                <>
                  محصولات واقعی ساخته‌شده با{" "}
                  <span className="text-primary">Idea2App AI</span>
                </>,
                <>
                  منتجات حقيقية مبنية بواسطة{" "}
                  <span className="text-primary">Idea2App AI</span>
                </>,
                <>
                  Real products built with{" "}
                  <span className="text-primary">Idea2App AI</span>
                </>,
              )}
            </h1>

            <p className="mx-auto mt-3.5 max-w-2xl text-sm leading-8 text-fg-2 sm:text-base">
              {pickLang(
                lang,
                <>
                  هر نمونه‌کار را همین‌جا زنده امتحان کنید و با ۱ کلیک روی{" "}
                  <strong className="text-fg">«شبیه این بساز»</strong>، نسخهٔ اختصاصی خودتان را در کمتر از چند ثانیه بسازید و با هوش مصنوعی شخصی‌سازی کنید.
                </>,
                <>
                  جرّب كل نموذج مباشرة هنا وبنقرة واحدة على{" "}
                  <strong className="text-fg">«ابنِ مثله»</strong>، أنشئ نسختك الخاصة خلال ثوانٍ وخصّصها بالذكاء الاصطناعي.
                </>,
                <>
                  Try any showcase live right here, then click{" "}
                  <strong className="text-fg">“Remix This”</strong> to clone your own copy in seconds and customize it with AI.
                </>,
              )}
            </p>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3 text-xs font-semibold">
              <span className="rounded-full border border-line bg-surface-2 px-3.5 py-1.5 text-fg-2">
                {formatLocalizedNumber(stats.totalShowcases, lang)}{" "}
                {pickLang(lang, "نمونه‌کار آمادهٔ ریمیکس", "نموذجاً جاهزاً للاستنساخ", "remixable showcases")}
              </span>
              {stats.communityCount > 0 && (
                <span className="rounded-full border border-success-line bg-success-soft px-3.5 py-1.5 text-success-fg">
                  {formatLocalizedNumber(stats.communityCount, lang)}{" "}
                  {pickLang(lang, "پروژهٔ منتشرشدهٔ کاربران", "مشروعاً منشوراً من المجتمع", "community published apps")}
                </span>
              )}
              {stats.totalRemixes > 0 && (
                <span className="rounded-full border border-primary-line bg-primary-soft px-3.5 py-1.5 text-primary-soft-fg">
                  {formatLocalizedNumber(stats.totalRemixes, lang)}{" "}
                  {pickLang(lang, "ریمیکس انجام‌شده", "عملية استنساخ", "total remixes")}
                </span>
              )}
            </div>
          </div>
        </section>

        {/* 5 Persian-First RTL Vertical Starter Templates (Phase 4 Viral Remix) */}
        <section dir="rtl" className="rounded-3xl border border-primary-line/70 bg-surface p-6 shadow-card sm:p-8">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="text-start">
              <span className="eyebrow">قالب‌های تخصصی فارسی راست‌به‌چپ</span>
              <h2 className="mt-1 text-xl font-black text-fg sm:text-2xl">
                ۵ قالب آماده برای شروع سریع و ریمیکس رایگان
              </h2>
              <p className="mt-1 text-xs leading-6 text-muted">
                پیش‌نمایش زنده را ببینید و با یک کلیک نسخه اختصاصی خود را بدون مصرف اعتبار هوش مصنوعی بسازید.
              </p>
            </div>
            <Link href="/affiliate" className="btn-secondary btn-sm">
              برنامه همکاری در فروش (۲۰٪)
            </Link>
          </div>
          <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {listPersianStarterTemplates().map((tpl) => (
              <article
                key={tpl.slug}
                className="flex flex-col justify-between rounded-2xl border border-line bg-surface-2 p-5 text-start transition hover:border-primary-line"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="badge badge-brand text-[11px]">{tpl.categoryFa}</span>
                    <span
                      className="size-2.5 rounded-full"
                      style={{ backgroundColor: tpl.accentColor }}
                      aria-hidden="true"
                    />
                  </div>
                  <h3 className="mt-3 text-base font-extrabold text-fg">{tpl.titleFa}</h3>
                  <p className="mt-1.5 text-xs leading-6 text-fg-2">{tpl.taglineFa}</p>
                </div>
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-line pt-3">
                  <Link
                    href={`/remix/${tpl.slug}`}
                    className="btn-primary btn-sm w-full justify-center"
                  >
                    پیش‌نمایش زنده و ساخت کپی رایگان
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Interactive Showcase Grid */}
        <ShowcaseGallery initialItems={items} signedIn={Boolean(user)} />

        {/* Organic PLG Bottom CTA */}
        <section className="flex flex-col items-center justify-between gap-4 rounded-3xl border border-primary-line bg-primary-soft/35 p-6 text-center sm:flex-row sm:p-8 sm:text-start">
          <div>
            <h2 className="text-lg font-black text-fg sm:text-xl">
              {pickLang(
                lang,
                "می‌خواهید محصول خودتان در گالری نمونه‌کارها نمایش داده شود؟",
                "هل تريد عرض منتجك في معرض النماذج العام؟",
                "Want your own product featured in the public showcase?",
              )}
            </h2>
            <p className="mt-1 text-xs leading-7 text-fg-2 sm:text-sm">
              {pickLang(
                lang,
                "کافی است پروژهٔ خود را با ۱ کلیک روی ساب‌دامین رایگان منتشر کنید و گزینهٔ «نمایش در گالری عمومی» را روشن نمایید.",
                "يكفي أن تنشر مشروعك بنقرة واحدة على نطاق فرعي مجاني وتفعّل خيار «العرض في المعرض العام».",
                "Simply publish your project in 1 click to a free subdomain and enable “List in Public Showcase”.",
              )}
            </p>
          </div>
          <Link
            href={user ? "/dashboard#new-project" : "/#login"}
            className="btn-primary shrink-0"
          >
            <Icon name="rocket" size={16} />
            {user
              ? pickLang(lang, "ساخت پروژه جدید", "إنشاء مشروع جديد", "Create New Project")
              : pickLang(lang, "شروع رایگان", "ابدأ مجاناً", "Start Free")}
          </Link>
        </section>
      </main>
    </div>
  );
}
