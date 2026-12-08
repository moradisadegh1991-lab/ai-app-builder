"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { BLUEPRINT_SELECT_EVENT, COMMERCIAL_BLUEPRINTS } from "@/lib/blueprints";
import { formatLocalizedNumber, formatLocalizedToman, formatLocalizedUsd, pickLang, type AppLanguage } from "@/lib/i18n";
import { Icon } from "./ui/Icon";

type ScenarioId = "shop" | "booking" | "field-report";
type ViewMode = "preview" | "agents" | "code";

interface ScenarioMeta {
  id: ScenarioId;
  tabLabel: string;
  projectTitle: string;
  badge: string;
  codeFile: string;
  codeSnippet: string;
  ideaPrompt?: string;
}

const SCENARIOS: Record<AppLanguage, ScenarioMeta[]> = {
  fa: [
    {
      id: "shop",
      tabLabel: "فروشگاه آنلاین",
      projectTitle: "فروشگاه آنلاین برگ‌سبز",
      badge: "وب‌سایت + دیتابیس",
      codeFile: "src/pages/Storefront.tsx",
      codeSnippet: `export default function Storefront() {
  const [cart, setCart] = useState<CartItem[]>([]);
  const total = cart.reduce((s, i) => s + i.price * i.qty, 0);

  return (
    <main dir="rtl" className="mx-auto max-w-5xl p-6">
      <Header badge={formatToman(total)} count={cart.length} />
      <ProductGrid onAdd={(item) => addToCart(setCart, item)} />
    </main>
  );
}`,
    },
    {
      id: "booking",
      tabLabel: "نوبت‌دهی کلینیک",
      projectTitle: "سامانه نوبت‌دهی نوبت‌یار",
      badge: "وب‌سایت خدماتی",
      codeFile: "src/pages/BookingFlow.tsx",
      codeSnippet: `export default function BookingFlow() {
  const [slot, setSlot] = useState("۱۶:۳۰");
  const today = formatJalali(new Date(), "long");

  return (
    <section dir="rtl" className="rounded-2xl p-6">
      <h2>رزرو نوبت آنلاین · {today}</h2>
      <TimeSlotPicker selected={slot} onSelect={setSlot} />
    </section>
  );
}`,
    },
    {
      id: "field-report",
      tabLabel: "اپ گزارش میدانی",
      projectTitle: "اپ اندروید بازرسی روزمند",
      badge: "خروجی Android APK",
      codeFile: "src/screens/DailyChecklist.tsx",
      codeSnippet: `export default function DailyChecklist() {
  const [items, setItems] = useState(() => loadJSON("checks", SEED));
  const progress = Math.round((doneCount(items) / items.length) * 100);

  return (
    <div dir="rtl" className="min-h-dvh p-4">
      <ProgressHeader percent={progress} />
      <Checklist items={items} onToggle={toggleItem} />
    </div>
  );
}`,
    },
  ],
  ar: [
    {
      id: "shop",
      tabLabel: "متجر إلكتروني",
      projectTitle: "متجر القهوة المختصة",
      badge: "موقع ويب + قاعدة بيانات",
      codeFile: "src/pages/Storefront.tsx",
      ideaPrompt:
        "موقع متجر إلكتروني عصري لبيع القهوة المختصة مع تصنيفات وبحث فوري وسلة تسوّق جانبية ونموذج تسجيل الطلب ولوحة متابعة حالة الطلبات.",
      codeSnippet: `export default function Storefront() {
  const [cart, setCart] = useState<CartItem[]>([]);
  const total = cart.reduce((s, i) => s + i.price * i.qty, 0);

  return (
    <main dir="rtl" className="mx-auto max-w-5xl p-6">
      <Header badge={formatPrice(total)} count={cart.length} />
      <ProductGrid onAdd={(item) => addToCart(setCart, item)} />
    </main>
  );
}`,
    },
    {
      id: "booking",
      tabLabel: "حجز مواعيد العيادة",
      projectTitle: "منصة حجز مواعيد نوبت‌يار",
      badge: "موقع خدمات",
      codeFile: "src/pages/BookingFlow.tsx",
      ideaPrompt:
        "نظام حجز مواعيد إلكتروني احترافي لعيادة أو صالون مع عرض الخدمات والأسعار واختيار اليوم والوقت ولوحة إدارة وتأكيد المواعيد.",
      codeSnippet: `export default function BookingFlow() {
  const [slot, setSlot] = useState("16:30");
  const today = formatLocalDate(new Date(), "long");

  return (
    <section dir="rtl" className="rounded-2xl p-6">
      <h2>حجز موعد إلكتروني · {today}</h2>
      <TimeSlotPicker selected={slot} onSelect={setSlot} />
    </section>
  );
}`,
    },
    {
      id: "field-report",
      tabLabel: "تطبيق التفتيش الميداني",
      projectTitle: "تطبيق أندرويد للتفتيش اليومي",
      badge: "ملف Android APK",
      codeFile: "src/screens/DailyChecklist.tsx",
      ideaPrompt:
        "تطبيق أندرويد يعمل دون إنترنت لتسجيل تقارير التفتيش الميداني اليومي مع قوائم فحص بالأولويات وملاحظات فنية ومؤشر التقدم اليومي.",
      codeSnippet: `export default function DailyChecklist() {
  const [items, setItems] = useState(() => loadJSON("checks", SEED));
  const progress = Math.round((doneCount(items) / items.length) * 100);

  return (
    <div dir="rtl" className="min-h-dvh p-4">
      <ProgressHeader percent={progress} />
      <Checklist items={items} onToggle={toggleItem} />
    </div>
  );
}`,
    },
  ],
  en: [
    {
      id: "shop",
      tabLabel: "Online Store",
      projectTitle: "GreenLeaf Coffee Store",
      badge: "Website + Database",
      codeFile: "src/pages/Storefront.tsx",
      ideaPrompt:
        "A modern online specialty coffee storefront with categories, instant search, slide-out shopping cart, customer checkout, and order tracking dashboard.",
      codeSnippet: `export default function Storefront() {
  const [cart, setCart] = useState<CartItem[]>([]);
  const total = cart.reduce((s, i) => s + i.price * i.qty, 0);

  return (
    <main className="mx-auto max-w-5xl p-6">
      <Header badge={formatUsd(total)} count={cart.length} />
      <ProductGrid onAdd={(item) => addToCart(setCart, item)} />
    </main>
  );
}`,
    },
    {
      id: "booking",
      tabLabel: "Clinic Booking",
      projectTitle: "CareSlot Booking Portal",
      badge: "Service Portal",
      codeFile: "src/pages/BookingFlow.tsx",
      ideaPrompt:
        "A professional online appointment booking portal for a clinic or salon with services, pricing, date and time-slot picker, and an admin schedule dashboard.",
      codeSnippet: `export default function BookingFlow() {
  const [slot, setSlot] = useState("16:30");
  const today = formatLocalDate(new Date(), "long");

  return (
    <section className="rounded-2xl p-6">
      <h2>Online Appointment · {today}</h2>
      <TimeSlotPicker selected={slot} onSelect={setSlot} />
    </section>
  );
}`,
    },
    {
      id: "field-report",
      tabLabel: "Field Report App",
      projectTitle: "FieldCheck Android App",
      badge: "Android APK Output",
      codeFile: "src/screens/DailyChecklist.tsx",
      ideaPrompt:
        "An offline-first Android app for daily site inspection and field reports with prioritized checklists, technical notes, and shift progress tracking.",
      codeSnippet: `export default function DailyChecklist() {
  const [items, setItems] = useState(() => loadJSON("checks", SEED));
  const progress = Math.round((doneCount(items) / items.length) * 100);

  return (
    <div className="min-h-dvh p-4">
      <ProgressHeader percent={progress} />
      <Checklist items={items} onToggle={toggleItem} />
    </div>
  );
}`,
    },
  ],
};

