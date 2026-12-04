import type { StarterKitDefinition } from "../types";

const DATA_TS = `export type DealStage = "سرنخ جدید" | "در حال مذاکره" | "ارسال پیشنهاد" | "موفق";

export interface Deal {
  id: string;
  customer: string;
  company: string;
  phone: string;
  amount: number;
  stage: DealStage;
  note: string;
  updatedAt: string;
}

export const STAGES: DealStage[] = ["سرنخ جدید", "در حال مذاکره", "ارسال پیشنهاد", "موفق"];

export const INITIAL_DEALS: Deal[] = [
  {
    id: "CRM-201",
    customer: "مهندس رضا توسلی",
    company: "پخش دارویی رازی",
    phone: "۰۹۱۲۲۳۴۵۶۷۸",
    amount: 42_000_000,
    stage: "ارسال پیشنهاد",
    note: "پیش‌فاکتور سالانه ارسال شد؛ پیگیری تماس روز یکشنبه.",
    updatedAt: new Date(Date.now() - 86_400_000).toISOString(),
  },
  {
    id: "CRM-202",
    customer: "خانم سپیده نوری",
    company: "آکادمی زبان آینده",
    phone: "۰۹۳۵۸۷۶۵۴۳۲",
    amount: 18_500_000,
    stage: "در حال مذاکره",
    note: "درخواست دمو برای تیم پذیرش و اتصال به پیامک.",
    updatedAt: new Date(Date.now() - 86_400_000 * 2).toISOString(),
  },
  {
    id: "CRM-203",
    customer: "آقای محمد جوادی",
    company: "بازرگانی اطلس",
    phone: "۰۹۱۹۳۳۳۴۴۵۵",
    amount: 65_000_000,
    stage: "موفق",
    note: "قرارداد نهایی امضا و پیش‌پرداخت واریز شد.",
    updatedAt: new Date(Date.now() - 86_400_000 * 4).toISOString(),
  },
  {
    id: "CRM-204",
    customer: "دکتر لیلا کاظمی",
    company: "کلینیک لبخند",
    phone: "۰۹۱۲۷۷۷۸۸۹۹",
    amount: 24_000_000,
    stage: "سرنخ جدید",
    note: "ثبت فرم از سایت؛ نیاز به تماس اولیه و نیازسنجی.",
    updatedAt: new Date().toISOString(),
  },
];
`;

