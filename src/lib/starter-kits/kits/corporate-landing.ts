import type { StarterKitDefinition } from "../types";

const DATA_TS = `export interface ServiceItem {
  id: string;
  title: string;
  summary: string;
  deliverables: string[];
  startingPrice: number;
}

export interface CaseStudy {
  id: string;
  client: string;
  industry: string;
  result: string;
  summary: string;
}

export interface LeadRequest {
  id: string;
  fullName: string;
  company: string;
  phone: string;
  service: string;
  note: string;
  createdAt: string;
}

export const COMPANY = {
  name: "گروه مهندسی و مشاوره پارس‌تک",
  tagline: "تحول دیجیتال، اتوماسیون فرآیندها و زیرساخت نرم‌افزاری برای سازمان‌های پیشرو",
  phone: "۰۲۱-۸۸۶۵۴۳۲۰",
  email: "info@parstech.ir",
  address: "تهران، بلوار نلسون ماندلا، برج فناوری، طبقه ۸",
};

export const STATS = [
  { label: "پروژهٔ موفق سازمانی", value: "۱۲۰+" },
  { label: "میانگین افزایش بهره‌وری", value: "۴۲٪" },
  { label: "سال تجربهٔ تخصصی", value: "۱۱ سال" },
  { label: "پشتیبانی و SLA تضمین‌شده", value: "۹۹.۹٪" },
];

export const SERVICES: ServiceItem[] = [
  {
    id: "s-1",
    title: "طراحی و پیاده‌سازی سامانه‌های سازمانی",
    summary: "توسعه پرتال‌های اختصاصی، اتوماسیون اداری و داشبوردهای مدیریتی یکپارچه.",
    deliverables: ["تحلیل فرآیندها و معماری", "پیاده‌سازی امن و مقیاس‌پذیر", "آموزش تیم و پشتیبانی"],
    startingPrice: 45_000_000,
  },
  {
    id: "s-2",
    title: "بهینه‌سازی زیرساخت ابری و DevOps",
    summary: "مهاجرت ایمن به سرورهای مدرن، خودکارسازی استقرار و مانیتورینگ ۲۴ ساعته.",
    deliverables: ["معماری High-Availability", "پشتیبان‌گیری خودکار", "کاهش هزینه‌های سرور"],
    startingPrice: 28_000_000,
  },
  {
    id: "s-3",
    title: "مشاوره امنیت و ممیزی نرم‌افزار",
    summary: "آزمون نفوذ، مقاوم‌سازی APIها و تدوین استانداردهای حفاظت از داده‌ها.",
    deliverables: ["گزارش کامل آسیب‌پذیری‌ها", "رفع خطاهای بحرانی", "گواهی انطباق امنیتی"],
    startingPrice: 22_000_000,
  },
];

export const CASE_STUDIES: CaseStudy[] = [
  {
    id: "c-1",
    client: "صنایع غذایی بهاران",
    industry: "تولید و پخش",
    result: "کاهش ۵۸٪ خطای ثبت سفارش",
    summary: "یکپارچه‌سازی سامانه سفارش‌گیری نمایندگان در ۱۸ استان با انبار مرکزی.",
  },
  {
    id: "c-2",
    client: "هلدینگ ساختمانی افق",
    industry: "عمران و پیمانکاری",
    result: "صرفه‌جویی ۱۲۰ ساعت در ماه",
    summary: "راه‌اندازی داشبورد کنترل پروژه و گزارش‌دهی روزانه کارگاه‌ها.",
  },
  {
    id: "c-3",
    client: "شبکه درمانگاه‌های سینا",
    industry: "سلامت و درمان",
    result: "رشد ۲.۴ برابری پذیرش آنلاین",
    summary: "طراحی پرتال نوبت‌دهی و پرونده الکترونیک یکپارچه با پاسخگویی سریع.",
  },
];
`;