const SHOP_PRODUCTS: Record<
  AppLanguage,
  { id: string; name: string; category: string; priceToman: number; priceUsd: number }[]
> = {
  fa: [
    { id: "p1", name: "دانه قهوه عربیکا ویژه", category: "تازه‌برشت", priceToman: 485_000, priceUsd: 18 },
    { id: "p2", name: "فرنچ‌پرس استیل دوجداره", category: "تجهیزات دم‌آوری", priceToman: 1_290_000, priceUsd: 39 },
    { id: "p3", name: "بسته نمونه ۳ طعم تخصصی", category: "پیشنهاد اقتصادی", priceToman: 640_000, priceUsd: 24 },
  ],
  ar: [
    { id: "p1", name: "حبوب قهوة أرابيكا مختصة", category: "محمّصة حديثاً", priceToman: 485_000, priceUsd: 18 },
    { id: "p2", name: "إبريق فرنش برس ستانلس مزدوج", category: "أدوات التخمير", priceToman: 1_290_000, priceUsd: 39 },
    { id: "p3", name: "حزمة تذوّق ٣ نكهات مختصة", category: "عرض اقتصادي", priceToman: 640_000, priceUsd: 24 },
  ],
  en: [
    { id: "p1", name: "Single-Origin Arabica Beans", category: "Fresh Roast", priceToman: 485_000, priceUsd: 18 },
    { id: "p2", name: "Double-Wall Steel French Press", category: "Brewing Gear", priceToman: 1_290_000, priceUsd: 39 },
    { id: "p3", name: "3-Roast Specialty Tasting Pack", category: "Value Bundle", priceToman: 640_000, priceUsd: 24 },
  ],
};