const APP_TSX = `import { useMemo, useState } from "react";
import { BarChart3, CheckCircle2, Phone, Plus, Search, Trash2, TrendingUp, Users, X } from "lucide-react";
import { formatJalali, formatToman, toEnDigits, toFaDigits } from "./lib/fa";
import { loadJSON, saveJSON } from "./lib/storage";
import { INITIAL_DEALS, STAGES, type Deal, type DealStage } from "./data";

const STORAGE_KEY = "sales-crm-deals-v1";

export default function App() {
  const [deals, setDeals] = useState<Deal[]>(() => loadJSON<Deal[]>(STORAGE_KEY, INITIAL_DEALS));
  const [stageFilter, setStageFilter] = useState<DealStage | "همه">("همه");
  const [query, setQuery] = useState("");
  const [modalOpen, setModalOpen] = useState(false);

  const [customer, setCustomer] = useState("");
  const [company, setCompany] = useState("");
  const [phone, setPhone] = useState("");
  const [amountInput, setAmountInput] = useState("15000000");
  const [stage, setStage] = useState<DealStage>("سرنخ جدید");
  const [note, setNote] = useState("");

  function persist(next: Deal[]) {
    setDeals(next);
    saveJSON(STORAGE_KEY, next);
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return deals.filter((d) => {
      const stOk = stageFilter === "همه" || d.stage === stageFilter;
      const qOk =
        !q ||
        d.customer.toLowerCase().includes(q) ||
        d.company.toLowerCase().includes(q) ||
        d.note.toLowerCase().includes(q);
      return stOk && qOk;
    });
  }, [deals, stageFilter, query]);

  const totalPipeline = deals.reduce((sum, d) => sum + d.amount, 0);
  const wonTotal = deals.filter((d) => d.stage === "موفق").reduce((sum, d) => sum + d.amount, 0);
  const activeCount = deals.filter((d) => d.stage !== "موفق").length;

  function addDeal(e: React.FormEvent) {
    e.preventDefault();
    if (customer.trim().length < 2) return;
    const numericAmount = Math.max(0, Number(toEnDigits(amountInput).replace(/[^0-9]/g, "")) || 0);
    const created: Deal = {
      id: "CRM-" + String(205 + deals.length),
      customer: customer.trim(),
      company: company.trim() || "مشتری مستقیم",
      phone: phone.trim() || "ثبت نشده",
      amount: numericAmount,
      stage,
      note: note.trim() || "پیگیری اولیه فروش",
      updatedAt: new Date().toISOString(),
    };
    persist([created, ...deals]);
    setCustomer("");
    setCompany("");
    setPhone("");
    setAmountInput("15000000");
    setStage("سرنخ جدید");
    setNote("");
    setModalOpen(false);
  }

  function advanceStage(id: string) {
    persist(
      deals.map((d) => {
        if (d.id !== id) return d;
        const idx = STAGES.indexOf(d.stage);
        const nextStage = STAGES[(idx + 1) % STAGES.length]!;
        return { ...d, stage: nextStage, updatedAt: new Date().toISOString() };
      }),
    );
  }

  function removeDeal(id: string) {
    persist(deals.filter((d) => d.id !== id));
  }

  return (
    <div className="min-h-screen bg-surface text-ink" dir="rtl">
      <header className="sticky top-0 z-20 border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-lg bg-primary text-white">
              <BarChart3 size={18} />
            </span>
            <div>
              <h1 className="text-sm font-extrabold sm:text-base">پنل CRM و قیف فروش</h1>
              <p className="hidden text-xs text-ink-muted sm:block">مدیریت سرنخ‌ها، یادداشت پیگیری و شاخص فروش تومانی</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-extrabold text-white transition hover:opacity-90"
          >
            <Plus size={15} />
            ثبت سرنخ جدید
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6">
        {/* KPI Cards */}
        <section className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="flex items-center justify-between text-xs text-ink-muted">
              <span>ارزش کل قیف فروش</span>
              <TrendingUp size={15} className="text-primary" />
            </div>
            <div className="mt-2 text-lg font-black text-primary">{formatToman(totalPipeline)}</div>
            <div className="mt-1 text-[11px] text-ink-muted">{toFaDigits(deals.length)} فرصت ثبت‌شده</div>
          </div>

          <div className="rounded-xl border border-border bg-card p-4">
            <div className="flex items-center justify-between text-xs text-ink-muted">
              <span>فروش موفق قطعی</span>
              <CheckCircle2 size={15} className="text-emerald-600" />
            </div>
            <div className="mt-2 text-lg font-black text-emerald-700">{formatToman(wonTotal)}</div>
            <div className="mt-1 text-[11px] text-ink-muted">
              {toFaDigits(deals.filter((d) => d.stage === "موفق").length)} قرارداد بسته شده
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-4">
            <div className="flex items-center justify-between text-xs text-ink-muted">
              <span>فرصت‌های باز در پیگیری</span>
              <Users size={15} className="text-primary" />
            </div>
            <div className="mt-2 text-lg font-black text-ink">{toFaDigits(activeCount)} مورد</div>
            <div className="mt-1 text-[11px] text-ink-muted">نیازمند تماس یا ارسال پیش‌فاکتور</div>
          </div>
        </section>

        {/* Filter & Search Bar */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {(["همه", ...STAGES] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStageFilter(st)}
                className={
                  "rounded-lg border px-3 py-1.5 text-xs font-bold transition " +
                  (stageFilter === st
                    ? "border-primary bg-primary text-white"
                    : "border-border bg-card text-ink-muted hover:text-ink")
                }
              >
                {st}
              </button>
            ))}
          </div>
          <div className="relative sm:w-64">
            <Search size={14} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-ink-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="جست‌وجوی مشتری یا شرکت…"
              className="w-full rounded-lg border border-border bg-card py-2 pr-8 pl-3 text-xs outline-none focus:border-primary"
            />
          </div>
        </div>

        {/* Deals List */}
        <section className="grid gap-3">
          {filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-xs text-ink-muted">
              موردی در این مرحله وجود ندارد. با دکمه «ثبت سرنخ جدید» اولین مشتری را اضافه کنید.
            </div>
          ) : (
            filtered.map((deal) => (
              <article
                key={deal.id}
                className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-primary">{toFaDigits(deal.id)}</span>
                    <span className="rounded-md bg-surface-muted px-2.5 py-0.5 text-[11px] font-bold">
                      {deal.stage}
                    </span>
                    <span className="text-[11px] text-ink-muted">
                      به‌روزرسانی: {formatJalali(deal.updatedAt, "short")}
                    </span>
                  </div>
                  <h3 className="text-sm font-extrabold">
                    {deal.customer} <span className="font-normal text-ink-muted">· {deal.company}</span>
                  </h3>
                  <p className="text-xs leading-6 text-ink-muted">{deal.note}</p>
                  <div className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                    <Phone size={12} />
                    {deal.phone}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end">
                  <div className="text-sm font-black text-primary">{formatToman(deal.amount)}</div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => advanceStage(deal.id)}
                      className="rounded-lg border border-border bg-surface-muted px-3 py-1.5 text-xs font-bold hover:border-primary"
                    >
                      مرحله بعد
                    </button>
                    <button
                      type="button"
                      aria-label="حذف فرصت"
                      onClick={() => removeDeal(deal.id)}
                      className="grid size-8 place-items-center rounded-lg border border-border bg-surface text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </article>
            ))
          )}
        </section>
      </main>

      {modalOpen && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-black/45 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-sm font-extrabold">ثبت سرنخ و فرصت فروش جدید</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="grid size-7 place-items-center rounded-lg bg-surface-muted"
              >
                <X size={15} />
              </button>
            </div>
            <form onSubmit={addDeal} className="space-y-3">
              <input
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
                placeholder="نام مشتری"
                required
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs outline-none focus:border-primary"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="نام شرکت"
                  className="rounded-lg border border-border bg-surface px-3 py-2 text-xs outline-none focus:border-primary"
                />
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="شماره تماس"
                  className="rounded-lg border border-border bg-surface px-3 py-2 text-xs outline-none focus:border-primary"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder="مبلغ برآوردی (تومان)"
                  className="rounded-lg border border-border bg-surface px-3 py-2 text-xs outline-none focus:border-primary"
                />
                <select
                  value={stage}
                  onChange={(e) => setStage(e.target.value as DealStage)}
                  className="rounded-lg border border-border bg-surface px-3 py-2 text-xs"
                >
                  {STAGES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                placeholder="یادداشت تماس یا اقدام بعدی…"
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs outline-none focus:border-primary"
              />
              <button type="submit" className="w-full rounded-lg bg-primary py-2.5 text-xs font-extrabold text-white">
                ذخیره در قیف فروش
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
`;

