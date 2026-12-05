import Link from "next/link";
import { CheckoutButtons } from "@/components/CheckoutButtons";
import { TopUpAndCryptoPanel } from "@/components/billing/TopUpAndCryptoPanel";
import { Header } from "@/components/Header";
import { PricingAdvisor } from "@/components/PricingAdvisor";
import { PublicHeader } from "@/components/PublicHeader";
import { Icon } from "@/components/ui/Icon";
import { Guide } from "@/components/guides/Guide";
import { UsageMeter } from "@/components/UsageMeter";
import { availableGateways } from "@/lib/billing/payments";
import {
  PLANS,
  isPaidPlan,
  priceToman,
  WINDOW_HOURS,
} from "@/lib/billing/plans";
import { usageSummary } from "@/lib/billing/subscription";
import type { PlanId } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { getPlatformConfig } from "@/lib/platform/config";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const RESULT_MESSAGES: Record<
  string,
  { text: string; className: string }
> = {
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

const PLAN_AUDIENCE: Record<PlanId, string> = {
  free: "مناسب ارزیابی اولیه و پروژه‌های سبک",
  plus: "بهترین انتخاب فریلنسرها و کسب‌وکارها",
  pro: "مناسب استارتاپ‌ها و تیم‌های پرتولید",
  max: "ویژه آژانس‌های دیجیتال و تولید انبوه",
};

const COMPARISON_ROWS: {
  feature: string;
  free: string;
  plus: string;
  pro: string;
  max: string;
}[] = [
  {
    feature: "سطح مدل‌های هوش مصنوعی",
    free: "اقتصادی (Mini / Haiku / Flash)",
    plus: "پرچم‌دار (GPT-5 / Opus / Pro)",
    pro: "پرچم‌دار (GPT-5 / Opus / Pro)",
    max: "پرچم‌دار (GPT-5 / Opus / Pro)",
  },
  {
    feature: "سهمیه در هر ۵ ساعت",
    free: "۱۰۰ هزار توکن",
    plus: "۱۵۰ هزار توکن",
    pro: "۶۰۰ هزار توکن",
    max: "۱.۵ میلیون توکن",
  },
  {
    feature: "سهمیه هفتگی",
    free: "۳۰۰ هزار توکن",
    plus: "۴۰۰ هزار توکن",
    pro: "۲ میلیون توکن",
    max: "۵ میلیون توکن",
  },
  {
    feature: "تعداد پروژه‌های فعال",
    free: "۲ پروژه",
    plus: "۱۰ پروژه",
    pro: "۵۰ پروژه",
    max: "نامحدود",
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
    feature: "بیلد ابری APK (بدون نیاز به GitHub شخصی)",
    free: "۲ بیلد در ماه",
    plus: "۱۵ بیلد در ماه",
    pro: "۶۰ بیلد در ماه",
    max: "۲۰۰ بیلد در ماه",
  },
  {
    feature: "مالکیت کد در GitHub شخصی + CI اختصاصی",
    free: "طبق سهمیه رایگان ماهانه",
    plus: "✓ بدون محدودیت ساخت",
    pro: "✓ بدون محدودیت ساخت",
    max: "✓ بدون محدودیت ساخت",
  },
  {
    feature: "اتصال دامنهٔ اختصاصی (.ir / .com) + آنالیتیکس داخلی",
    free: "✓",
    plus: "✓",
    pro: "✓",
    max: "✓",
  },
  {
    feature: "اتصال کلید API شخصی (BYOK)",
    free: "✓ بدون سقف توکن پلتفرم",
    plus: "✓ بدون سقف توکن پلتفرم",
    pro: "✓ بدون سقف توکن پلتفرم",
    max: "✓ بدون سقف توکن پلتفرم",
  },
];

function tokens(value: number) {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toLocaleString("fa-IR")} میلیون`;
  }
  return `${(value / 1_000).toLocaleString("fa-IR")} هزار`;
}

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ payment?: string }>;
}) {
  const user = await getCurrentUser().catch(() => null);

  const [usage, gateways] = await Promise.all([
    user ? usageSummary(user.id) : Promise.resolve(null),
    Promise.resolve(availableGateways()),
  ]);

  const { payment } = await searchParams;
  const rate = env.usdToToman();

  return (
    <div className="min-h-dvh">
      {user ? <Header user={user} /> : <PublicHeader />}

      <main id="main-content" className="page-container flex flex-col gap-10 pb-16 pt-8">
        {/* Hero */}
        <section className="relative overflow-hidden rounded-3xl border border-primary-line bg-surface px-6 py-12 shadow-card sm:px-10 lg:px-14">
          <div className="pointer-events-none absolute -left-24 -top-24 size-72 rounded-full bg-primary/10 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-32 right-1/3 size-80 rounded-full bg-primary/10 blur-3xl" />

          <div className="relative mx-auto max-w-3xl text-center">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-primary-line bg-primary-soft px-4 py-2 text-xs font-bold text-primary-soft-fg">
              <Icon name="sparkles" size={15} />
              سرمایه‌گذاری شفاف برای ساخت محصولات واقعی
            </div>

            <h1 className="text-3xl font-black leading-tight tracking-tight text-fg sm:text-4xl lg:text-5xl">
              با هزینهٔ یک ساعت مشاوره،
              <span className="mt-1 block text-primary">
                یک تیم کامل مهندسی هوش مصنوعی در اختیار بگیر
              </span>
            </h1>

            <p className="mx-auto mt-5 max-w-2xl text-sm leading-8 text-fg-2 sm:text-base">
              از شروع رایگان تا تولید حرفه‌ای برای مشتریان؛ بدون تمدید خودکار، با پرداخت امن ریالی و مالکیت ۱۰۰٪ کد
              خروجی در GitHub شما.
            </p>

            <div className="mt-8 grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-line bg-surface-2/80 px-4 py-3.5 text-right">
                <div className="text-base font-black text-fg">پرداخت یک‌باره ۳۰ روزه</div>
                <div className="mt-0.5 text-xs text-muted">بدون کسر خودکار ماهانه</div>
              </div>

              <div className="rounded-2xl border border-line bg-surface-2/80 px-4 py-3.5 text-right">
                <div className="text-base font-black text-fg">پشتیبانی کلید شخصی (BYOK)</div>
                <div className="mt-0.5 text-xs text-muted">حذف سقف توکن مرکزی در تمام طرح‌ها</div>
              </div>

              <div className="rounded-2xl border border-line bg-surface-2/80 px-4 py-3.5 text-right">
                <div className="text-base font-black text-fg">خروجی تجاری کامل</div>
                <div className="mt-0.5 text-xs text-muted">وب‌سایت واکنش‌گرا + فایل نصب APK</div>
              </div>
            </div>
          </div>
        </section>

        {/* Payment Result */}
        {payment && RESULT_MESSAGES[payment] && (
          <div
            role="status"
            className={`flex items-start gap-3 rounded-2xl border px-5 py-4 text-sm leading-7 ${RESULT_MESSAGES[payment].className}`}
          >
            <Icon
              name={payment === "paid" ? "check-circle" : payment === "pending" ? "clock" : "alert-circle"}
              size={19}
              className="mt-1 shrink-0"
            />
            <p>{RESULT_MESSAGES[payment].text}</p>
          </div>
        )}

        {/* Current Usage for Logged-in Users */}
        {usage && (
          <section className="space-y-3">
            <div>
              <span className="eyebrow">وضعیت حساب کاربری شما</span>
              <h2 className="mt-1 text-xl font-extrabold text-fg">اشتراک و سهمیهٔ فعال</h2>
              <p className="mt-1 text-sm text-muted">میزان مصرف لحظه‌ای و زمان آزادسازی پنجره‌های سهمیه</p>
            </div>
            <UsageMeter usage={usage} />
          </section>
        )}

        {/* Interactive Plan Recommender */}
        <PricingAdvisor />

        {/* Plans Grid */}
        <section aria-labelledby="plans-heading" className="space-y-5">
          <div className="space-y-2 text-center">
            <span className="eyebrow">فهرست طرح‌ها و تعرفه‌ها</span>
            <h2 id="plans-heading" className="text-2xl font-black text-fg sm:text-3xl">
              طرح متناسب با مقیاس کار خود را انتخاب کنید
            </h2>
            <p className="mx-auto max-w-2xl text-sm leading-7 text-muted">
              تمامی طرح‌های پولی بلافاصله مدل‌های استاندارد پرچم‌دار و امکان اصلاح خودکار خطای Build را فعال می‌کنند.
            </p>
          </div>

          <div className="grid items-stretch gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {Object.values(PLANS).map((plan) => {
              const current = usage?.plan.id === plan.id;
              const toman = priceToman(plan, rate);

              return (
                <article
                  id={`plan-${plan.id}`}
                  key={plan.id}
                  className={`relative flex scroll-mt-24 flex-col overflow-hidden rounded-3xl border bg-surface p-6 shadow-xs transition duration-300 hover:-translate-y-1 hover:shadow-card ${
                    plan.highlighted ? "border-primary ring-2 ring-primary/20" : "border-line"
                  }`}
                >
                  {plan.highlighted && (
                    <div className="absolute left-0 top-0 rounded-br-2xl bg-primary px-4 py-1.5 text-[11px] font-bold text-primary-fg">
                      پرفروش و پیشنهادی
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
                        <h3 className="text-lg font-black text-fg">{plan.name}</h3>
                        <p className="text-xs text-muted">{plan.tagline}</p>
                      </div>
                    </div>
                    <span className="inline-block rounded-lg bg-surface-2 px-2.5 py-1 text-[11px] font-semibold text-fg-2">
                      {PLAN_AUDIENCE[plan.id]}
                    </span>
                  </div>

                  {/* Price */}
                  <div className="mb-5 min-h-20 border-y border-line py-4">
                    {plan.priceUsd === 0 ? (
                      <>
                        <div className="text-3xl font-black text-fg">رایگان</div>
                        <p className="mt-1.5 text-xs text-muted">بدون نیاز به کارت بانکی</p>
                      </>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-baseline gap-1.5">
                          <span className="text-2xl font-black text-fg">
                            {toman ? toman.toLocaleString("fa-IR") : plan.priceUsd.toLocaleString("fa-IR")}
                          </span>
                          <span className="text-xs font-semibold text-muted">{toman ? "تومان" : "دلار"}</span>
                        </div>
                        <p className="mt-1.5 text-xs text-muted">
                          اعتبار ۳۰ روزه
                          {toman ? ` · معادل ${plan.priceUsd.toLocaleString("fa-IR")} دلار` : ""}
                        </p>
                      </>
                    )}
                  </div>

                  {/* Quota Box */}
                  <div className="mb-5 space-y-3 rounded-2xl bg-surface-2 p-4">
                    <div>
                      <div className="mb-0.5 text-xs text-muted">
                        سهمیه هر {WINDOW_HOURS.toLocaleString("fa-IR")} ساعت
                      </div>
                      <div className="font-extrabold text-fg">
                        {tokens(plan.windowTokens)}
                        <span className="mr-1 text-xs font-normal text-muted">توکن</span>
                      </div>
                    </div>

                    <div className="h-px bg-line" />

                    <div>
                      <div className="mb-0.5 text-xs text-muted">سهمیه هفتگی</div>
                      <div className="font-extrabold text-fg">
                        {tokens(plan.weeklyTokens)}
                        <span className="mr-1 text-xs font-normal text-muted">توکن</span>
                      </div>
                    </div>
                  </div>

                  {/* Features */}
                  <div className="flex-1">
                    <div className="mb-3 text-xs font-bold text-muted">امکانات کلیدی</div>
                    <ul className="space-y-2.5 text-sm leading-6 text-fg-2">
                      {plan.features.map((feature) => (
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
                        طرح فعال حساب شما
                      </div>
                    )}

                    {isPaidPlan(plan.id) && (
                      <CheckoutButtons
                        plan={plan.id}
                        gateways={gateways}
                        tomanPrice={toman}
                        usdPrice={plan.priceUsd}
                        loggedIn={Boolean(user)}
                      />
                    )}

                    {!isPaidPlan(plan.id) && !user && (
                      <Link href="/#login" className="btn-secondary block w-full text-center">
                        شروع رایگان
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
            <span className="eyebrow">مقایسه دقیق ظرفیت‌ها</span>
            <h2 id="compare-heading" className="mt-1 text-xl font-black text-fg sm:text-2xl">
              جدول مقایسهٔ کامل طرح‌ها
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-right text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-line text-muted">
                  <th className="pb-3 font-bold text-fg">ویژگی / قابلیت</th>
                  <th className="pb-3 font-bold">رایگان</th>
                  <th className="pb-3 font-bold text-primary">پلاس</th>
                  <th className="pb-3 font-bold">پرو</th>
                  <th className="pb-3 font-bold">مکس</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {COMPARISON_ROWS.map((row) => (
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
              <span className="badge badge-brand">ویژه شرکت‌ها و کسب‌وکارهای صنفی</span>
              <h2 className="mt-3 text-xl font-black text-fg sm:text-2xl">
                نیاز به تحویل سفارشی و همراهی مستقیم تیم فنی دارید؟
              </h2>
              <p className="mt-2 text-sm leading-7 text-fg-2">
                برای پروژه‌های سازمانی مانند سامانه‌های گزارش‌دهی بازرسی میدانی، پیگیری تعمیرات و نگهداری (PM) و
                نوبت‌دهی یا سفارش‌گیری اختصاصی، می‌توانید ابتدا نیازمندی‌های خود را در استودیو ثبت کنید تا دامنهٔ دقیق،
                مخزن اختصاصی و برنامهٔ استقرار روی سرور شما تدوین شود.
              </p>
              <div className="mt-4 flex flex-wrap gap-3 text-xs font-semibold text-fg-2">
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="check" size={14} className="text-success-fg" />
                  تحویل سورس‌کد و مستندات کامل
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="check" size={14} className="text-success-fg" />
                  امکان استقرار روی VPS اختصاصی کارفرما
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="check" size={14} className="text-success-fg" />
                  شفافیت تفکیک هزینهٔ میزبانی و API
                </span>
              </div>
            </div>
            <div className="flex flex-col gap-2.5 rounded-2xl border border-line bg-surface p-5">
              <div className="text-xs font-bold text-muted">گام اول بدون هزینه</div>
              <div className="text-base font-black text-fg">ساخت سند مشخصات فنی محصول شما</div>
              <p className="text-xs leading-6 text-muted">
                ایدهٔ سازمانی خود را وارد کنید تا معمار هوش مصنوعی صفحات و دیتابیس پیشنهادی را آماده کند.
              </p>
              <Link href={user ? "/dashboard#new-project" : "/#login"} className="btn-primary mt-2 w-full justify-center">
                شروع تعریف پروژه
                <Icon name="arrow-left" size={15} />
              </Link>
            </div>
          </div>
        </section>

        {/* Extra Token Top-Up & Crypto Checkout */}
        {(() => {
          const platformCfg = getPlatformConfig();
          return (
            <TopUpAndCryptoPanel
              payments={platformCfg.payments}
              extraTokenPricing={platformCfg.extraTokenPricing}
              signedIn={Boolean(user)}
            />
          );
        })()}

        {/* Subscription Rules */}
        <section className="rounded-2xl border border-line bg-surface-2 p-6">
          <div className="flex items-start gap-3">
            <Icon name="info" className="mt-0.5 shrink-0 text-info-fg" />
            <div>
              <h3 className="font-bold text-fg">قوانین شفاف اشتراک و مصرف</h3>
              <ul className="mt-3 space-y-2 text-sm leading-7 text-fg-2">
                <li>• هر پرداخت برای ۳۰ روز تقویمی فعال است و هیچ برداشت خودکاری انجام نمی‌شود.</li>
                <li>• خرید مجدد همان طرح، ۳۰ روز به تاریخ انقضای فعلی شما اضافه می‌کند.</li>
                <li>• ارتقا به طرح بالاتر از همان لحظه فعال شده و سهمیهٔ جدید بلافاصله در دسترس قرار می‌گیرد.</li>
                <li>• در صورت ثبت کلید API شخصی در بخش تنظیمات، محدودیت توکن مرکزی پلتفرم اعمال نخواهد شد.</li>
              </ul>
            </div>
          </div>
        </section>

        {/* Payment Guide */}
        <section className="space-y-3">
          <div>
            <span className="eyebrow">راهنمای گام‌به‌گام</span>
            <h2 className="mt-1 text-xl font-extrabold text-fg">نحوهٔ پرداخت و فعال‌سازی اشتراک</h2>
            <p className="mt-1 text-sm text-muted">مراحل خرید آنلاین و بررسی وضعیت اعتبار حساب</p>
          </div>
          <Guide id="payment" />
        </section>

        {/* Footer */}
        <footer className="border-t border-line pt-6 text-center">
          <Link href="/" className="text-sm font-bold text-fg-2 transition hover:text-primary">
            بازگشت به صفحه اصلی Idea2App AI
          </Link>
          <p className="mt-3 text-xs text-faint">Idea2App AI · استودیوی هوشمند ساخت وب‌سایت و اپلیکیشن</p>
        </footer>
      </main>
    </div>
  );
}
