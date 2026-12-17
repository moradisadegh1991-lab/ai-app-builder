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
import { pickLang, type AppLanguage } from "@/lib/i18n";
import { getServerLanguage } from "@/lib/i18n-server";
import { getCurrentUser } from "@/lib/session";
import { turnstileEnabled } from "@/lib/turnstile";

const ERRORS: Record<AppLanguage, Record<string, string>> = {
  fa: {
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
  },
  ar: {
    oauth_state: "كانت استجابة تسجيل الدخول غير مكتملة؛ يُرجى المحاولة مجدداً.",
    oauth_no_cookie:
      "لم يُعد المتصفح ملف تعريف الارتباط الخاص بالدخول. ابدأ الدخول من نفس رابط الموقع وتأكد من تفعيل الكوكيز ثم حاول مجدداً.",
    oauth_mismatch: "لم تتطابق جلسة الدخول مع الاستجابة (ربما بسبب عدة علامات تبويب مفتوحة)؛ حاول مرة أخرى.",
    provider_denied: "رفض مزوّد الدخول الطلب أو تم إلغاؤه",
    oauth_failed: "فشل تسجيل الدخول",
    no_verified_email: "لا يحتوي حسابك على بريد إلكتروني مؤكَّد. أكّد بريدك في تلك الخدمة أو ادخل برمز البريد.",
    account_conflict: "هذا البريد الإلكتروني مرتبط مسبقاً بحساب آخر من نفس الخدمة.",
    provider_disabled: "طريقة الدخول هذه غير مفعّلة.",
    rate_limited: "عدد المحاولات مرتفع جداً؛ انتظر بضع دقائق وحاول مجدداً.",
  },
  en: {
    oauth_state: "Sign-in response was incomplete (missing state); please try again.",
    oauth_no_cookie:
      "Your browser did not return the sign-in cookie. Start sign-in from this site URL with cookies enabled and try again.",
    oauth_mismatch: "Sign-in session did not match the callback (possibly multiple tabs); please try again.",
    provider_denied: "The sign-in provider denied or cancelled the request",
    oauth_failed: "Sign-in failed",
    no_verified_email: "Your account has no verified email. Verify your email with that provider or sign in with an email code.",
    account_conflict: "This email is already linked to another account from the same provider.",
    provider_disabled: "This sign-in method is not enabled.",
    rate_limited: "Too many attempts; please wait a few minutes and try again.",
  },
};

const SPECIALISTS: Record<
  AppLanguage,
  { name: string; description: string; icon: IconName; number: string }[]
> = {
  fa: [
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
  ],
  ar: [
    {
      name: "مهندس المنتج",
      description: "يحوّل الفكرة الأولية إلى خريطة صفحات ونموذج بيانات ومتطلبات واضحة.",
      icon: "layers",
      number: "٠١",
    },
    {
      name: "مصمّم التجربة (UI/UX)",
      description: "يصمّم واجهات عصرية تدعم العربية وRTL بألوان متناسقة وتجربة سلسة للهاتف والكمبيوتر.",
      icon: "pencil",
      number: "٠٢",
    },
    {
      name: "مهندس الواجهة الأمامية",
      description: "يبني واجهات متجاوبة باستخدام React 19 وTypeScript مع دعم محلي كامل.",
      icon: "monitor",
      number: "٠٣",
    },
    {
      name: "مهندس الخلفية والبيانات",
      description: "يُنفّذ واجهات API آمنة ومنطق الأعمال ومخطط قاعدة بيانات PostgreSQL.",
      icon: "database",
      number: "٠٤",
    },
    {
      name: "مراجع الجودة المستقل",
      description: "يطابق الشيفرة المنتَجة ونتائج الاختبار مع كل متطلب وافقت عليه.",
      icon: "shield",
      number: "٠٥",
    },
    {
      name: "مصحّح الأخطاء التلقائي",
      description: "عند حدوث أي خطأ في الترجمة أو البناء، يكتشف السبب ويصلح الكود تلقائياً.",
      icon: "hammer",
      number: "٠٦",
    },
  ],
  en: [
    {
      name: "Product Architect",
      description: "Turns a raw idea into clear screens, data models, and structured requirements.",
      icon: "layers",
      number: "01",
    },
    {
      name: "UI/UX Designer",
      description: "Crafts modern responsive layouts, cohesive palettes, and smooth mobile & desktop UX.",
      icon: "pencil",
      number: "02",
    },
    {
      name: "Frontend Engineer",
      description: "Builds responsive interfaces with React 19, TypeScript, and full RTL/LTR support.",
      icon: "monitor",
      number: "03",
    },
    {
      name: "Backend & Data Engineer",
      description: "Implements secure APIs, business logic, and PostgreSQL database schemas.",
      icon: "database",
      number: "04",
    },
    {
      name: "Independent QA Reviewer",
      description: "Verifies generated code and test evidence against every requirement you approved.",
      icon: "shield",
      number: "05",
    },
    {
      name: "Auto-Heal Debugger",
      description: "Diagnoses any compile or build failure at the root and automatically repairs the code.",
      icon: "hammer",
      number: "06",
    },
  ],
};

