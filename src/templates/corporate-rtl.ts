import { buildTemplateBaseFiles } from "./shared";
import type { PersianStarterTemplate } from "./types";

const APP_TSX = `import { useState } from "react";
import { formatShamsiDate } from "./utils/persian";

const SERVICES = [
  {
    title: "طراحی سامانه‌های سازمانی",
    summary: "تحلیل فرآیندهای داخلی و پیاده‌سازی نرم‌افزارهای یکپارچه با امنیت بالا و پشتیبانی بلندمدت.",
  },
  {
    title: "تحول دیجیتال و اتوماسیون",
    summary: "هوشمندسازی جریان کار فروش، انبارداری و گزارش‌گیری مدیریتی با داشبوردهای لحظه‌ای.",
  },
  {
    title: "مشاوره معماری و مقیاس‌پذیری",
    summary: "بهینه‌سازی زیرساخت، کاهش هزینه سرور و تضمین پایداری سرویس در ترافیک‌های بالا.",
  },
];

const TESTIMONIALS = [
  {
    author: "مهندس بهرام شریفی",
    role: "مدیر فناوری اطلاعات گروه صنعتی کاوه",
    quote: "همکاری با تیم سپهر باعث شد زمان پردازش سفارش‌های سازمانی ما بیش از ۶۰ درصد کاهش پیدا کند.",
  },
  {
    author: "نگار رضایی",
    role: "مدیر محصول شرکت داده‌پردازان شرق",
    quote: "تحویل دقیق مطابق زمان‌بندی، مستندسازی کامل و پشتیبانی حرفه‌ای از نقاط قوت اصلی این مجموعه است.",
  },
];

export default function App() {
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  function handleContact(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!company.trim() || !email.includes("@") || message.trim().length < 10) {
      setStatusMsg("لطفاً نام سازمان، ایمیل معتبر و شرح مختصر درخواست را کامل وارد کنید.");
      return;
    }
    setStatusMsg(
      \`پیام سازمانی «\${company.trim()}» در تاریخ \${formatShamsiDate(new Date())} ثبت شد. کارشناسان ما ظرف یک روز کاری پاسخ می‌دهند.\`,
    );
    setCompany("");
    setEmail("");
    setMessage("");
  }

  return (
    <div dir="rtl" className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4">
          <div className="text-start">
            <p className="text-base font-extrabold text-white">گروه فناوری سپهر</p>
            <p className="text-[11px] text-slate-400">راهکارهای نرم‌افزاری سازمانی</p>
          </div>
          <nav className="hidden items-center gap-6 text-xs text-slate-300 sm:flex">
            <a href="#services" className="hover:text-white">خدمات</a>
            <a href="#testimonials" className="hover:text-white">دیدگاه مشتریان</a>
            <a href="#contact" className="rounded-full bg-sky-500 px-4 py-2 font-bold text-slate-950 hover:bg-sky-400">
              درخواست جلسه
            </a>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-16 px-4 py-12">
        <section className="rounded-3xl border border-sky-400/20 bg-gradient-to-l from-sky-500/15 via-slate-900 to-slate-900 p-8 text-start">
          <span className="inline-block rounded-full bg-sky-500/20 px-3 py-1 text-xs font-semibold text-sky-200">
            شریک فناوری کسب‌وکارهای پیشرو
          </span>
          <h1 className="mt-4 max-w-3xl text-3xl font-extrabold leading-tight text-white sm:text-4xl">
            طراحی و استقرار زیرساخت‌های دیجیتال قابل اتکا برای رشد پایدار سازمان شما
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-8 text-slate-300">
            از تحلیل نیاز و معماری نرم‌افزار تا استقرار و پشتیبانی ۲۴ ساعته در کنار مدیران فناوری و کسب‌وکارها هستیم.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a
              href="#contact"
              className="rounded-xl bg-sky-500 px-5 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-sky-400"
            >
              رزرو جلسه مشاوره سازمانی
            </a>
            <a
              href="#services"
              className="rounded-xl border border-white/15 bg-slate-950 px-5 py-3 text-sm font-semibold text-slate-200 hover:border-white/30"
            >
              مشاهده خدمات
            </a>
          </div>
        </section>

        <section id="services" className="space-y-5 text-start">
          <h2 className="text-xl font-extrabold text-white">خدمات تخصصی ما</h2>
          <div className="grid gap-4 md:grid-cols-3">
            {SERVICES.map((service) => (
              <article key={service.title} className="rounded-2xl border border-white/10 bg-slate-900/75 p-5">
                <h3 className="text-base font-bold text-sky-300">{service.title}</h3>
                <p className="mt-2 text-xs leading-7 text-slate-300">{service.summary}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="testimonials" className="space-y-5 text-start">
          <h2 className="text-xl font-extrabold text-white">دیدگاه مدیران و مشتریان</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {TESTIMONIALS.map((item) => (
              <blockquote key={item.author} className="rounded-2xl border border-white/10 bg-slate-900/75 p-6">
                <p className="text-sm leading-7 text-slate-200">«{item.quote}»</p>
                <footer className="mt-4 border-t border-white/10 pt-3">
                  <p className="text-xs font-bold text-white">{item.author}</p>
                  <p className="text-[11px] text-slate-400">{item.role}</p>
                </footer>
              </blockquote>
            ))}
          </div>
        </section>

        <section id="contact" className="grid gap-6 rounded-3xl border border-white/10 bg-slate-900/80 p-6 text-start lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-5">
            <h2 className="text-xl font-extrabold text-white">تماس با واحد فروش سازمانی</h2>
            <p className="text-xs leading-7 text-slate-300">
              شرح کوتاهی از پروژه یا نیاز سازمان خود ارسال کنید تا جلسه فنی اولیه هماهنگ شود.
            </p>
            <div className="space-y-1 pt-2 text-xs text-slate-400">
              <p>نشانی: تهران، بلوار نلسون ماندلا، برج فناوری سپهر</p>
              <p>تلفن: ۰۲۱-۸۸۷۷۶۶۵۵</p>
            </div>
          </div>

          <form onSubmit={handleContact} className="space-y-3 lg:col-span-7">
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="نام شرکت یا سازمان"
                className="w-full rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
              />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ایمیل سازمانی"
                className="w-full rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
              />
            </div>
            <textarea
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="شرح مختصر پروژه یا درخواست همکاری"
              className="w-full rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
            />
            {statusMsg ? (
              <p className="rounded-xl border border-sky-400/30 bg-sky-500/10 p-3 text-xs text-sky-200">{statusMsg}</p>
            ) : null}
            <button
              type="submit"
              className="rounded-xl bg-sky-500 px-6 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-sky-400"
            >
              ارسال درخواست همکاری
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
`;

