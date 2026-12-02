"use client";

import { useState } from "react";
import { BLUEPRINT_SELECT_EVENT, COMMERCIAL_BLUEPRINTS } from "@/lib/blueprints";
import { Icon } from "./ui/Icon";

type ScenarioId = "shop" | "booking" | "field-report";
type ViewMode = "preview" | "agents" | "code";

const SCENARIOS: {
  id: ScenarioId;
  tabLabel: string;
  projectTitle: string;
  badge: string;
  codeFile: string;
  codeSnippet: string;
}[] = [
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
];

const SHOP_PRODUCTS = [
  { id: "p1", name: "دانه قهوه عربیکا ویژه", category: "تازه‌برشت", price: 485_000 },
  { id: "p2", name: "فرنچ‌پرس استیل دوجداره", category: "تجهیزات دم‌آوری", price: 1_290_000 },
  { id: "p3", name: "بسته نمونه ۳ طعم تخصصی", category: "پیشنهاد اقتصادی", price: 640_000 },
];

const BOOKING_SLOTS = ["۱۰:۳۰", "۱۲:۰۰", "۱۶:۳۰", "۱۸:۰۰"];
const FIELD_TASKS = [
  "بازرسی ایمنی تابلو برق اصلی",
  "کنترل فشار خط انتقال شماره ۲",
  "ثبت گزارش تحویل شیفت عصر",
];