const APP_TSX = `import { useState } from "react";
import { ArrowLeft, Check, CheckCircle2, Globe, Mail, MapPin, Phone, Send, Shield, TrendingUp } from "lucide-react";
import { formatJalali, formatToman, toFaDigits } from "./lib/fa";
import { loadJSON, saveJSON } from "./lib/storage";
import { CASE_STUDIES, COMPANY, SERVICES, STATS, type LeadRequest } from "./data";

type Page = "home" | "services" | "cases" | "contact";
const LEADS_KEY = "corporate-leads-v1";

export default function App() {
  const [page, setPage] = useState<Page>("home");
  const [leads, setLeads] = useState<LeadRequest[]>(() => loadJSON<LeadRequest[]>(LEADS_KEY, []));
  const [fullName, setFullName] = useState("");
  const [company, setCompany] = useState("");
  const [phone, setPhone] = useState("");
  const [service, setService] = useState(SERVICES[0]!.title);
  const [note, setNote] = useState("");
  const [submitted, setSubmitted] = useState(false);

  function submitConsultation(e: React.FormEvent) {
    e.preventDefault();
    if (fullName.trim().length < 2 || phone.trim().length < 8) return;
    const created: LeadRequest = {
      id: "REQ-" + String(301 + leads.length),
      fullName: fullName.trim(),
      company: company.trim() || "شخصی",
      phone: phone.trim(),
      service,
      note: note.trim(),
      createdAt: new Date().toISOString(),
    };
    const next = [created, ...leads];
    setLeads(next);
    saveJSON(LEADS_KEY, next);
    setFullName("");
    setCompany("");
    setPhone("");
    setNote("");
    setSubmitted(true);
  }

  return (
    <div className="min-h-screen bg-surface text-ink" dir="rtl">
      <header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-lg bg-primary text-white">
              <Globe size={18} />
            </span>
            <span className="text-sm font-extrabold sm:text-base">{COMPANY.name}</span>
          </div>

          <nav className="flex items-center gap-1">
            {(
              [
                ["home", "صفحه اصلی"],
                ["services", "خدمات"],
                ["cases", "پروژه‌ها"],
                ["contact", "درخواست مشاوره"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setPage(id)}
                className={
                  "rounded-lg px-3 py-2 text-xs font-bold transition " +
                  (page === id ? "bg-primary text-white" : "text-ink-muted hover:bg-surface-muted hover:text-ink")
                }
              >
                {label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-4 py-7">
        {(page === "home" || page === "services") && (
          <>
            {page === "home" && (
              <section className="rounded-xl border border-border bg-card p-6 shadow-xs sm:p-9">
                <div className="max-w-3xl space-y-4">
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-surface-muted px-3 py-1 text-xs font-bold text-primary">
                    <Shield size={13} />
                    شریک فناوری قابل‌اعتماد کسب‌وکارهای پیشرو
                  </span>
                  <h1 className="text-2xl font-black leading-snug sm:text-3xl">{COMPANY.tagline}</h1>
                  <p className="text-sm leading-7 text-ink-muted">
                    با تکیه بر تیم مهندسی مجرب و متدولوژی شفاف، از تحلیل نیازمندی‌ها تا استقرار نهایی و پشتیبانی بلندمدت در کنار سازمان شما هستیم.
                  </p>
                  <div className="flex flex-wrap gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setPage("contact")}
                      className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-xs font-extrabold text-white transition hover:opacity-90"
                    >
                      درخواست جلسه مشاوره رایگان
                      <ArrowLeft size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPage("cases")}
                      className="rounded-lg border border-border bg-surface px-4 py-2.5 text-xs font-bold text-ink hover:border-primary"
                    >
                      مشاهده نمونه پروژه‌ها
                    </button>
                  </div>
                </div>

                <div className="mt-7 grid gap-3 border-t border-border pt-6 sm:grid-cols-2 lg:grid-cols-4">
                  {STATS.map((stat) => (
                    <div key={stat.label} className="rounded-lg border border-border bg-surface p-3.5">
                      <div className="text-xl font-black text-primary">{stat.value}</div>
                      <div className="mt-0.5 text-xs text-ink-muted">{stat.label}</div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-extrabold">خدمات تخصصی و راهکارها</h2>
                  <p className="text-xs text-ink-muted">تعرفه‌های شفاف و قرارداد با تضمین زمان تحویل</p>
                </div>
              </div>
              <div className="grid gap-4 md:grid-cols-3">
                {SERVICES.map((item) => (
                  <article
                    key={item.id}
                    className="flex flex-col justify-between rounded-xl border border-border bg-card p-5 shadow-xs"
                  >
                    <div>
                      <h3 className="text-sm font-extrabold">{item.title}</h3>
                      <p className="mt-2 text-xs leading-6 text-ink-muted">{item.summary}</p>
                      <ul className="mt-4 space-y-2 border-t border-border pt-3 text-xs">
                        {item.deliverables.map((d) => (
                          <li key={d} className="flex items-center gap-2 text-ink">
                            <Check size={13} className="shrink-0 text-primary" />
                            <span>{d}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="mt-5 flex items-center justify-between border-t border-border pt-3">
                      <div className="text-xs">
                        <span className="text-ink-muted">شروع از </span>
                        <span className="font-extrabold text-primary">{formatToman(item.startingPrice)}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setService(item.title);
                          setPage("contact");
                        }}
                        className="rounded-lg bg-surface-muted px-3 py-1.5 text-xs font-bold text-ink hover:bg-primary hover:text-white"
                      >
                        استعلام
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          </>
        )}

        {(page === "home" || page === "cases") && (
          <section className="space-y-4">
            <h2 className="flex items-center gap-2 text-lg font-extrabold">
              <TrendingUp size={18} className="text-primary" />
              مطالعات موردی و نتایج مشتریان
            </h2>
            <div className="grid gap-4 md:grid-cols-3">
              {CASE_STUDIES.map((cs) => (
                <article key={cs.id} className="rounded-xl border border-border bg-card p-5">
                  <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[10px] font-bold text-ink-muted">
                    {cs.industry}
                  </span>
                  <h3 className="mt-2 text-sm font-extrabold">{cs.client}</h3>
                  <div className="mt-2 rounded-lg bg-primary/10 px-3 py-2 text-xs font-black text-primary">
                    {cs.result}
                  </div>
                  <p className="mt-2.5 text-xs leading-6 text-ink-muted">{cs.summary}</p>
                </article>
              ))}
            </div>
          </section>
        )}

        {page === "contact" && (
          <section className="grid gap-6 lg:grid-cols-5">
            <div className="space-y-4 rounded-xl border border-border bg-card p-6 lg:col-span-3">
              <h2 className="text-base font-extrabold">ثبت درخواست مشاوره و استعلام پروژه</h2>
              {submitted && (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-900">
                  <CheckCircle2 size={16} className="text-emerald-600" />
                  درخواست شما ثبت شد؛ کارشناسان ما ظرف ۲ ساعت کاری با شما تماس می‌گیرند.
                </div>
              )}
              <form onSubmit={submitConsultation} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="نام و نام خانوادگی"
                    required
                    className="rounded-lg border border-border bg-surface px-3 py-2.5 text-xs outline-none focus:border-primary"
                  />
                  <input
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder="نام شرکت یا سازمان"
                    className="rounded-lg border border-border bg-surface px-3 py-2.5 text-xs outline-none focus:border-primary"
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="شماره تماس"
                    required
                    className="rounded-lg border border-border bg-surface px-3 py-2.5 text-xs outline-none focus:border-primary"
                  />
                  <select
                    value={service}
                    onChange={(e) => setService(e.target.value)}
                    className="rounded-lg border border-border bg-surface px-3 py-2.5 text-xs outline-none focus:border-primary"
                  >
                    {SERVICES.map((s) => (
                      <option key={s.id} value={s.title}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                </div>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={3}
                  placeholder="توضیح مختصری از نیاز پروژه و زمان‌بندی موردنظرتان بنویسید…"
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2.5 text-xs outline-none focus:border-primary"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-xs font-extrabold text-white"
                >
                  <Send size={14} />
                  ارسال درخواست مشاوره
                </button>
              </form>
            </div>

            <div className="space-y-4 lg:col-span-2">
              <div className="space-y-3 rounded-xl border border-border bg-card p-5 text-xs">
                <h3 className="text-sm font-extrabold">راه‌های ارتباطی</h3>
                <div className="flex items-center gap-2 text-ink-muted">
                  <Phone size={14} className="text-primary" />
                  <span>{COMPANY.phone}</span>
                </div>
                <div className="flex items-center gap-2 text-ink-muted">
                  <Mail size={14} className="text-primary" />
                  <span dir="ltr">{COMPANY.email}</span>
                </div>
                <div className="flex items-start gap-2 text-ink-muted">
                  <MapPin size={14} className="mt-0.5 shrink-0 text-primary" />
                  <span>{COMPANY.address}</span>
                </div>
              </div>

              {leads.length > 0 && (
                <div className="space-y-2 rounded-xl border border-border bg-card p-5 text-xs">
                  <h3 className="font-extrabold">درخواست‌های اخیر ({toFaDigits(leads.length)})</h3>
                  {leads.slice(0, 4).map((lead) => (
                    <div key={lead.id} className="rounded-lg bg-surface-muted p-2.5">
                      <div className="flex justify-between font-bold">
                        <span>{lead.fullName}</span>
                        <span className="text-primary">{toFaDigits(lead.id)}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-ink-muted">
                        {lead.service} · {formatJalali(lead.createdAt, "short")}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
`;