export const CORPORATE_RTL_TEMPLATE: PersianStarterTemplate = {
  slug: "corporate-rtl",
  titleFa: "وب‌سایت شرکتی و استارتاپی فارسی",
  categoryFa: "شرکتی و سازمانی",
  taglineFa: "معرفی خدمات سازمانی، دیدگاه مشتریان و فرم درخواست همکاری رسمی",
  descriptionFa: "قالب مدرن فارسی برای شرکت‌های فناوری، استارتاپ‌ها و مجموعه‌های خدماتی B2B.",
  accentColor: "#0ea5e9",
  featuresFa: [
    "معرفی ساختاریافته خدمات و ارزش پیشنهادی",
    "بخش دیدگاه مدیران و مشتریان سازمانی",
    "فرم تماس و درخواست جلسه با تاییدیه تاریخ شمسی",
    "چیدمان کاملاً راست‌به‌چپ با تایپوگرافی استاندارد فارسی",
  ],
  files: {
    ...buildTemplateBaseFiles({
      slug: "corporate-rtl",
      titleFa: "گروه فناوری سپهر | وب‌سایت رسمی شرکتی",
      descriptionFa: "ارائه‌دهنده راهکارهای نرم‌افزاری، تحول دیجیتال و مشاوره معماری سازمانی.",
    }),
    "src/App.tsx": APP_TSX,
  },
};