/** Interactive multi-scenario studio showcase; explicitly marked as sample UI. */
export function ProductPreview() {
  const [scenarioId, setScenarioId] = useState<ScenarioId>("shop");
  const [view, setView] = useState<ViewMode>("preview");
  const [cartIds, setCartIds] = useState<string[]>(["p1"]);
  const [selectedSlot, setSelectedSlot] = useState("۱۶:۳۰");
  const [booked, setBooked] = useState(false);
  const [done, setDone] = useState([true, true, false]);

  const scenario = SCENARIOS.find((s) => s.id === scenarioId) ?? SCENARIOS[0]!;
  const blueprint = COMMERCIAL_BLUEPRINTS.find((b) => b.id === scenarioId);

  function loadIntoComposer() {
    if (!blueprint) return;
    window.dispatchEvent(
      new CustomEvent(BLUEPRINT_SELECT_EVENT, {
        detail: { idea: blueprint.idea, kind: blueprint.kind },
      }),
    );
  }

  const cartTotal = SHOP_PRODUCTS.filter((p) => cartIds.includes(p.id)).reduce((sum, p) => sum + p.price, 0);

  return (
    <div className="product-showcase">
      <div className="showcase-caption flex-wrap gap-3">
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="نمونه محصولات ساخته‌شده">
          {SCENARIOS.map((item) => {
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
          ساخت مشابه این محصول
          <Icon name="arrow-left" size={13} />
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
          <span className="studio-demo-label">{scenario.badge} · نمایش تعاملی</span>
        </div>

        <div className="studio-body">
          <aside className="studio-agent-list" aria-label="نقش‌های تیم در نمونه">
            <div className="studio-team-title">
              <span className="studio-ai-mark">
                <Icon name="sparkles" size={17} />
              </span>
              <div>
                <strong>تیم هوش مصنوعی</strong>
                <small>هماهنگ و مرحله‌به‌مرحله</small>
              </div>
            </div>
            {[
              { label: "معمار محصول", text: "نیازمندی‌ها و مدل داده", icon: "layers" as const },
              { label: "طراح UI/UX", text: "طراحی راست‌به‌چپ مدرن", icon: "pencil" as const },
              { label: "توسعه‌دهنده فول‌استک", text: "رابط کاربری، API و دیتابیس", icon: "code" as const },
              { label: "ارزیاب و خطایاب", text: "تست خودکار و تضمین بیلد", icon: "shield" as const },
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
                سورس‌کد استاندارد،
                <br />
                در مخزن GitHub شما.
              </span>
            </div>
          </aside>

          <div className="studio-canvas">
            <div className="canvas-toolbar">
              <div className="preview-switch" role="group" aria-label="نمای نمونه">
                <button type="button" aria-pressed={view === "preview"} onClick={() => setView("preview")}>
                  <Icon name="eye" size={14} />
                  پیش‌نمایش زنده
                </button>
                <button type="button" aria-pressed={view === "agents"} onClick={() => setView("agents")}>
                  <Icon name="activity" size={14} />
                  گزارش تیم
                </button>
                <button type="button" aria-pressed={view === "code"} onClick={() => setView("code")}>
                  <Icon name="code" size={14} />
                  کد خروجی
                </button>
              </div>
              <Icon name={scenarioId === "field-report" ? "smartphone" : "monitor"} size={15} className="text-muted" />
            </div>

            {view === "preview" && scenarioId === "shop" && (
              <div className="demo-app">
                <div className="demo-app-top">
                  <span className="demo-app-brand">
                    <span /> فروشگاه برگ‌سبز
                  </span>
                  <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary-soft-fg">
                    سبد خرید: {cartIds.length.toLocaleString("fa-IR")} کالا · {cartTotal.toLocaleString("fa-IR")} تومان
                  </span>
                </div>
                <span className="demo-greeting">ارسال فوری به سراسر کشور · پرداخت آنلاین</span>
                <h3>قهوهٔ تازه‌برشت مستقیم از رُستری</h3>
                <p>روی محصولات کلیک کنید تا عملکرد زندهٔ سبد خرید نمونه را امتحان کنید:</p>
                <div className="mt-4 space-y-2.5">
                  {SHOP_PRODUCTS.map((item) => {
                    const inCart = cartIds.includes(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() =>
                          setCartIds((curr) =>
                            curr.includes(item.id) ? curr.filter((x) => x !== item.id) : [...curr, item.id],
                          )
                        }
                        className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-right transition ${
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
                          <span className="text-xs font-extrabold text-fg">
                            {item.price.toLocaleString("fa-IR")} تومان
                          </span>
                          <span
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                              inCart ? "bg-primary text-primary-fg" : "bg-surface-3 text-fg-2"
                            }`}
                          >
                            {inCart ? "✓ در سبد" : "+ افزودن"}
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
                    <span /> کلینیک تخصصی نوبت‌یار
                  </span>
                  <span className="badge badge-success">تقویم شمسی فعال</span>
                </div>
                <span className="demo-greeting">رزرو آنلاین بدون تماس تلفنی</span>
                <h3>انتخاب ساعت مراجعه — سه‌شنبه ۱۴ آذر</h3>
                <p>یک ساعت آزاد را انتخاب کنید و دکمهٔ ثبت نوبت را بزنید:</p>
                <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {BOOKING_SLOTS.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => {
                        setSelectedSlot(slot);
                        setBooked(false);
                      }}
                      className={`rounded-xl border py-2.5 text-center text-xs font-bold transition ${
                        selectedSlot === slot
                          ? "border-primary bg-primary text-primary-fg"
                          : "border-line bg-surface text-fg hover:border-primary-line"
                      }`}
                    >
                      ساعت {slot}
                    </button>
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 p-3.5">
                  <div className="text-xs">
                    <div className="font-bold text-fg">مشاوره تخصصی پوست و زیبایی</div>
                    <div className="mt-0.5 text-muted">ساعت انتخابی: {selectedSlot} · تعرفه: ۳۵۰٬۰۰۰ تومان</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBooked(true)}
                    className="btn-primary btn-sm"
                  >
                    {booked ? "✓ نوبت ثبت شد" : "ثبت قطعی نوبت"}
                  </button>
                </div>
              </div>
            )}

            {view === "preview" && scenarioId === "field-report" && (
              <div className="demo-app">
                <div className="demo-app-top">
                  <span className="demo-app-brand">
                    <span /> اپ اندروید روزمند
                  </span>
                  <span className="demo-avatar">م</span>
                </div>
                <span className="demo-greeting">حالت آفلاین فعال · ذخیره روی گوشی</span>
                <h3>چک‌لیست بازرسی روزانه</h3>
                <div className="demo-progress">
                  <div>
                    <span>پیشرفت شیفت امروز</span>
                    <strong>{done.filter(Boolean).length.toLocaleString("fa-IR")} از ۳ تکمیل شده</strong>
                  </div>
                  <span className="demo-progress-track">
                    <i style={{ width: `${(done.filter(Boolean).length / FIELD_TASKS.length) * 100}%` }} />
                  </span>
                </div>
                <div className="demo-tasks">
                  {FIELD_TASKS.map((task, i) => (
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
                      <Icon name="chevron-left" size={12} />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {view === "agents" && (
              <div className="demo-app space-y-3">
                <div className="flex items-center justify-between">
                  <strong className="text-sm font-extrabold text-fg">خلاصهٔ تحویل تیم ۶ ایجنت برای «{scenario.projectTitle}»</strong>
                  <span className="badge badge-success">آمادهٔ انتشار</span>
                </div>
                {[
                  { role: "۰۱ · معمار محصول", detail: "تدوین ۴ صفحهٔ کلیدی، مدل داده و جریان کاربری بدون ابهام" },
                  { role: "۰۲ · طراح تجربه کاربری", detail: "چیدمان راست‌به‌چپ، سلسله‌مراتب دکمه‌ها، حالت موبایل و تاریک" },
                  { role: "۰۳ و ۰۴ · فرانت‌اند و بک‌اند", detail: "پیاده‌سازی موازی رابط React 19 و API سرور با تایپ‌اسکریپت" },
                  { role: "۰۵ و ۰۶ · ارزیاب و خطایاب", detail: "تست صحت تایپ‌ها، بیلد بدون خطا و تطبیق کامل با نیازمندی‌ها" },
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
          واکنش‌گرا + خروجی APK اندروید
        </span>
        <span>
          <Icon name="code" size={14} />
          کد استاندارد و قابل توسعه
        </span>
        <span>
          <Icon name="globe" size={14} />
          تقویم شمسی و واحد پولی تومان
        </span>
      </div>
    </div>
  );
}
