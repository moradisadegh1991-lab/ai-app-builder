import { buildTemplateBaseFiles } from "./shared";
import type { PersianStarterTemplate } from "./types";

const APP_TSX = `import { useState } from "react";
import { formatShamsiDate, isValidIranMobile } from "./utils/persian";

const HIGHLIGHTS = [
  { metric: "۴٬۸۰۰+", label: "دانش‌آموخته فعال در بازار کار" },
  { metric: "۹۴٪", label: "رضایت از کیفیت مشاوره و پشتیبانی" },
  { metric: "۱۲ هفته", label: "مسیر عملی پروژه‌محور تا استخدام" },
];

const FAQS = [
  {
    q: "آیا پیش‌نیاز تخصصی برای شروع دوره لازم است؟",
    a: "خیر، سرفصل‌ها از سطح پایه طراحی شده‌اند و در جلسه مشاوره رایگان مسیر دقیق متناسب با سطح شما مشخص می‌شود.",
  },
  {
    q: "زمان تماس مشاوران پس از ثبت فرم چقدر است؟",
    a: "کارشناسان آموزش در روزهای کاری حداکثر ظرف ۲ ساعت با شماره ثبت‌شده تماس می‌گیرند.",
  },
];

export default function App() {
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [interest, setInterest] = useState("دوره جامع طراحی محصول دیجیتال");
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<string | null>(null);

  function handleLeadSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitted(null);

    if (name.trim().length < 3) {
      setError("لطفاً نام و نام خانوادگی خود را وارد کنید.");
      return;
    }
    if (!isValidIranMobile(mobile)) {
      setError("شماره موبایل معتبر نیست (مثال: ۰۹۱۲۳۴۵۶۷۸۹).");
      return;
    }

    setSubmitted(
      \`درخواست مشاوره شما برای «\${interest}» در تاریخ \${formatShamsiDate(new Date())} ثبت شد. کارشناسان ما به‌زودی با شماره \${mobile} تماس می‌گیرند.\`,
    );
    setName("");
    setMobile("");
  }

  return (
    <div dir="rtl" className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-white/10 bg-slate-950/90">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <span className="text-base font-extrabold text-white">آکادمی تخصصی پارس‌تک</span>
          <a
            href="#lead-form"
            className="rounded-full bg-indigo-500 px-4 py-2 text-xs font-bold text-white transition hover:bg-indigo-400"
          >
            دریافت مشاوره رایگان
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-14 px-4 py-10">
        <section className="grid items-center gap-8 lg:grid-cols-12">
          <div className="space-y-5 text-start lg:col-span-7">
            <span className="inline-block rounded-full border border-indigo-400/30 bg-indigo-500/15 px-3 py-1 text-xs font-semibold text-indigo-200">
              ثبت‌نام دوره بهاره با ظرفیت محدود
            </span>
            <h1 className="text-3xl font-extrabold leading-tight text-white sm:text-4xl">
              مسیر حرفه‌ای ورود به بازار کار دیجیتال با منتورینگ اختصاصی
            </h1>
            <p className="text-sm leading-8 text-slate-300">
              اگر قصد دارید مهارت کاربردی بیاموزید و در پروژه‌های واقعی رزومه بسازید، فرم مشاوره رایگان را تکمیل کنید تا نقشه راه اختصاصی برای شما ارسال شود.
            </p>
            <div className="grid gap-3 pt-2 sm:grid-cols-3">
              {HIGHLIGHTS.map((item) => (
                <div key={item.label} className="rounded-2xl border border-white/10 bg-slate-900/80 p-4">
                  <p className="text-xl font-extrabold text-indigo-300">{item.metric}</p>
                  <p className="mt-1 text-xs text-slate-400">{item.label}</p>
                </div>
              ))}
            </div>
          </div>

          <div id="lead-form" className="rounded-3xl border border-indigo-400/25 bg-slate-900/90 p-6 text-start lg:col-span-5">
            <h2 className="text-lg font-extrabold text-white">درخواست مشاوره رایگان</h2>
            <p className="mt-1 text-xs text-slate-400">شماره تماس خود را وارد کنید تا فایل سرفصل‌ها و شرایط اقساطی ارسال شود.</p>

            <form onSubmit={handleLeadSubmit} className="mt-5 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs text-slate-300">نام و نام خانوادگی</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="مثلاً سهراب محمدی"
                  className="w-full rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">شماره موبایل</label>
                <input
                  type="tel"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="۰۹۱۲۳۴۵۶۷۸۹"
                  className="w-full rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-300">موضوع موردعلاقه</label>
                <select
                  value={interest}
                  onChange={(e) => setInterest(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
                >
                  <option value="دوره جامع طراحی محصول دیجیتال">دوره جامع طراحی محصول دیجیتال</option>
                  <option value="بوت‌کمپ برنامه‌نویسی وب">بوت‌کمپ برنامه‌نویسی وب</option>
                  <option value="مشاوره سرمایه‌گذاری و خرید ملک">مشاوره سرمایه‌گذاری و خرید ملک</option>
                </select>
              </div>

              {error ? (
                <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</p>
              ) : null}
              {submitted ? (
                <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs leading-6 text-emerald-200">
                  {submitted}
                </p>
              ) : null}

              <button
                type="submit"
                className="w-full rounded-xl bg-indigo-500 px-4 py-3 text-sm font-extrabold text-white transition hover:bg-indigo-400"
              >
                ثبت درخواست مشاوره رایگان
              </button>
            </form>
          </div>
        </section>

        <section className="space-y-4 text-start">
          <h2 className="text-xl font-extrabold text-white">پرسش‌های متداول</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {FAQS.map((faq) => (
              <div key={faq.q} className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
                <h3 className="text-sm font-bold text-white">{faq.q}</h3>
                <p className="mt-2 text-xs leading-7 text-slate-300">{faq.a}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
`;

export const LEAD_GEN_LANDING_TEMPLATE: PersianStarterTemplate = {
  slug: "lead-gen-landing",
  titleFa: "صفحه فرود جذب سرنخ (آکادمی و املاک)",
  categoryFa: "لندینگ و بازاریابی",
  taglineFa: "طراحی با نرخ تبدیل بالا، فرم درخواست مشاوره و اعتبارسنجی موبایل ایران",
  descriptionFa: "لندینگ حرفه‌ای فارسی برای کمپین‌های تبلیغاتی املاک، آکادمی‌های آموزشی و خدمات مشاوره‌ای.",
  accentColor: "#6366f1",
  featuresFa: [
    "فرم جذب سرنخ در بالای صفحه با اعتبارسنجی موبایل ایران",
    "کارت‌های آمار اعتمادسازی و معرفی مزایا",
    "بخش پرسش‌های متداول برای رفع تردید مخاطب",
    "ثبت تاریخ شمسی در پیام تایید درخواست",
  ],
  files: {
    ...buildTemplateBaseFiles({
      slug: "lead-gen-landing",
      titleFa: "آکادمی تخصصی پارس‌تک | صفحه دریافت مشاوره رایگان",
      descriptionFa: "ثبت درخواست مشاوره رایگان آموزشی و تخصصی با پاسخگویی سریع.",
    }),
    "src/App.tsx": APP_TSX,
  },
};
