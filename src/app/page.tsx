import Link from "next/link";
import { redirect } from "next/navigation";
import { IdeaStarter } from "@/components/IdeaStarter";
import { ProductPreview } from "@/components/ProductPreview";
import { SolutionsGrid } from "@/components/SolutionsGrid";
import { EmailLogin } from "@/components/EmailLogin";
import { PublicHeader } from "@/components/PublicHeader";
import { Brand } from "@/components/ui/Brand";
import { Icon, type IconName } from "@/components/ui/Icon";
import { enabledSocialProviders } from "@/lib/auth/providers";
import { env } from "@/lib/env";
import { getCurrentUser } from "@/lib/session";
import { turnstileEnabled } from "@/lib/turnstile";

const ERRORS: Record<string, string> = {
  oauth_state: "پاسخ ورود ناقص بود (کد بازگشتی نیامد)؛ دوباره تلاش کنید.",
  oauth_no_cookie:
    "مرورگر کوکی ورود را برنگرداند. ورود را از همین آدرس سایت شروع کنید (نه از آدرس Deployment یا Preview)، کوکی‌ها را مسدود نکرده باشید و دوباره تلاش کنید.",
  oauth_mismatch: "نشست ورود با پاسخ برنگشته یکی نبود (احتمالاً چند تب یا درخواست همزمان)؛ یک بار دیگر تلاش کنید.",
  provider_denied: "سرویس ورود درخواست را نپذیرفت یا لغو شد",
  oauth_failed: "ورود ناموفق بود",
  no_verified_email: "حساب شما ایمیل تأییدشده‌ای ندارد. ایمیلتان را در آن سرویس تأیید کنید یا با کد ایمیل وارد شوید.",
  account_conflict: "این ایمیل قبلاً به حساب دیگری از همین سرویس وصل شده است.",
  provider_disabled: "این روش ورود فعال نیست.",
  rate_limited: "تعداد تلاش‌ها زیاد بود؛ چند دقیقه صبر کنید و دوباره امتحان کنید.",
};

const SPECIALISTS: { name: string; description: string; icon: IconName; number: string }[] = [
  {
    name: "معمار محصول",
    description: "ایدهٔ خام را به نقشهٔ صفحات، مدل داده و نیازمندی‌های شفاف تبدیل می‌کند.",
    icon: "layers",
    number: "۰۱",
  },
  {
    name: "طراح تجربه (UI/UX)",
    description: "چیدمان مدرن راست‌به‌چپ، رنگ‌بندی حرفه‌ای و تجربهٔ روان موبایل و دسکتاپ را طراحی می‌کند.",
    icon: "pencil",
    number: "۰۲",
  },
  {
    name: "متخصص فرانت‌اند",
    description: "رابط کاربری واکنش‌گرا با React 19، TypeScript و پشتیبانی بومی تقویم شمسی می‌سازد.",
    icon: "monitor",
    number: "۰۳",
  },
  {
    name: "متخصص بک‌اند و داده",
    description: "API امن، منطق کسب‌وکار و اسکیمای دیتابیس PostgreSQL را پیاده‌سازی می‌کند.",
    icon: "database",
    number: "۰۴",
  },
  {
    name: "ارزیاب مستقل کیفیت",
    description: "کد تولیدشده و شواهد تست را با تک‌تک نیازمندی‌های تأییدشدهٔ شما تطبیق می‌دهد.",
    icon: "shield",
    number: "۰۵",
  },
  {
    name: "متخصص خطایابی خودکار",
    description: "در صورت بروز خطای کامپایل یا Build، علت را ریشه‌یابی و کد را به شکل خودکار ترمیم می‌کند.",
    icon: "hammer",
    number: "۰۶",
  },
];