export const SALES_CRM_KIT: StarterKitDefinition = {
  id: "sales-crm",
  title: "پنل CRM و پیگیری فروش",
  subtitle: "داشبورد KPI تومانی، قیف سرنخ‌ها، یادداشت پیگیری مشتری و ارتقای مرحله با ۱ کلیک",
  category: "business",
  badge: "پنل مدیریت",
  icon: "user",
  kind: "website",
  defaultTemplate: "web",
  needsCloud: false,
  designStyle: "corporate-formal",
  primaryColor: "#2563eb",
  highlights: ["کارت‌های شاخص ارزش قیف و فروش موفق", "فیلتر مراحل (سرنخ جدید تا موفق)", "ثبت سرنخ جدید و یادداشت پیگیری"],
  screenNames: ["داشبورد و قیف فروش", "ثبت فرصت فروش جدید"],
  idea: "یک پنل مدیریت ارتباط با مشتری (CRM) و پیگیری فروش با کارت‌های شاخص ارزش کل قیف و فروش قطعی به تومان، فیلتر مراحل مذاکره (سرنخ جدید، مذاکره، ارسال پیشنهاد، موفق)، جست‌وجو و فرم ثبت سرنخ و یادداشت پیگیری.",
  spec: {
    appName: "پنل CRM و قیف فروش",
    summary:
      "داشبورد کاربردی مدیریت سرنخ‌ها و فروش با محاسبه خودکار ارزش قیف فروش و قراردادهای موفق به تومان، فیلتر مراحل مذاکره و ثبت یادداشت پیگیری با تاریخ شمسی.",
    language: "fa",
    targetUsers: "مدیران فروش، کارشناسان بازاریابی و صاحبان کسب‌وکارهای خدماتی و B2B",
    screens: [
      {
        name: "داشبورد و قیف فروش",
        purpose: "نمایش شاخص‌های مالی فروش، فیلتر مراحل قیف و مدیریت وضعیت سرنخ‌ها",
        elements: ["کارت KPI فروش تومانی", "فیلتر مراحل مذاکره", "کادر جست‌وجو", "کارت فرصت فروش و دکمه مرحله بعد"],
      },
      {
        name: "ثبت فرصت فروش جدید",
        purpose: "ثبت سریع مشخصات مشتری، شرکت، مبلغ معامله و یادداشت پیگیری",
        elements: ["فرم مشتری و شرکت", "فیلد مبلغ تومانی", "انتخاب مرحله مذاکره"],
      },
    ],
    features: [
      "محاسبه آنی ارزش کل قیف فروش و قراردادهای موفق به تومان",
      "فیلتر بر اساس مراحل قیف فروش و جست‌وجو در نام مشتری و یادداشت",
      "ارتقای مرحله هر سرنخ با ۱ کلیک و ثبت تاریخ شمسی آخرین پیگیری",
      "فرم مودال ثبت سرنخ جدید با ذخیره ماندگار",
    ],
    dataModel: [
      {
        entity: "Deal",
        fields: [
          { name: "customer", type: "string" },
          { name: "company", type: "string" },
          { name: "amount", type: "number" },
          { name: "stage", type: "string" },
        ],
      },
    ],
    needsBackend: false,
    backendReason: "به صورت فوری در مرورگر اجرا و ذخیره می‌شود و در صورت نیاز به استفاده تیمی قابل اتصال به دیتابیس ابری است.",
    devicePermissions: [],
    designNotes: "سبک رسمی شرکتی و داده‌محور با کارت‌های KPI واضح و سلسله‌مراتب خوانا.",
    designStyle: "corporate-formal",
    valueProposition: "افزایش نرخ تبدیل سرنخ‌ها و جلوگیری از فراموش شدن پیگیری مشتریان",
    userFlows: ["داشبورد و قیف فروش ← ثبت فرصت فروش جدید"],
    sampleContent: ["پخش دارویی رازی", "آکادمی زبان آینده", "بازرگانی اطلس"],
    primaryColor: "#2563eb",
    starterKitId: "sales-crm",
    businessModules: [],
  },
  libraries: ["lucide-react"],
  files: [
    { path: "src/data.ts", content: DATA_TS },
    { path: "src/App.tsx", content: APP_TSX },
  ],
};