const BOOKING_SLOTS: Record<AppLanguage, string[]> = {
  fa: ["۱۰:۳۰", "۱۲:۰۰", "۱۶:۳۰", "۱۸:۰۰"],
  ar: ["١٠:٣٠", "١٢:٠٠", "١٦:٣٠", "١٨:٠٠"],
  en: ["10:30", "12:00", "16:30", "18:00"],
};

const FIELD_TASKS: Record<AppLanguage, string[]> = {
  fa: [
    "بازرسی ایمنی تابلو برق اصلی",
    "کنترل فشار خط انتقال شماره ۲",
    "ثبت گزارش تحویل شیفت عصر",
  ],
  ar: [
    "فحص السلامة للوحة الكهرباء الرئيسية",
    "فحص ضغط خط النقل رقم ٢",
    "تسجيل تقرير تسليم الوردية المسائية",
  ],
  en: [
    "Main electrical panel safety inspection",
    "Verify transfer line #2 pressure gauge",
    "Submit evening shift handover report",
  ],
};

/** Interactive multi-scenario studio showcase; explicitly marked as sample UI. */
export function ProductPreview() {
  const { lang } = useLanguage();
  const [scenarioId, setScenarioId] = useState<ScenarioId>("shop");
  const [view, setView] = useState<ViewMode>("preview");
  const [cartIds, setCartIds] = useState<string[]>(["p1"]);
  const [selectedSlotIdx, setSelectedSlotIdx] = useState(2);
  const [booked, setBooked] = useState(false);
  const [done, setDone] = useState([true, true, false]);

  const scenarios = SCENARIOS[lang];
  const scenario = scenarios.find((s) => s.id === scenarioId) ?? scenarios[0]!;
  const blueprint = COMMERCIAL_BLUEPRINTS.find((b) => b.id === scenarioId);
  const products = SHOP_PRODUCTS[lang];
  const slots = BOOKING_SLOTS[lang];
  const selectedSlot = slots[selectedSlotIdx] ?? slots[2]!;
  const fieldTasks = FIELD_TASKS[lang];

  const isEn = lang === "en";
  const arrowForward = isEn ? "arrow-right" : "arrow-left";
  const chevronForward = isEn ? "chevron-right" : "chevron-left";

  function loadIntoComposer() {
    if (!blueprint) return;
    window.dispatchEvent(
      new CustomEvent(BLUEPRINT_SELECT_EVENT, {
        detail: { idea: scenario.ideaPrompt ?? blueprint.idea, kind: blueprint.kind },
      }),
    );
  }

  const cartProducts = products.filter((p) => cartIds.includes(p.id));
  const cartTotalToman = cartProducts.reduce((sum, p) => sum + p.priceToman, 0);
  const cartTotalUsd = cartProducts.reduce((sum, p) => sum + p.priceUsd, 0);
  const formattedCartTotal =
    lang === "fa" ? formatLocalizedToman(cartTotalToman, lang) : formatLocalizedUsd(cartTotalUsd, lang);

  return (
    <div className="product-showcase">
      <div className="showcase-caption flex-wrap gap-3">
        <div
          className="flex flex-wrap items-center gap-2"
          role="tablist"
          aria-label={pickLang(lang, "نمونه محصولات ساخته‌شده", "نماذج المنتجات المبنية", "Sample generated products")}
        >
          {scenarios.map((item) => {
            const active = item.id === scenarioId;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setScenarioId(item.id);
                  setBooked(false);
                }}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                  active
                    ? "border-primary bg-primary text-primary-fg shadow-xs"
                    : "border-line bg-surface text-fg-2 hover:border-primary-line hover:text-fg"
                }`}
              >
                {item.tabLabel}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={loadIntoComposer}
          className="inline-flex items-center gap-1.5 rounded-full border border-primary-line bg-primary-soft px-3.5 py-1.5 text-xs font-bold text-primary-soft-fg transition hover:bg-primary hover:text-primary-fg"
        >
          <Icon name="sparkles" size={13} />
          {pickLang(lang, "ساخت مشابه این محصول", "ابنِ منتجاً مشابهاً", "Build similar product")}
          <Icon name={arrowForward} size={13} />
        </button>
      </div>

      <div className="studio-preview">
        <div className="studio-toolbar">
          <div className="window-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
          <span className="studio-project-name">
            <Icon name="folder" size={15} /> {scenario.projectTitle}
          </span>
          <span className="studio-demo-label">
            {scenario.badge} · {pickLang(lang, "نمایش تعاملی", "معاينة تفاعلية", "Interactive Demo")}
          </span>
        </div>

        <div className="studio-body">
          <aside
            className="studio-agent-list"
            aria-label={pickLang(lang, "نقش‌های تیم در نمونه", "أدوار الفريق في النموذج", "Team roles in sample")}
          >
            <div className="studio-team-title">
              <span className="studio-ai-mark">
                <Icon name="sparkles" size={17} />
              </span>
              <div>
                <strong>{pickLang(lang, "تیم هوش مصنوعی", "فريق الذكاء الاصطناعي", "AI Engineering Team")}</strong>
                <small>{pickLang(lang, "هماهنگ و مرحله‌به‌مرحله", "منسّق خطوة بخطوة", "Coordinated step by step")}</small>
              </div>
            </div>
            {[
              {
                label: pickLang(lang, "معمار محصول", "مهندس المنتج", "Product Architect"),
                text: pickLang(lang, "نیازمندی‌ها و مدل داده", "المتطلبات ونموذج البيانات", "Specs & data model"),
                icon: "layers" as const,
              },
              {
                label: pickLang(lang, "طراح UI/UX", "مصمّم UI/UX", "UI/UX Designer"),
                text: pickLang(lang, "طراحی راست‌به‌چپ مدرن", "تصميم عصري متجاوب", "Modern responsive UI"),
                icon: "pencil" as const,
              },
              {
                label: pickLang(lang, "توسعه‌دهنده فول‌استک", "مطوّر فول ستاك", "Full-Stack Engineer"),
                text: pickLang(lang, "رابط کاربری، API و دیتابیس", "الواجهة والـ API وقاعدة البيانات", "Frontend, API & DB"),
                icon: "code" as const,
              },
              {
                label: pickLang(lang, "ارزیاب و خطایاب", "المراجع ومصحّح الأخطاء", "QA & Auto-Heal"),
                text: pickLang(lang, "تست خودکار و تضمین بیلد", "اختبار تلقائي وضمان البناء", "Automated checks & build"),
                icon: "shield" as const,
              },
            ].map((agent, i) => (
              <div key={agent.label} className={`studio-agent ${i === 2 ? "is-selected" : ""}`}>
                <span className="studio-agent-icon">
                  <Icon name={agent.icon} size={17} />
                </span>
                <div>
                  <strong>{agent.label}</strong>
                  <small>{agent.text}</small>
                </div>
                <span className="studio-agent-node" />
              </div>
            ))}
            <div className="studio-note">
              <Icon name="git-branch" size={15} />
              <span>
                {pickLang(
                  lang,
                  <>
                    سورس‌کد استاندارد،
                    <br />
                    در مخزن GitHub شما.
                  </>,
                  <>
                    شيفرة قياسية نظيفة،
                    <br />
                    في مستودع GitHub الخاص بك.
                  </>,
                  <>
                    Standard source code,
                    <br />
                    in your own GitHub repo.
                  </>,
                )}
              </span>
            </div>
          </aside>

          <div className="studio-canvas">
            <div className="canvas-toolbar">
              <div
                className="preview-switch"
                role="group"
                aria-label={pickLang(lang, "نمای نمونه", "طريقة عرض النموذج", "Preview mode")}
              >
                <button type="button" aria-pressed={view === "preview"} onClick={() => setView("preview")}>
                  <Icon name="eye" size={14} />
                  {pickLang(lang, "پیش‌نمایش زنده", "معاينة حية", "Live Preview")}
                </button>
                <button type="button" aria-pressed={view === "agents"} onClick={() => setView("agents")}>
                  <Icon name="activity" size={14} />
                  {pickLang(lang, "گزارش تیم", "تقرير الفريق", "Agent Log")}
                </button>
                <button type="button" aria-pressed={view === "code"} onClick={() => setView("code")}>
                  <Icon name="code" size={14} />
                  {pickLang(lang, "کد خروجی", "الشيفرة", "Source Code")}
                </button>
              </div>
              <Icon name={scenarioId === "field-report" ? "smartphone" : "monitor"} size={15} className="text-muted" />
            </div>

            {view === "preview" && scenarioId === "shop" && (
              <div className="demo-app">
                <div className="demo-app-top">
                  <span className="demo-app-brand">
                    <span /> {pickLang(lang, "فروشگاه برگ‌سبز", "متجر الورقة الخضراء", "GreenLeaf Roasters")}
                  </span>
                  <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary-soft-fg">
                    {pickLang(
                      lang,
                      `سبد خرید: ${formatLocalizedNumber(cartIds.length, lang)} کالا · ${formattedCartTotal}`,
                      `السلة: ${formatLocalizedNumber(cartIds.length, lang)} منتجات · ${formattedCartTotal}`,
                      `Cart: ${formatLocalizedNumber(cartIds.length, lang)} item${cartIds.length === 1 ? "" : "s"} · ${formattedCartTotal}`,
                    )}
                  </span>
                </div>
                <span className="demo-greeting">
                  {pickLang(
                    lang,
                    "ارسال فوری به سراسر کشور · پرداخت آنلاین",
                    "شحن سريع لجميع المناطق · دفع إلكتروني",
                    "Fast nationwide delivery · Online checkout",
                  )}
                </span>
                <h3>
                  {pickLang(
                    lang,
                    "قهوهٔ تازه‌برشت مستقیم از رُستری",
                    "قهوة محمّصة طازجة مباشرة من المحمصة",
                    "Freshly roasted specialty coffee from our roastery",
                  )}
                </h3>
                <p>
                  {pickLang(
                    lang,
                    "روی محصولات کلیک کنید تا عملکرد زندهٔ سبد خرید نمونه را امتحان کنید:",
                    "انقر على المنتجات لتجربة سلة التسوّق التفاعلية:",
                    "Click products below to try the interactive sample shopping cart:",
                  )}
                </p>
                <div className="mt-4 space-y-2.5">
                  {products.map((item) => {
                    const inCart = cartIds.includes(item.id);
                    const priceText =
                      lang === "fa" ? formatLocalizedToman(item.priceToman, lang) : formatLocalizedUsd(item.priceUsd, lang);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() =>
                          setCartIds((curr) =>
                            curr.includes(item.id) ? curr.filter((x) => x !== item.id) : [...curr, item.id],
                          )
                        }
                        className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-start transition ${
                          inCart
                            ? "border-primary bg-primary-soft/60"
                            : "border-line bg-surface hover:border-primary-line"
                        }`}
                      >
                        <div>
                          <div className="text-xs font-bold text-fg">{item.name}</div>
                          <div className="mt-0.5 text-[11px] text-muted">{item.category}</div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-extrabold text-fg">{priceText}</span>
                          <span
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                              inCart ? "bg-primary text-primary-fg" : "bg-surface-3 text-fg-2"
                            }`}
                          >
                            {inCart
                              ? pickLang(lang, "✓ در سبد", "✓ في السلة", "✓ In Cart")
                              : pickLang(lang, "+ افزودن", "+ إضافة", "+ Add")}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {view === "preview" && scenarioId === "booking" && (
              <div className="demo-app">
                <div className="demo-app-top">
                  <span className="demo-app-brand">
                    <span /> {pickLang(lang, "کلینیک تخصصی نوبت‌یار", "عيادة نوبت‌يار التخصصية", "CareSlot Dermatology Clinic")}
                  </span>
                  <span className="badge badge-success">
                    {pickLang(lang, "تقویم شمسی فعال", "التقويم الفوري مفعّل", "Live Calendar Active")}
                  </span>
                </div>
                <span className="demo-greeting">
                  {pickLang(lang, "رزرو آنلاین بدون تماس تلفنی", "حجز إلكتروني فوري دون مكالمات", "Instant online booking with no phone calls")}
                </span>
                <h3>
                  {pickLang(
                    lang,
                    "انتخاب ساعت مراجعه — سه‌شنبه ۱۴ آذر",
                    "اختر وقت الموعد — الثلاثاء ١٤ ديسمبر",
                    "Choose Appointment Time — Tuesday, Dec 14",
                  )}
                </h3>
                <p>
                  {pickLang(
                    lang,
                    "یک ساعت آزاد را انتخاب کنید و دکمهٔ ثبت نوبت را بزنید:",
                    "اختر وقتاً متاحاً ثم اضغط على تأكيد الحجز:",
                    "Select an available slot and confirm your booking:",
                  )}
                </p>
                <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {slots.map((slot, idx) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => {
                        setSelectedSlotIdx(idx);
                        setBooked(false);
                      }}
                      className={`rounded-xl border py-2.5 text-center text-xs font-bold transition ${
                        selectedSlotIdx === idx
                          ? "border-primary bg-primary text-primary-fg"
                          : "border-line bg-surface text-fg hover:border-primary-line"
                      }`}
                    >
                      {pickLang(lang, `ساعت ${slot}`, `الساعة ${slot}`, slot)}
                    </button>
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 p-3.5">
                  <div className="text-xs">
                    <div className="font-bold text-fg">
                      {pickLang(lang, "مشاوره تخصصی پوست و زیبایی", "استشارة جلدية وتجميلية متخصصة", "Specialist Dermatology Consultation")}
                    </div>
                    <div className="mt-0.5 text-muted">
                      {pickLang(
                        lang,
                        `ساعت انتخابی: ${selectedSlot} · تعرفه: ۳۵۰٬۰۰۰ تومان`,
                        `الوقت المختار: ${selectedSlot} · الرسوم: $45`,
                        `Selected time: ${selectedSlot} · Fee: $45`,
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBooked(true)}
                    className="btn-primary btn-sm"
                  >
                    {booked
                      ? pickLang(lang, "✓ نوبت ثبت شد", "✓ تم تأكيد الموعد", "✓ Appointment Booked")
                      : pickLang(lang, "ثبت قطعی نوبت", "تأكيد الحجز", "Confirm Booking")}
                  </button>
                </div>
              </div>
            )}

            {view === "preview" && scenarioId === "field-report" && (
              <div className="demo-app">
                <div className="demo-app-top">
                  <span className="demo-app-brand">
                    <span /> {pickLang(lang, "اپ اندروید روزمند", "تطبيق أندرويد للتفتيش", "FieldCheck Android App")}
                  </span>
                  <span className="demo-avatar">{pickLang(lang, "م", "م", "M")}</span>
                </div>
                <span className="demo-greeting">
                  {pickLang(
                    lang,
                    "حالت آفلاین فعال · ذخیره روی گوشی",
                    "الوضع دون إنترنت مفعّل · حفظ محلي على الهاتف",
                    "Offline mode active · Stored locally on device",
                  )}
                </span>
                <h3>{pickLang(lang, "چک‌لیست بازرسی روزانه", "قائمة التفتيش اليومي", "Daily Inspection Checklist")}</h3>
                <div className="demo-progress">
                  <div>
                    <span>{pickLang(lang, "پیشرفت شیفت امروز", "تقدم وردية اليوم", "Today's shift progress")}</span>
                    <strong>
                      {pickLang(
                        lang,
                        `${formatLocalizedNumber(done.filter(Boolean).length, lang)} از ${formatLocalizedNumber(fieldTasks.length, lang)} تکمیل شده`,
                        `${formatLocalizedNumber(done.filter(Boolean).length, lang)} من ${formatLocalizedNumber(fieldTasks.length, lang)} مكتمل`,
                        `${formatLocalizedNumber(done.filter(Boolean).length, lang)} of ${formatLocalizedNumber(fieldTasks.length, lang)} completed`,
                      )}
                    </strong>
                  </div>
                  <span className="demo-progress-track">
                    <i style={{ width: `${(done.filter(Boolean).length / fieldTasks.length) * 100}%` }} />
                  </span>
                </div>
                <div className="demo-tasks">
                  {fieldTasks.map((task, i) => (
                    <button
                      type="button"
                      key={task}
                      aria-pressed={done[i]}
                      onClick={() =>
                        setDone((current) => current.map((value, index) => (index === i ? !value : value)))
                      }
                    >
                      <span className={done[i] ? "demo-check is-done" : "demo-check"}>
                        {done[i] && <Icon name="check" size={11} />}
                      </span>
                      <span className={done[i] ? "demo-task-done" : ""}>{task}</span>
                      <Icon name={chevronForward} size={12} />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {view === "agents" && (
              <div className="demo-app space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm font-extrabold text-fg">
                    {pickLang(
                      lang,
                      `خلاصهٔ تحویل تیم ۶ ایجنت برای «${scenario.projectTitle}»`,
                      `ملخص تسليم فريق الوكلاء الـ٦ لمشروع «${scenario.projectTitle}»`,
                      `6-Agent delivery report for “${scenario.projectTitle}”`,
                    )}
                  </strong>
                  <span className="badge badge-success">
                    {pickLang(lang, "آمادهٔ انتشار", "جاهز للنشر", "Ready to Ship")}
                  </span>
                </div>
                {[
                  {
                    role: pickLang(lang, "۰۱ · معمار محصول", "٠١ · مهندس المنتج", "01 · Product Architect"),
                    detail: pickLang(
                      lang,
                      "تدوین ۴ صفحهٔ کلیدی، مدل داده و جریان کاربری بدون ابهام",
                      "تصميم ٤ شاشات رئيسية ونموذج البيانات وتدفق المستخدم بوضوح",
                      "Defined 4 core screens, data schema, and clear user flows",
                    ),
                  },
                  {
                    role: pickLang(lang, "۰۲ · طراح تجربه کاربری", "٠٢ · مصمّم تجربة المستخدم", "02 · UI/UX Designer"),
                    detail: pickLang(
                      lang,
                      "چیدمان راست‌به‌چپ، سلسله‌مراتب دکمه‌ها، حالت موبایل و تاریک",
                      "تخطيط RTL عصري، تسلسل واضح للأزرار، ودعم الهاتف والوضع الداكن",
                      "Responsive layout hierarchy, mobile ergonomics, and dark mode",
                    ),
                  },
                  {
                    role: pickLang(lang, "۰۳ و ۰۴ · فرانت‌اند و بک‌اند", "٠٣ و ٠٤ · الواجهة والخلفية", "03 & 04 · Frontend & Backend"),
                    detail: pickLang(
                      lang,
                      "پیاده‌سازی موازی رابط React 19 و API سرور با تایپ‌اسکریپت",
                      "تنفيذ متوازٍ لواجهة React 19 وخادم API بلغة TypeScript",
                      "Parallel React 19 UI and typed backend API implementation",
                    ),
                  },
                  {
                    role: pickLang(lang, "۰۵ و ۰۶ · ارزیاب و خطایاب", "٠٥ و ٠٦ · المراجعة والإصلاح", "05 & 06 · QA & Auto-Heal"),
                    detail: pickLang(
                      lang,
                      "تست صحت تایپ‌ها، بیلد بدون خطا و تطبیق کامل با نیازمندی‌ها",
                      "فحص الأنواع، بناء خالٍ من الأخطاء، ومطابقة كاملة للمتطلبات",
                      "TypeScript verification, zero-error build, and full spec compliance",
                    ),
                  },
                ].map((step) => (
                  <div key={step.role} className="flex items-start gap-3 rounded-xl border border-line bg-surface-2 p-3 text-xs">
                    <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-success text-white">
                      <Icon name="check" size={11} strokeWidth={3} />
                    </span>
                    <div>
                      <div className="font-bold text-fg">{step.role}</div>
                      <div className="mt-0.5 text-muted">{step.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {view === "code" && (
              <div className="demo-code" dir="ltr">
                <span className="demo-file">
                  <Icon name="file" size={14} /> {scenario.codeFile}
                </span>
                <pre>
                  <code>{scenario.codeSnippet}</code>
                </pre>
                <div className="demo-code-note">
                  <Icon name="git-branch" size={14} />
                  React 19 + TypeScript + Tailwind 4 · 100% Owned by You
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="showcase-footer">
        <span>
          <Icon name="smartphone" size={14} />
          {pickLang(lang, "واکنش‌گرا + خروجی APK اندروید", "متجاوب + تصدير Android APK", "Responsive Web + Android APK")}
        </span>
        <span>
          <Icon name="code" size={14} />
          {pickLang(lang, "کد استاندارد و قابل توسعه", "شيفرة قياسية قابلة للتوسّع", "Clean, Extensible Source Code")}
        </span>
        <span>
          <Icon name="globe" size={14} />
          {pickLang(lang, "تقویم شمسی و واحد پولی تومان", "دعم كامل للعربية وRTL", "Native RTL & LTR Localization")}
        </span>
      </div>
    </div>
  );
}