const FAQS: { q: string; a: string }[] = [
  {
    q: "آیا برای ساخت وب‌سایت یا اپلیکیشن به دانش برنامه‌نویسی نیاز دارم؟",
    a: "خیر. کافی است به زبان فارسی بنویسید چه کسب‌وکاری دارید و کاربران شما چه کاری باید انجام دهند. معمار محصول پیش از نوشتن کد، نیازمندی‌ها را به زبان ساده برای تأیید شما آماده می‌کند.",
  },
  {
    q: "مالکیت کد و دیتابیس محصول ساخته‌شده متعلق به چه کسی است؟",
    a: "۱۰۰٪ متعلق به شماست. سورس‌کد کامل در مخزن خصوصی GitHub خودتان ذخیره می‌شود، هیچ وابستگی اجباری (Vendor Lock-in) به پلتفرم ندارید و هر زمان بخواهید می‌توانید روی سرور شخصی (VPS) یا کلود منتشرش کنید.",
  },
  {
    q: "چگونه می‌توانم از این پلتفرم کسب درآمد کنم؟",
    a: "هم صاحبان کسب‌وکار می‌توانند فروشگاه، سامانه نوبت‌دهی یا پرتال خود را بدون هزینهٔ سنگین برون‌سپاری راه‌اندازی کنند، و هم فریلنسرها و آژانس‌ها می‌توانند سفارش ساخت سایت و اپلیکیشن اندروید مشتریان را ۱۰ برابر سریع‌تر تحویل دهند.",
  },
  {
    q: "تفاوت استفاده از اعتبار پلتفرم با کلید شخصی (BYOK) چیست؟",
    a: "با تهیهٔ طرح‌های اشتراک ریالی، بلافاصله به مدل‌های پرچم‌دار دسترسی دارید. همچنین اگر کلید API شخصی (OpenAI، Anthropic یا Gemini) داشته باشید، می‌توانید آن را در تنظیمات ثبت کنید تا سقف توکن مرکزی برایتان اعمال نشود.",
  },
  {
    q: "فایل نصب اندروید (APK) چطور تولید می‌شود؟",
    a: "پس از تولید کد اپلیکیشن و ارسال به مخزن GitHub شما، پایپ‌لاین خودکار GitHub Actions فایل نصبی استاندارد APK را کامپایل کرده و لینک دانلود مستقیم آن را در فضای کاری پروژه در اختیارتان قرار می‌دهد.",
  },
];