export const CORPORATE_LANDING_KIT: StarterKitDefinition = {
  id: "corporate-landing",
  title: "لندینگ و سایت شرکتی رسمی",
  subtitle: "معرفی برند، شاخص‌های اعتماد، خدمات با تعرفه تومانی، نمونه‌پروژه‌ها و فرم درخواست مشاوره",
  category: "business",
  badge: "شرکتی B2B",
  icon: "globe",
  kind: "website",
  defaultTemplate: "web",
  needsCloud: false,
  designStyle: "corporate-formal",
  primaryColor: "#1d4ed8",
  highlights: ["بخش معرفی و آمار دستاوردها", "خدمات تخصصی و مطالعات موردی", "فرم درخواست مشاوره و استعلام"],
  screenNames: ["صفحه اصلی", "خدمات تخصصی", "پروژه‌ها و مشتریان", "درخواست مشاوره"],
  idea: "یک وب‌سایت شرکتی رسمی و ساختارمند شامل صفحه معرفی برند و آمار کلیدی، معرفی خدمات با تعرفه شروع به تومان، مطالعات موردی مشتریان و فرم ثبت درخواست مشاوره و تماس.",
  spec: {
    appName: "گروه مهندسی پارس‌تک",
    summary:
      "وب‌سایت رسمی و ساختارمند شرکتی با معرفی خدمات و تعرفه‌ها، نمایش آمار و مطالعات موردی مشتریان و فرم آنلاین درخواست مشاوره و استعلام پروژه.",
    language: "fa",
    targetUsers: "مدیران شرکت‌ها، مشتریان سازمانی و بازدیدکنندگان معرفی خدمات",
    screens: [
      {
        name: "صفحه اصلی",
        purpose: "معرفی ارزش پیشنهادی برند، شاخص‌های اعتماد و فراخوان درخواست مشاوره",
        elements: ["هدر رسمی", "بنر معرفی و CTA", "کارت آمار دستاوردها"],
      },
      {
        name: "خدمات تخصصی",
        purpose: "معرفی بسته‌های خدماتی، تحویل‌دادنی‌ها و تعرفه پایه به تومان",
        elements: ["کارت خدمات", "فهرست تحویل‌دادنی‌ها", "دکمه استعلام سریع"],
      },
      {
        name: "پروژه‌ها و مشتریان",
        purpose: "نمایش نتایج عددی پروژه‌های انجام‌شده برای جلب اعتماد مشتریان جدید",
        elements: ["کارت مطالعه موردی", "نشان صنعت", "نتیجه کلیدی پروژه"],
      },
      {
        name: "درخواست مشاوره",
        purpose: "ثبت درخواست جلسه مشاوره یا استعلام پروژه همراه با اطلاعات تماس دفتر",
        elements: ["فرم استعلام پروژه", "اطلاعات تماس و آدرس", "فهرست درخواست‌های ثبت‌شده"],
      },
    ],
    features: [
      "ناوبری چندبخشی تمیز بین صفحه اصلی، خدمات، پروژه‌ها و مشاوره",
      "نمایش شاخص‌های کلیدی اعتماد و دستاوردهای عددی سازمان",
      "انتخاب مستقیم خدمت از کارت خدمات به فرم استعلام",
      "ذخیره و نمایش سابقه درخواست‌های مشاوره با تاریخ شمسی",
    ],
    dataModel: [
      {
        entity: "LeadRequest",
        fields: [
          { name: "fullName", type: "string" },
          { name: "company", type: "string" },
          { name: "phone", type: "string" },
          { name: "service", type: "string" },
        ],
      },
    ],
    needsBackend: false,
    backendReason: "به عنوان وب‌سایت معرفی و جذب سرنخ به‌صورت سریع اجرا می‌شود و قابل اتصال به CRM یا ایمیل است.",
    devicePermissions: [],
    designNotes: "سبک رسمی شرکتی با ساختار منظم، گوشه‌های ۸ پیکسلی، رنگ آبی سازمانی و کنتراست خوانا.",
    designStyle: "corporate-formal",
    valueProposition: "جذب سرنخ‌های سازمانی با ارائه معتبر خدمات، نتایج واقعی و فرم استعلام سریع",
    userFlows: ["صفحه اصلی ← خدمات تخصصی ← درخواست مشاوره"],
    sampleContent: ["طراحی سامانه‌های سازمانی", "زیرساخت ابری و DevOps", "ممیزی امنیت نرم‌افزار"],
    primaryColor: "#1d4ed8",
    starterKitId: "corporate-landing",
    businessModules: [],
  },
  libraries: ["lucide-react"],
  files: [
    { path: "src/data.ts", content: DATA_TS },
    { path: "src/App.tsx", content: APP_TSX },
  ],
};