const FAQS: Record<AppLanguage, { q: string; a: string }[]> = {
  fa: [
    {
      q: "آیا برای ساخت وب‌سایت یا اپلیکیشن به دانش برنامه‌نویسی نیاز دارم؟",
      a: "خیر. کافی است به زبان فارسی بنویسید چه کسب‌وکاری دارید و کاربران شما چه کاری باید انجام دهند. معمار محصول پیش از نوشتن کد، نیازمندی‌ها را به زبان ساده برای تأیید شما آماده می‌کند.",
    },
    {
      q: "مالکیت کد و دیتابیس محصول ساخته‌شده متعلق به چه کسی است؟",
      a: "۱۰۰٪ متعلق به شماست. پس از تسویه، کل سورس‌کد آماده اجرا در قالب بستهٔ ZIP در اختیارتان قرار می‌گیرد و یا می‌توانید آن را روی زیردامنهٔ پلتفرم و سرور اختصاصی منتشر کنید.",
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
  ],
  ar: [
    {
      q: "هل أحتاج إلى خبرة برمجية لبناء موقع ويب أو تطبيق؟",
      a: "لا. يكفي أن تصف مشروعك بلغة بسيطة وما الذي يحتاجه مستخدموك. يُعدّ مهندس المنتج المتطلبات بوضوح لمراجعتك والموافقة عليها قبل كتابة أي شيفرة.",
    },
    {
      q: "لمن تعود ملكية الشيفرة المصدرية وقاعدة البيانات؟",
      a: "ملكيتك ١٠٠٪. بعد التسوية يمكنك تنزيل الشيفرة الكاملة بصيغة ZIP أو نشرها مباشرةً على النطاق الفرعي للمنصة أو على خادمك الخاص (VPS).",
    },
    {
      q: "كيف يمكنني تحقيق الدخل باستخدام هذه المنصة؟",
      a: "يمكن لأصحاب الأعمال إطلاق متاجرهم أو أنظمة الحجز دون تكاليف التطوير المرتفعة، كما يمكن للمستقلين والوكالات تسليم مواقع وتطبيقات أندرويد لعملائهم بسرعة مضاعفة ١٠ مرات.",
    },
    {
      q: "ما الفرق بين حصة المنصة ومفتاح API الشخصي (BYOK)؟",
      a: "بباقات المنصة تحصل فوراً على وصول للنماذج الرائدة. وإذا كان لديك مفتاح API خاص بك (OpenAI أو Anthropic أو Gemini)، يمكنك إضافته في الإعدادات لاستخدامه بلا سقف لحصة المنصة.",
    },
    {
      q: "كيف يتم إنشاء ملف تثبيت أندرويد (APK)؟",
      a: "بعد توليد شيفرة التطبيق ورفعها أو بنائها سحابياً، يقوم خط البناء التلقائي بتجميع ملف APK قياسي وتوفير رابط التنزيل المباشر داخل مساحة عمل مشروعك.",
    },
  ],
  en: [
    {
      q: "Do I need coding knowledge to build a website or mobile app?",
      a: "No. Simply describe your business and what users need to do in plain language. Our Product Architect drafts a clear, human-readable spec for your approval before any code is written.",
    },
    {
      q: "Who owns the generated source code and database?",
      a: "100% yours. After settlement, download the full runnable codebase as a ZIP archive or publish directly to your managed platform subdomain or private VPS.",
    },
    {
      q: "How can I monetize products built on Idea2App?",
      a: "Business owners can launch online stores, booking portals, or internal tools without expensive outsourcing, while freelancers and agencies can deliver client websites and Android apps 10x faster.",
    },
    {
      q: "What is the difference between platform quota and personal API keys (BYOK)?",
      a: "Paid plans give you instant access to flagship AI models. If you already have your own OpenAI, Anthropic, or Gemini API key, add it in Settings to build without platform token caps.",
    },
    {
      q: "How is the Android install file (APK) generated?",
      a: "Once your app code is ready, our managed cloud builder or GitHub Actions pipeline compiles a standard Android APK and gives you a direct download link right inside your project workspace.",
    },
  ],
};

const HOW_STEPS: Record<AppLanguage, { number: string; icon: IconName; title: string; text: string }[]> = {
  fa: [
    {
      number: "۰۱",
      icon: "pencil",
      title: "ایده یا الگوی آماده را انتخاب کنید",
      text: "به زبان ساده بنویسید چه محصولی می‌خواهید بسازید یا یکی از الگوهای آمادهٔ فروشگاهی، نوبت‌دهی و خدماتی را برگزینید.",
    },
    {
      number: "۰۲",
      icon: "sparkles",
      title: "مشخصات محصول را بازبینی و تأیید کنید",
      text: "معمار هوش مصنوعی صفحات، امکانات و مدل داده را پیشنهاد می‌دهد؛ آن را ویرایش یا تأیید کنید تا کدنویسی موازی آغاز شود.",
    },
    {
      number: "۰۳",
      icon: "rocket",
      title: "پیش‌نمایش ببینید، ZIP یا APK بگیرید و منتشر کنید",
      text: "محصول را زنده بررسی کنید، پس از تسویه بستهٔ کامل ZIP را دریافت کنید، روی زیردامنهٔ پلتفرم مستقر کنید یا فایل نصب APK اندروید بسازید.",
    },
  ],
  ar: [
    {
      number: "٠١",
      icon: "pencil",
      title: "اكتب فكرتك أو اختر قالباً جاهزاً",
      text: "صف بلغة بسيطة ما تريد بناءه أو اختر من القوالب الجاهزة للمتاجر والحجوزات والخدمات.",
    },
    {
      number: "٠٢",
      icon: "sparkles",
      title: "راجع مواصفات المنتج واعتمدها",
      text: "يقترح مهندس الذكاء الاصطناعي الصفحات والمزايا ونموذج البيانات؛ عدّلها أو اعتمدها ليبدأ البناء المتوازي فوراً.",
    },
    {
      number: "٠٣",
      icon: "rocket",
      title: "عاين منتجك، حمّل ملف APK وانشره",
      text: "جرّب المنتج مباشرة، حمّل حزمة ZIP الكاملة بعد التسوية أو انشره على النطاق الفرعي للمنصة، واصنع ملف APK لأندرويد.",
    },
  ],
  en: [
    {
      number: "01",
      icon: "pencil",
      title: "Describe your idea or pick a blueprint",
      text: "Write in plain language what you want to build, or select a ready-made blueprint for e-commerce, booking, or ops.",
    },
    {
      number: "02",
      icon: "sparkles",
      title: "Review & approve the product spec",
      text: "Our AI architect proposes screens, features, and data models; edit or approve it to kick off parallel engineering.",
    },
    {
      number: "03",
      icon: "rocket",
      title: "Preview live, export ZIP/APK & ship",
      text: "Test your app live, download the full ZIP archive after settlement, publish on a managed subdomain, or compile an Android APK.",
    },
  ],
};

export default async function LandingPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; detail?: string; remix?: string }>;
}) {
  const [user, lang] = await Promise.all([
    getCurrentUser().catch(() => null),
    getServerLanguage(),
  ]);
  if (user) redirect("/dashboard");

  const { error, detail, remix } = await searchParams;
  const isEn = lang === "en";
  const arrowForward: IconName = isEn ? "arrow-right" : "arrow-left";
  const errorsMap = ERRORS[lang];
  const specialists = SPECIALISTS[lang];
  const faqs = FAQS[lang];
  const howSteps = HOW_STEPS[lang];

  return (
    <div className="landing-page">
      <PublicHeader />
      <main id="main-content">
        {/* Hero */}
        <section className="landing-hero landing-hero-ambient animate-fade-up page-container">
          <div className="hero-announcement">
            <span className="status-dot" />
            <span>
              {pickLang(
                lang,
                "استودیوی هوشمند فارسی ساخت وب‌سایت و اپ اندروید · سریع، کم‌هزینه و آماده انتشار",
                "استوديو ذكاء اصطناعي لبناء المواقع وتطبيقات أندرويد · سريع، اقتصادي وجاهز للنشر",
                "AI Studio for Websites, Web Apps & Android APKs · Fast, affordable & ship-ready",
              )}
            </span>
            <Icon name="sparkles" size={14} />
          </div>
          <h1>
            {pickLang(
              lang,
              <>
                ایدهٔ خود را در چند دقیقه به
                <br />
                <span className="hero-accent">محصول واقعی و درآمدزا</span> تبدیل کنید.
              </>,
              <>
                حوّل فكرتك خلال دقائق إلى
                <br />
                <span className="hero-accent">منتج حقيقي ومُربح</span> جاهز للإطلاق.
              </>,
              <>
                Turn your idea in minutes into a
                <br />
                <span className="hero-accent">real, revenue-ready product</span>.
              </>,
            )}
          </h1>
          <p className="hero-description">
            {pickLang(
              lang,
              <>
                از فروشگاه آنلاین و سامانه نوبت‌دهی تا اپلیکیشن اندروید (APK)؛
                <br className="hidden sm:block" /> بدون نیاز به کدنویسی، با تقویم شمسی، مالکیت کامل سورس‌کد (ZIP) و استقرار روی زیردامنه.
              </>,
              <>
                من المتاجر الإلكترونية وأنظمة الحجز إلى تطبيقات أندرويد (APK)؛
                <br className="hidden sm:block" /> بدون برمجة، بدعم كامل للعربية وRTL، مع تنزيل ZIP الكامل والاستضافة على نطاق فرعي.
              </>,
              <>
                From online stores and booking portals to installable Android APKs —
                <br className="hidden sm:block" /> no coding required, with full RTL/LTR support, ZIP export, and managed subdomain hosting.
              </>,
            )}
          </p>
          <IdeaStarter focusLogin={Boolean((error && errorsMap[error]) || remix)} />
          <div className="hero-assurances">
            <span>
              <Icon name="check" size={14} />
              {pickLang(lang, "شروع رایگان در کمتر از ۱ دقیقه", "ابدأ مجاناً في أقل من دقيقة", "Start free in under 1 minute")}
            </span>
            <span>
              <Icon name="smartphone" size={14} />
              {pickLang(lang, "خروجی وب‌سایت + فایل APK اندروید", "مخرجات موقع ويب + ملف APK لأندرويد", "Website + Android APK output")}
            </span>
            <span>
              <Icon name="download" size={14} />
              {pickLang(lang, "دریافت ZIP و استقرار زیردامنه", "تصدير ZIP واستضافة نطاق فرعي", "ZIP export & subdomain hosting")}
            </span>
            <span>
              <Icon name="credit-card" size={14} />
              {pickLang(lang, "پرداخت تومانی یا کلید شخصی (BYOK)", "دفع مرن أو مفتاح API شخصي (BYOK)", "Flexible plans or BYOK API keys")}
            </span>
          </div>
          <div className="mt-5 flex justify-center">
            <Link
              href="/showcase"
              className="btn-secondary btn-sm inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold"
            >
              <Icon name="sparkles" size={14} className="text-primary" />
              {pickLang(
                lang,
                "مشاهدهٔ گالری نمونه‌کارهای زنده و «شبیه این بساز»",
                "تصفّح معرض النماذج الحيّة و«ابنِ مثله بنقرة»",
                "Explore Live Showcase & 1-Click Remix",
              )}
              <Icon name={arrowForward} size={14} />
            </Link>
          </div>
        </section>

        {/* Visual AI Studio Showcase */}
        <section
          className="page-container mb-8"
          aria-label={pickLang(lang, "نمای بصری استودیوی هوشمند", "معاينة مرئية للاستوديو الذكي", "Visual AI Studio preview")}
        >
          <div className="ai-visual-frame group">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/hero-studio.jpg"
              alt={pickLang(
                lang,
                "محیط استودیوی هوشمند ساخت وب‌سایت، وب‌اپلیکیشن و اپلیکیشن موبایل با هوش مصنوعی",
                "بيئة الاستوديو الذكي لبناء المواقع وتطبيقات الويب والموبايل بالذكاء الاصطناعي",
                "AI Studio environment for building websites, web apps, and mobile apps",
              )}
              className="aspect-[21/9] w-full object-cover opacity-90 sm:aspect-[24/9]"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0b1612] via-[#0b1612]/35 to-transparent" />
            <div className="ai-aurora-orb pointer-events-none absolute -top-16 end-10 size-56 rounded-full bg-emerald-400/20 blur-3xl" />

            <div className="ai-glass-pill ai-float absolute start-4 top-4 hidden items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold sm:inline-flex">
              <span className="ai-pulse-ring size-2 rounded-full bg-emerald-400" />
              <span>
                {pickLang(
                  lang,
                  "موتور ایجنتیک زنده · ۶ متخصص همزمان",
                  "محرك وكلاء حيّ · ٦ مختصين بالتوازي",
                  "Live Agentic Engine · 6 Parallel Specialists",
                )}
              </span>
            </div>

            <div className="ai-glass-pill ai-float-slow absolute end-4 top-4 hidden items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold md:inline-flex">
              <Icon name="smartphone" size={14} className="text-emerald-300" />
              <span>
                {pickLang(
                  lang,
                  "وب‌سایت + وب‌اپلیکیشن + Android APK",
                  "موقع ويب + تطبيق ويب + Android APK",
                  "Website + Web App + Android APK",
                )}
              </span>
            </div>

            <div className="absolute inset-x-0 bottom-0 flex flex-col gap-2 p-5 sm:flex-row sm:items-end sm:justify-between sm:p-7">
              <div className="max-w-xl">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-emerald-300">
                  <Icon name="sparkles" size={13} />
                  {pickLang(
                    lang,
                    "طراحی هوشمند، پیش‌نمایش آنی، تحویل آماده بازار",
                    "تصميم ذكي، معاينة فورية، وتسليم جاهز للسوق",
                    "Smart design, instant preview, production-ready delivery",
                  )}
                </span>
                <p className="mt-1 text-base font-black text-white sm:text-xl">
                  {pickLang(
                    lang,
                    "از یک جمله فارسی تا محصول کامل و قابل انتشار در چند دقیقه",
                    "من جملة واحدة إلى منتج متكامل جاهز للنشر خلال دقائق",
                    "From a single prompt to a complete, deployable product in minutes",
                  )}
                </p>
              </div>
              <a href="#login" className="btn-primary btn-sm self-start sm:self-auto">
                {pickLang(lang, "تجربه رایگان استودیو", "جرّب الاستوديو مجاناً", "Try Studio Free")}
                <Icon name={arrowForward} size={14} />
              </a>
            </div>
          </div>
        </section>

        {/* Interactive Multi-Product Showcase */}
        <section
          className="page-container showcase-section"
          aria-label={pickLang(lang, "نمونهٔ فضای کاری", "نموذج مساحة العمل", "Interactive workspace sample")}
        >
          <ProductPreview />
        </section>

        {/* Tech Ecosystem Strip */}
        <section
          className="tool-strip page-container"
          aria-label={pickLang(lang, "فناوری‌های پشتیبانی‌شده", "التقنيات المدعومة", "Supported technologies")}
        >
          <p>
            {pickLang(
              lang,
              "مجهز به قوی‌ترین مدل‌های هوش مصنوعی و زیرساخت استاندارد جهانی",
              "مدعوم بأقوى نماذج الذكاء الاصطناعي وبنية تحتية عالمية قياسية",
              "Powered by frontier AI models and standard cloud infrastructure",
            )}
          </p>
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
              <span className="eyebrow">
                {pickLang(lang, "آماده برای بازار واقعی", "جاهز للسوق الحقيقي", "BUILT FOR REAL MARKETS")}
              </span>
              <h2>
                {pickLang(
                  lang,
                  <>
                    محصولاتی بساز که
                    <br />
                    مستقیم ارزش و درآمد خلق می‌کنند.
                  </>,
                  <>
                    ابنِ منتجات
                    <br />
                    تولّد قيمة ودخلاً مباشراً.
                  </>,
                  <>
                    Build products that
                    <br />
                    create direct value & revenue.
                  </>,
                )}
              </h2>
            </div>
            <p>
              {pickLang(
                lang,
                <>
                  برای کسب‌وکار خودت بساز یا به عنوان توسعه‌دهنده و آژانس،
                  <br />
                  سفارش مشتریان را در کسری از زمان و هزینه تحویل بده.
                </>,
                <>
                  ابنِ لمشروعك الخاص أو بصفتك مطوّراً ووكالة رقمية،
                  <br />
                  وسلّم طلبات عملائك في جزء بسيط من الوقت والتكلفة.
                </>,
                <>
                  Ship for your own business, or as a freelancer and agency,
                  <br />
                  deliver client projects in a fraction of the time and cost.
                </>,
              )}
            </p>
          </div>
          <SolutionsGrid />
        </section>

        {/* Value Proposition Comparison */}
        <section
          className="page-container py-10"
          aria-label={pickLang(lang, "مقایسه روش‌های ساخت", "مقارنة طرق البناء", "Development approach comparison")}
        >
          <div className="rounded-3xl border border-primary-line bg-surface p-6 shadow-card sm:p-10">
            <div className="mb-8 max-w-2xl">
              <span className="eyebrow">
                {pickLang(lang, "مزیت رقابتی IdeaApp", "الميزة التنافسية لمنصة IdeaApp", "THE IDEAAPP ADVANTAGE")}
              </span>
              <h2 className="mt-2 text-2xl font-black text-fg sm:text-3xl">
                {pickLang(
                  lang,
                  "چرا کسب‌وکارها و سازندگان حرفه‌ای IdeaApp را انتخاب می‌کنند؟",
                  "لماذا تختار الأعمال والمطوّرون المحترفون منصة IdeaApp؟",
                  "Why businesses and professional builders choose IdeaApp",
                )}
              </h2>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              <div className="rounded-2xl border border-line bg-surface-2 p-5">
                <div className="text-xs font-bold text-muted">
                  {pickLang(lang, "برون‌سپاری سنتی", "التطوير التقليدي بالاستعانة الخارجية", "Traditional Outsourcing")}
                </div>
                <div className="mt-2 text-lg font-extrabold text-fg">
                  {pickLang(lang, "۲ تا ۴ ماه زمان و هزینهٔ سنگین", "٢ إلى ٤ أشهر وتكلفة مرتفعة", "2–4 months & heavy upfront cost")}
                </div>
                <ul className="mt-4 space-y-2 text-xs leading-6 text-muted">
                  <li>
                    {pickLang(
                      lang,
                      "• ده‌ها میلیون تومان هزینهٔ اولیه برای نسخهٔ آزمایشی",
                      "• تكاليف أولية باهظة لمجرد إطلاق نسخة تجريبية",
                      "• Thousands of dollars upfront just to reach an MVP",
                    )}
                  </li>
                  <li>
                    {pickLang(
                      lang,
                      "• وابستگی کامل برای هر تغییر کوچک در فرم‌ها یا صفحات",
                      "• اعتماد كامل على المبرمجين لأبسط تعديل في الصفحات",
                      "• Ongoing dependency for every minor page or form change",
                    )}
                  </li>
                  <li>
                    {pickLang(
                      lang,
                      "• ریسک تأخیر و ناهماهنگی بین طراح و برنامه‌نویس",
                      "• مخاطر التأخير وعدم التناسق بين المصمّم والمطوّر",
                      "• Risk of delays and misalignment between design & engineering",
                    )}
                  </li>
                </ul>
              </div>

              <div className="rounded-2xl border border-line bg-surface-2 p-5">
                <div className="text-xs font-bold text-muted">
                  {pickLang(lang, "ابزارهای خارجی No-Code", "أدوات No-Code المغلقة", "Locked-in No-Code Tools")}
                </div>
                <div className="mt-2 text-lg font-extrabold text-fg">
                  {pickLang(lang, "چالش پرداخت ارزی و زبان فارسی", "تقييد المنصة وضعف دعم RTL", "Platform lock-in & weak RTL support")}
                </div>
                <ul className="mt-4 space-y-2 text-xs leading-6 text-muted">
                  <li>
                    {pickLang(
                      lang,
                      "• نیاز به کارت بین‌المللی و تحریم IP کاربران ایرانی",
                      "• اشتراكات شهرية مرتفعة وقيود على وسائل الدفع المحلية",
                      "• Expensive recurring subscriptions with strict platform limits",
                    )}
                  </li>
                  <li>
                    {pickLang(
                      lang,
                      "• بهره‌وری پایین در چیدمان راست‌به‌چپ، فونت وزیر و تقویم شمسی",
                      "• دعم ضعيف للتخطيط من اليمين لليسار والخطوط العربية",
                      "• Poor native RTL layouts, regional calendars, and typography",
                    )}
                  </li>
                  <li>
                    {pickLang(
                      lang,
                      "• قفل‌شدن محصول روی سرورهای بسته بدون خروجی مستقیم APK",
                      "• احتجاز المنتج على خوادم مغلقة دون تصدير مباشر لملف APK",
                      "• Closed proprietary hosting with no clean code or APK export",
                    )}
                  </li>
                </ul>
              </div>

              <div className="rounded-2xl border-2 border-primary bg-primary-soft/40 p-5">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-0.5 text-[11px] font-bold text-primary-fg">
                  <Icon name="sparkles" size={12} />
                  {pickLang(lang, "پلتفرم IdeaApp AI", "منصة IdeaApp AI", "IdeaApp AI Platform")}
                </div>
                <div className="mt-2 text-lg font-black text-fg">
                  {pickLang(
                    lang,
                    "نسخهٔ اول در چند دقیقه، مالکیت کامل",
                    "النسخة الأولى خلال دقائق بملكية كاملة",
                    "First version in minutes, full ownership",
                  )}
                </div>
                <ul className="mt-4 space-y-2 text-xs leading-6 text-fg-2">
                  <li className="flex items-start gap-1.5">
                    <Icon name="check" size={14} className="mt-1 text-success-fg" />
                    <span>
                      {pickLang(
                        lang,
                        "طراحی بومی فارسی (RTL)، تقویم شمسی و مبالغ تومانی به صورت پیش‌فرض",
                        "تصميم أصلي يدعم العربية وRTL والتنسيقات المحلية افتراضياً",
                        "First-class RTL & LTR UI, localized formatting, and responsive polish",
                      )}
                    </span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <Icon name="check" size={14} className="mt-1 text-success-fg" />
                    <span>
                      {pickLang(
                        lang,
                        "تحویل سورس‌کد استاندارد React + TypeScript + PostgreSQL در GitHub",
                        "تسليم شيفرة قياسية React + TypeScript + PostgreSQL على GitHub",
                        "Clean React + TypeScript + PostgreSQL source code in your GitHub",
                      )}
                    </span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <Icon name="check" size={14} className="mt-1 text-success-fg" />
                    <span>
                      {pickLang(
                        lang,
                        "پرداخت آسان تومانی، کنترل شفاف بودجه و پشتیبانی از کلید شخصی",
                        "دفع مرن وشفاف مع دعم كامل لمفاتيح API الشخصية (BYOK)",
                        "Transparent pricing, cloud APK builds, and personal API key (BYOK) support",
                      )}
                    </span>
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
              <span className="eyebrow">
                {pickLang(lang, "از فکر تا محصول", "من الفكرة إلى المنتج", "FROM IDEA TO PRODUCT")}
              </span>
              <h2>
                {pickLang(
                  lang,
                  <>
                    مسیر ساخت،
                    <br />
                    روشن‌تر از همیشه.
                  </>,
                  <>
                    مسار البناء،
                    <br />
                    أوضح من أي وقت مضى.
                  </>,
                  <>
                    A build workflow,
                    <br />
                    clearer than ever.
                  </>,
                )}
              </h2>
            </div>
            <p>
              {pickLang(
                lang,
                <>
                  تو تصمیم‌های مهم کسب‌وکارت را می‌گیری.
                  <br />
                  تیم تخصصی هوش مصنوعی، طراحی و مهندسی نرم‌افزار را پیش می‌برد.
                </>,
                <>
                  أنت تتخذ قرارات عملك المهمة.
                  <br />
                  وفريق الذكاء الاصطناعي المتخصّص يتولى التصميم والهندسة البرمجية.
                </>,
                <>
                  You make the key product decisions.
                  <br />
                  Our specialized AI team handles design, coding, and verification.
                </>,
              )}
            </p>
          </div>
          <div className="how-grid">
            {howSteps.map((step) => (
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
                <span className="eyebrow">
                  {pickLang(
                    lang,
                    "تخصص‌های متفاوت، یک هدف مشترک",
                    "تخصصات متعددة، هدف واحد",
                    "SIX SPECIALISTS, ONE SHARED GOAL",
                  )}
                </span>
                <h2>
                  {pickLang(
                    lang,
                    <>
                      پشت هر محصول موفق،
                      <br />
                      یک تیم مهندسی کامل ایستاده.
                    </>,
                    <>
                      خلف كل منتج ناجح،
                      <br />
                      فريق هندسي متكامل يعمل لأجلك.
                    </>,
                    <>
                      Behind every great product,
                      <br />
                      stands a complete engineering team.
                    </>,
                  )}
                </h2>
              </div>
              <p>
                {pickLang(
                  lang,
                  <>
                    به‌جای یک پرامپت تک‌مرحله‌ای شکننده، ۶ ایجنت تخصصی
                    <br />
                    معماری، طراحی، کدنویسی، تست و رفع خطا را مرحله‌به‌مرحله انجام می‌دهند.
                  </>,
                  <>
                    بدلاً من أمر واحد هشّ، يتعاون ٦ وكلاء متخصصين
                    <br />
                    على المعمارية والتصميم والبرمجة والاختبار وإصلاح الأخطاء خطوة بخطوة.
                  </>,
                  <>
                    Instead of a brittle single prompt, 6 specialized AI agents
                    <br />
                    handle architecture, design, coding, QA review, and auto-healing step by step.
                  </>,
                )}
              </p>
            </div>
            {/* Animated 6-Agent Constellation Visual */}
            <div className="ai-visual-frame mb-8">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/agent-network.jpg"
                alt={pickLang(
                  lang,
                  "شبکه هماهنگ ۶ ایجنت متخصص هوش مصنوعی برای معماری، طراحی، کدنویسی و تست",
                  "شبكة متناسقة من ٦ وكلاء ذكاء اصطناعي للمعمارية والتصميم والبرمجة والاختبار",
                  "Coordinated network of 6 specialized AI agents for architecture, design, coding, and testing",
                )}
                className="aspect-[21/8] w-full object-cover opacity-90"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0b1612] via-[#0b1612]/25 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-3 p-4 sm:p-6">
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-white">
                  <span className="ai-glass-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1">
                    <span className="ai-pulse-ring size-2 rounded-full bg-emerald-400" />
                    {pickLang(lang, "معمار محصول", "مهندس المنتج", "Product Architect")}
                  </span>
                  <span className="text-emerald-300">{isEn ? "→" : "←"}</span>
                  <span className="ai-glass-pill rounded-full px-3 py-1">
                    {pickLang(lang, "طراح UI/UX", "مصمّم UI/UX", "UI/UX Designer")}
                  </span>
                  <span className="text-emerald-300">{isEn ? "→" : "←"}</span>
                  <span className="ai-glass-pill rounded-full px-3 py-1">
                    {pickLang(lang, "فرانت‌اند و بک‌اند موازی", "الواجهة والخلفية بالتوازي", "Parallel Frontend & Backend")}
                  </span>
                  <span className="text-emerald-300">{isEn ? "→" : "←"}</span>
                  <span className="ai-glass-pill rounded-full px-3 py-1">
                    {pickLang(lang, "ارزیاب کیفیت و رفع خطا", "مراجعة الجودة وإصلاح الأخطاء", "QA Reviewer & Auto-Fix")}
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-emerald-200/90">
                  {pickLang(
                    lang,
                    "هماهنگی خودکار با مدل‌های اختصاصی برای هر نقش",
                    "تنسيق تلقائي بنماذج مخصّصة لكل دور هندسي",
                    "Automatic orchestration with dedicated models for every role",
                  )}
                </span>
              </div>
            </div>

            <div className="specialist-grid">
              {specialists.map((agent) => (
                <article key={agent.number} className="specialist-card">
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
              <span className="eyebrow">
                {pickLang(lang, "مالکیت کامل و خروجی چندپلتفرمی", "ملكية كاملة ومخرجات متعددة المنصات", "FULL OWNERSHIP & MULTI-PLATFORM")}
              </span>
              <h2 className="mt-2 text-2xl font-black leading-tight text-fg sm:text-3xl">
                {pickLang(
                  lang,
                  <>
                    ایده مال توست.
                    <br />
                    کد، زیرساخت و درآمدش هم همین‌طور.
                  </>,
                  <>
                    الفكرة ملكك.
                    <br />
                    والشيفرة والبنية التحتية والعائد كذلك.
                  </>,
                  <>
                    The idea is yours.
                    <br />
                    So are the code, infrastructure & revenue.
                  </>,
                )}
              </h2>
              <p className="mt-3 text-sm leading-7 text-fg-2">
                {pickLang(
                  lang,
                  "محصول ساخته‌شده روی وب، تبلت و گوشی اندروید (APK) آمادهٔ اجراست. با طرح رایگان شروع کنید و هر زمان به مدل‌های پرچم‌دار و ظرفیت بالاتر نیاز داشتید، بدون تمدید خودکار اشتراک خود را ارتقا دهید.",
                  "منتجك جاهز للعمل على الويب والأجهزة اللوحية وهواتف أندرويد (APK). ابدأ بالباقة المجانية، ومتى احتجت إلى النماذج الرائدة وسعة أكبر لمشاريعك التجارية، رقّ باقتك بدون تجديد تلقائي.",
                  "Your generated product runs cleanly on web, tablet, and Android (APK). Start on the free plan and upgrade anytime you need flagship models and higher capacity — with no automatic recurring renewals.",
                )}
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-4">
                <Link href="/pricing" className="btn-primary">
                  {pickLang(lang, "مشاهده طرح‌ها و تعرفه‌ها", "عرض الباقات والأسعار", "View Plans & Pricing")}
                  <Icon name={arrowForward} size={16} />
                </Link>
                <Link href="/guides" className="text-link">
                  {pickLang(lang, "راهنمای گام‌به‌گام ساخت و انتشار", "الدليل المصوّر للبناء والنشر", "Step-by-step build & deploy guides")}
                  <Icon name={arrowForward} size={16} />
                </Link>
              </div>
            </div>

            <div className="ai-visual-frame">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/multi-device-studio.jpg"
                alt={pickLang(
                  lang,
                  "نمایش خروجی همزمان وب‌سایت، وب‌اپلیکیشن و اپلیکیشن اندروید روی لپ‌تاپ، تبلت و موبایل",
                  "عرض متزامن لموقع الويب وتطبيق الويب وتطبيق أندرويد على اللابتوب والجهاز اللوحي والهاتف",
                  "Simultaneous output of website, web app, and Android app across laptop, tablet, and mobile",
                )}
                className="aspect-video w-full object-cover"
              />
              <div className="ai-glass-pill ai-float absolute bottom-3 start-3 inline-flex items-center gap-2 rounded-full px-3 py-1 text-[11px] font-bold">
                <Icon name="download" size={13} className="text-emerald-300" />
                <span>
                  {pickLang(
                    lang,
                    "دریافت بسته کامل ZIP + استقرار زیردامنه + APK",
                    "تصدير ZIP كامل + نطاق فرعي + APK",
                    "Full ZIP export + managed subdomain + APK",
                  )}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Conversion FAQ */}
        <section id="faq" className="page-container py-14">
          <div className="mx-auto max-w-3xl">
            <div className="text-center">
              <span className="eyebrow">
                {pickLang(lang, "پاسخ به پرسش‌های پرتکرار", "إجابات الأسئلة الشائعة", "FREQUENTLY ASKED QUESTIONS")}
              </span>
              <h2 className="mt-2 text-2xl font-black text-fg sm:text-3xl">
                {pickLang(
                  lang,
                  "هر آنچه پیش از شروع باید بدانید",
                  "كل ما تحتاج معرفته قبل البدء",
                  "Everything you need to know before starting",
                )}
              </h2>
            </div>
            <div className="mt-8 space-y-3">
              {faqs.map((item) => (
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
            <span className="eyebrow">
              {pickLang(lang, "شروع رایگان و فوری", "بداية مجانية وفورية", "FREE & INSTANT START")}
            </span>
            <h2>
              {pickLang(
                lang,
                <>
                  برای ساخت محصول خود
                  <br />
                  آماده‌اید؟
                </>,
                <>
                  هل أنت مستعد
                  <br />
                  لبناء منتجك؟
                </>,
                <>
                  Ready to build
                  <br />
                  your product?
                </>,
              )}
            </h2>
            <p>
              {pickLang(
                lang,
                <>
                  با ایمیل، گوگل یا گیت‌هاب وارد شوید و اولین پروژهٔ خود را آغاز کنید.
                  <br />
                  ایده‌ای که در بالا انتخاب کرده‌اید در مرورگر ذخیره شده و آمادهٔ ساخت است.
                </>,
                <>
                  سجّل دخولك بالبريد أو Google أو GitHub وابدأ مشروعك الأول فوراً.
                  <br />
                  الفكرة التي اخترتها أعلاه محفوظة في متصفحك وجاهزة للبناء.
                </>,
                <>
                  Sign in with email, Google, or GitHub to start your first project.
                  <br />
                  The idea you wrote above is saved in your browser and ready to build.
                </>,
              )}
            </p>
            <div className="login-promise">
              <Icon name="shield" size={20} />
              <span>
                {pickLang(lang, "کنترل کامل هزینه و مدل.", "تحكّم كامل بالتكلفة والنماذج.", "Full control over cost & models.")}
                <small>
                  {pickLang(
                    lang,
                    "با اعتبار پلتفرم یا کلید API شخصی خودت بساز.",
                    "ابنِ باستخدام حصة المنصة أو مفتاح API الخاص بك.",
                    "Build with platform quota or your own personal API key.",
                  )}
                </small>
              </span>
            </div>
          </div>
          <div className="login-form-wrap">
            {remix && (
              <div role="status" className="alert alert-info mb-4 text-xs">
                <Icon name="sparkles" className="mt-0.5 shrink-0" size={16} />
                <span>
                  {pickLang(
                    lang,
                    "نمونه‌کار انتخاب‌شده آمادهٔ ریمیکس است — وارد شوید تا نسخهٔ اختصاصی خودتان را در چند ثانیه بسازید.",
                    "النموذج المختار جاهز للاستنساخ — سجّل الدخول لإنشاء نسختك الخاصة في ثوانٍ.",
                    "Your selected showcase is ready to remix — sign in to clone your own customizable copy in seconds.",
                  )}
                </span>
              </div>
            )}
            {error && errorsMap[error] && (
              <div role="alert" className="alert alert-danger mb-4">
                <Icon name="alert-circle" className="mt-1" />
                <span>
                  {errorsMap[error]}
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
            <p>
              {pickLang(
                lang,
                "استودیوی هوشمند تبدیل ایده به وب‌سایت و اپلیکیشن‌های آمادهٔ بازار.",
                "استوديو ذكاء اصطناعي لتحويل الأفكار إلى مواقع وتطبيقات جاهزة للسوق.",
                "AI Studio turning ideas into production-ready websites and mobile apps.",
              )}
            </p>
            <nav aria-label={pickLang(lang, "پاورقی", "التذييل", "Footer")}>
              <Link href="/showcase">{pickLang(lang, "گالری نمونه‌کارها", "معرض النماذج", "Showcase")}</Link>
              <a href="#solutions">{pickLang(lang, "الگوهای آماده", "القوالب الجاهزة", "Blueprints")}</a>
              <Link href="/pricing">{pickLang(lang, "طرح‌ها و قیمت‌ها", "الباقات والأسعار", "Pricing")}</Link>
              <Link href="/guides">{pickLang(lang, "راهنما", "الأدلة", "Guides")}</Link>
              <a href="#login">{pickLang(lang, "شروع ساخت", "ابدأ البناء", "Start Building")}</a>
            </nav>
          </div>
          <div className="footer-bottom">
            <span>
              {pickLang(
                lang,
                "ساخته‌شده برای کارآفرینان، کسب‌وکارها و توسعه‌دهندگان فارسی‌زبان.",
                "صُمِّم لروّاد الأعمال والشركات والمطوّرين.",
                "Built for entrepreneurs, businesses, and fast-moving builders.",
              )}
            </span>
            <span dir="ltr">Idea2App AI — Build, Ship & Monetize.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