export default async function LandingPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; detail?: string; remix?: string }>;
}) {
  const user = await getCurrentUser().catch(() => null);
  if (user) redirect("/dashboard");
  const { error, detail, remix } = await searchParams;
  return (
    <div className="landing-page">
      <PublicHeader />
      <main id="main-content">
        {/* Hero */}
        <section className="landing-hero landing-hero-ambient page-container">
          <div className="hero-announcement">
            <span className="status-dot" />
            <span>استودیوی هوشمند فارسی ساخت وب‌سایت و اپ اندروید · سریع، کم‌هزینه و آماده انتشار</span>
            <Icon name="sparkles" size={14} />
          </div>
          <h1>
            ایده‌ات را در چند دقیقه به
            <br />
            <span className="hero-accent">محصول واقعی و درآمدزا</span> تبدیل کن.
          </h1>
          <p className="hero-description">
            از فروشگاه آنلاین و سامانه نوبت‌دهی تا اپلیکیشن اندروید (APK)؛
            <br className="hidden sm:block" /> بدون نیاز به کدنویسی، با تقویم شمسی، واحد پولی تومان و مالکیت کامل سورس‌کد در GitHub.
          </p>
          <IdeaStarter focusLogin={Boolean((error && ERRORS[error]) || remix)} />
          <div className="hero-assurances">
            <span>
              <Icon name="check" size={14} />
              شروع رایگان در کمتر از ۱ دقیقه
            </span>
            <span>
              <Icon name="smartphone" size={14} />
              خروجی وب‌سایت + فایل APK اندروید
            </span>
            <span>
              <Icon name="git-branch" size={14} />
              مالکیت ۱۰۰٪ کد در GitHub شما
            </span>
            <span>
              <Icon name="credit-card" size={14} />
              پرداخت تومانی یا کلید شخصی (BYOK)
            </span>
          </div>
          <div className="mt-5 flex justify-center">
            <Link
              href="/showcase"
              className="btn-secondary btn-sm inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold"
            >
              <Icon name="sparkles" size={14} className="text-primary" />
              مشاهدهٔ گالری نمونه‌کارهای زنده و «شبیه این بساز»
              <Icon name="arrow-left" size={14} />
            </Link>
          </div>
        </section>

        {/* Visual AI Studio Showcase */}
        <section className="page-container mb-8" aria-label="نمای بصری استودیوی هوشمند">
          <div className="ai-visual-frame group">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/hero-studio.jpg"
              alt="محیط استودیوی هوشمند ساخت وب‌سایت، وب‌اپلیکیشن و اپلیکیشن موبایل با هوش مصنوعی"
              className="aspect-[21/9] w-full object-cover opacity-90 sm:aspect-[24/9]"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0b1612] via-[#0b1612]/35 to-transparent" />
            <div className="ai-aurora-orb pointer-events-none absolute -top-16 end-10 size-56 rounded-full bg-emerald-400/20 blur-3xl" />

            <div className="ai-glass-pill ai-float absolute start-4 top-4 hidden items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold sm:inline-flex">
              <span className="ai-pulse-ring size-2 rounded-full bg-emerald-400" />
              <span>موتور ایجنتیک زنده · ۶ متخصص همزمان</span>
            </div>

            <div className="ai-glass-pill ai-float-slow absolute end-4 top-4 hidden items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold md:inline-flex">
              <Icon name="smartphone" size={14} className="text-emerald-300" />
              <span>وب‌سایت + وب‌اپلیکیشن + Android APK</span>
            </div>

            <div className="absolute inset-x-0 bottom-0 flex flex-col gap-2 p-5 sm:flex-row sm:items-end sm:justify-between sm:p-7">
              <div className="max-w-xl">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-emerald-300">
                  <Icon name="sparkles" size={13} />
                  طراحی هوشمند، پیش‌نمایش آنی، تحویل آماده بازار
                </span>
                <p className="mt-1 text-base font-black text-white sm:text-xl">
                  از یک جمله فارسی تا محصول کامل و قابل انتشار در چند دقیقه
                </p>
              </div>
              <a href="#login" className="btn-primary btn-sm self-start sm:self-auto">
                تجربه رایگان استودیو
                <Icon name="arrow-left" size={14} />
              </a>
            </div>
          </div>
        </section>

        {/* Interactive Multi-Product Showcase */}
        <section className="page-container showcase-section" aria-label="نمونهٔ فضای کاری">
          <ProductPreview />
        </section>

        {/* Tech Ecosystem Strip */}
        <section className="tool-strip page-container" aria-label="فناوری‌های پشتیبانی‌شده">
          <p>مجهز به قوی‌ترین مدل‌های هوش مصنوعی و زیرساخت استاندارد جهانی</p>
          <div>
            <span>OpenAI GPT-5</span>
            <span>Claude Opus & Sonnet</span>
            <span>Google Gemini</span>
            <i />
            <span>
              <Icon name="git-branch" size={17} />
              GitHub Actions APK
            </span>
            <span>PostgreSQL</span>
            <span>Docker & VPS</span>
          </div>
        </section>

        {/* Commercial Blueprints Section */}
        <section id="solutions" className="page-container py-16 sm:py-20">
          <div className="landing-section-heading mb-10">
            <div>
              <span className="eyebrow">آماده برای بازار واقعی</span>
              <h2>
                محصولاتی بساز که
                <br />
                مستقیم ارزش و درآمد خلق می‌کنند.
              </h2>
            </div>
            <p>
              برای کسب‌وکار خودت بساز یا به عنوان توسعه‌دهنده و آژانس،
              <br />
              سفارش مشتریان را در کسری از زمان و هزینه تحویل بده.
            </p>
          </div>
          <SolutionsGrid />
        </section>

        {/* Value Proposition Comparison */}
        <section className="page-container py-10" aria-label="مقایسه روش‌های ساخت">
          <div className="rounded-3xl border border-primary-line bg-surface p-6 shadow-card sm:p-10">
            <div className="mb-8 max-w-2xl">
              <span className="eyebrow">مزیت رقابتی IdeaApp</span>
              <h2 className="mt-2 text-2xl font-black text-fg sm:text-3xl">
                چرا کسب‌وکارها و سازندگان حرفه‌ای IdeaApp را انتخاب می‌کنند؟
              </h2>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              <div className="rounded-2xl border border-line bg-surface-2 p-5">
                <div className="text-xs font-bold text-muted">برون‌سپاری سنتی</div>
                <div className="mt-2 text-lg font-extrabold text-fg">۲ تا ۴ ماه زمان و هزینهٔ سنگین</div>
                <ul className="mt-4 space-y-2 text-xs leading-6 text-muted">
                  <li>• ده‌ها میلیون تومان هزینهٔ اولیه برای نسخهٔ آزمایشی</li>
                  <li>• وابستگی کامل برای هر تغییر کوچک در فرم‌ها یا صفحات</li>
                  <li>• ریسک تأخیر و ناهماهنگی بین طراح و برنامه‌نویس</li>
                </ul>
              </div>

              <div className="rounded-2xl border border-line bg-surface-2 p-5">
                <div className="text-xs font-bold text-muted">ابزارهای خارجی No-Code</div>
                <div className="mt-2 text-lg font-extrabold text-fg">چالش پرداخت ارزی و زبان فارسی</div>
                <ul className="mt-4 space-y-2 text-xs leading-6 text-muted">
                  <li>• نیاز به کارت بین‌المللی و تحریم IP کاربران ایرانی</li>
                  <li>• بهره‌وری پایین در چیدمان راست‌به‌چپ، فونت وزیر و تقویم شمسی</li>
                  <li>• قفل‌شدن محصول روی سرورهای بسته بدون خروجی مستقیم APK</li>
                </ul>
              </div>

              <div className="rounded-2xl border-2 border-primary bg-primary-soft/40 p-5">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-0.5 text-[11px] font-bold text-primary-fg">
                  <Icon name="sparkles" size={12} />
                  پلتفرم IdeaApp AI
                </div>
                <div className="mt-2 text-lg font-black text-fg">نسخهٔ اول در چند دقیقه، مالکیت کامل</div>
                <ul className="mt-4 space-y-2 text-xs leading-6 text-fg-2">
                  <li className="flex items-start gap-1.5">
                    <Icon name="check" size={14} className="mt-1 text-success-fg" />
                    <span>طراحی بومی فارسی (RTL)، تقویم شمسی و مبالغ تومانی به صورت پیش‌فرض</span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <Icon name="check" size={14} className="mt-1 text-success-fg" />
                    <span>تحویل سورس‌کد استاندارد React + TypeScript + PostgreSQL در GitHub</span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <Icon name="check" size={14} className="mt-1 text-success-fg" />
                    <span>پرداخت آسان تومانی، کنترل شفاف بودجه و پشتیبانی از کلید شخصی</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how" className="how-section page-container">
          <div className="landing-section-heading">
            <div>
              <span className="eyebrow">از فکر تا محصول</span>
              <h2>
                مسیر ساخت،
                <br />
                روشن‌تر از همیشه.
              </h2>
            </div>
            <p>
              تو تصمیم‌های مهم کسب‌وکارت را می‌گیری.
              <br />
              تیم تخصصی هوش مصنوعی، طراحی و مهندسی نرم‌افزار را پیش می‌برد.
            </p>
          </div>
          <div className="how-grid">
            {[
              {
                number: "۰۱",
                icon: "pencil" as const,
                title: "ایده یا الگوی آماده را انتخاب کن",
                text: "به زبان ساده بنویس چه می‌خواهی بسازی یا یکی از الگوهای آمادهٔ فروشگاهی، نوبت‌دهی و خدماتی را انتخاب کن.",
              },
              {
                number: "۰۲",
                icon: "sparkles" as const,
                title: "مشخصات محصول را بازبینی و تأیید کن",
                text: "معمار هوش مصنوعی صفحات، امکانات و مدل داده را پیشنهاد می‌دهد؛ آن را ویرایش یا تأیید کن تا کدنویسی موازی آغاز شود.",
              },
              {
                number: "۰۳",
                icon: "rocket" as const,
                title: "پیش‌نمایش ببین، خروجی APK بگیر و منتشر کن",
                text: "محصول را زنده امتحان کن، کد را به GitHub بفرست، فایل نصب اندروید بگیر یا روی سرور دلخواهت منتشر کن.",
              },
            ].map((step) => (
              <article key={step.number} className="how-step">
                <div>
                  <span>{step.number}</span>
                  <Icon name={step.icon} size={23} />
                </div>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </article>
            ))}
          </div>
        </section>

        {/* 6 Specialist Agents */}
        <section id="team" className="team-section">
          <div className="page-container">
            <div className="landing-section-heading">
              <div>
                <span className="eyebrow">تخصص‌های متفاوت، یک هدف مشترک</span>
                <h2>
                  پشت هر محصول موفق،
                  <br />
                  یک تیم مهندسی کامل ایستاده.
                </h2>
              </div>
              <p>
                به‌جای یک پرامپت تک‌مرحله‌ای شکننده، ۶ ایجنت تخصصی
                <br />
                معماری، طراحی، کدنویسی، تست و رفع خطا را مرحله‌به‌مرحله انجام می‌دهند.
              </p>
            </div>
            {/* Animated 6-Agent Constellation Visual */}
            <div className="ai-visual-frame mb-8">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/agent-network.jpg"
                alt="شبکه هماهنگ ۶ ایجنت متخصص هوش مصنوعی برای معماری، طراحی، کدنویسی و تست"
                className="aspect-[21/8] w-full object-cover opacity-90"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0b1612] via-[#0b1612]/25 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-3 p-4 sm:p-6">
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-white">
                  <span className="ai-glass-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1">
                    <span className="ai-pulse-ring size-2 rounded-full bg-emerald-400" />
                    معمار محصول
                  </span>
                  <span className="text-emerald-300">←</span>
                  <span className="ai-glass-pill rounded-full px-3 py-1">طراح UI/UX</span>
                  <span className="text-emerald-300">←</span>
                  <span className="ai-glass-pill rounded-full px-3 py-1">فرانت‌اند و بک‌اند موازی</span>
                  <span className="text-emerald-300">←</span>
                  <span className="ai-glass-pill rounded-full px-3 py-1">ارزیاب کیفیت و رفع خطا</span>
                </div>
                <span className="text-[11px] font-semibold text-emerald-200/90">
                  هماهنگی خودکار با مدل‌های اختصاصی برای هر نقش
                </span>
              </div>
            </div>

            <div className="specialist-grid">
              {SPECIALISTS.map((agent) => (
                <article key={agent.name} className="specialist-card">
                  <div className="specialist-card-top">
                    <span className="specialist-icon">
                      <Icon name={agent.icon} size={22} />
                    </span>
                    <span className="specialist-number">{agent.number}</span>
                  </div>
                  <h3>{agent.name}</h3>
                  <p>{agent.description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Ownership + Multi-Device Showcase */}
        <section className="page-container py-14">
          <div className="grid items-center gap-8 rounded-3xl border border-primary-line bg-surface p-6 shadow-card lg:grid-cols-2 lg:p-10">
            <div>
              <span className="eyebrow">مالکیت کامل و خروجی چندپلتفرمی</span>
              <h2 className="mt-2 text-2xl font-black leading-tight text-fg sm:text-3xl">
                ایده مال توست.
                <br />
                کد، زیرساخت و درآمدش هم همین‌طور.
              </h2>
              <p className="mt-3 text-sm leading-7 text-fg-2">
                محصول ساخته‌شده روی وب، تبلت و گوشی اندروید (APK) آماده اجراست. با طرح رایگان شروع کن و هر زمان به
                مدل‌های پرچم‌دار و ظرفیت بالاتر برای پروژه‌های تجاری نیاز داشتی، بدون تمدید خودکار اشتراک خود را ارتقا بده.
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-4">
                <Link href="/pricing" className="btn-primary">
                  مشاهده طرح‌ها و تعرفه‌ها
                  <Icon name="arrow-left" size={16} />
                </Link>
                <Link href="/guides" className="text-link">
                  راهنمای گام‌به‌گام ساخت و انتشار
                  <Icon name="arrow-left" size={16} />
                </Link>
              </div>
            </div>

            <div className="ai-visual-frame">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/multi-device-studio.jpg"
                alt="نمایش خروجی همزمان وب‌سایت، وب‌اپلیکیشن و اپلیکیشن اندروید روی لپ‌تاپ، تبلت و موبایل"
                className="aspect-video w-full object-cover"
              />
              <div className="ai-glass-pill ai-float absolute bottom-3 start-3 inline-flex items-center gap-2 rounded-full px-3 py-1 text-[11px] font-bold">
                <Icon name="git-branch" size={13} className="text-emerald-300" />
                <span>سورس‌کد ۱۰۰٪ در مخزن خصوصی GitHub شما</span>
              </div>
            </div>
          </div>
        </section>

        {/* Conversion FAQ */}
        <section id="faq" className="page-container py-14">
          <div className="mx-auto max-w-3xl">
            <div className="text-center">
              <span className="eyebrow">پاسخ به پرسش‌های پرتکرار</span>
              <h2 className="mt-2 text-2xl font-black text-fg sm:text-3xl">
                هر آنچه پیش از شروع باید بدانید
              </h2>
            </div>
            <div className="mt-8 space-y-3">
              {FAQS.map((item) => (
                <details
                  key={item.q}
                  className="group rounded-2xl border border-line bg-surface px-5 py-4 shadow-xs transition open:border-primary-line"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-bold text-fg sm:text-base">
                    <span>{item.q}</span>
                    <Icon
                      name="chevron-down"
                      size={17}
                      className="shrink-0 text-muted transition duration-200 group-open:rotate-180 group-open:text-primary"
                    />
                  </summary>
                  <p className="mt-3 border-t border-line pt-3 text-xs leading-7 text-fg-2 sm:text-sm">
                    {item.a}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Login Section */}
        <section id="login" className="login-section page-container">
          <div className="login-copy">
            <span className="eyebrow">شروع رایگان و فوری</span>
            <h2>
              برای ساختن محصولت
              <br />
              آماده‌ای؟
            </h2>
            <p>
              با ایمیل، گوگل یا گیت‌هاب وارد شو و اولین پروژه‌ات را استارت بزن.
              <br />
              ایده‌ای که بالا انتخاب کردی در مرورگرت ذخیره شده و آمادهٔ ساخت است.
            </p>
            <div className="login-promise">
              <Icon name="shield" size={20} />
              <span>
                کنترل کامل هزینه و مدل.<small>با اعتبار پلتفرم یا کلید API شخصی خودت بساز.</small>
              </span>
            </div>
          </div>
          <div className="login-form-wrap">
            {remix && (
              <div role="status" className="alert alert-info mb-4 text-xs">
                <Icon name="sparkles" className="mt-0.5 shrink-0" size={16} />
                <span>
                  نمونه‌کار انتخاب‌شده آمادهٔ ریمیکس است — وارد شوید تا نسخهٔ اختصاصی خودتان را در چند ثانیه بسازید.
                </span>
              </div>
            )}
            {error && ERRORS[error] && (
              <div role="alert" className="alert alert-danger mb-4">
                <Icon name="alert-circle" className="mt-1" />
                <span>
                  {ERRORS[error]}
                  {(error === "provider_denied" || error === "oauth_failed") &&
                    detail &&
                    /^[a-z0-9_]{1,60}$/.test(detail) && (
                      <>
                        {" "}
                        (<span dir="ltr">{detail}</span>)
                      </>
                    )}
                </span>
              </div>
            )}
            <EmailLogin
              providers={enabledSocialProviders()}
              turnstileSiteKey={turnstileEnabled() ? env.turnstileSiteKey() : undefined}
            />
          </div>
        </section>
      </main>
      <footer className="landing-footer">
        <div className="page-container">
          <div className="footer-main">
            <Brand />
            <p>استودیوی هوشمند تبدیل ایده به وب‌سایت و اپلیکیشن‌های آمادهٔ بازار.</p>
            <nav aria-label="پاورقی">
              <Link href="/showcase">گالری نمونه‌کارها</Link>
              <a href="#solutions">الگوهای آماده</a>
              <Link href="/pricing">طرح‌ها و قیمت‌ها</Link>
              <Link href="/guides">راهنما</Link>
              <a href="#login">شروع ساخت</a>
            </nav>
          </div>
          <div className="footer-bottom">
            <span>ساخته‌شده برای کارآفرینان، کسب‌وکارها و توسعه‌دهندگان فارسی‌زبان.</span>
            <span dir="ltr">Idea2App AI — Build, Ship & Monetize.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
