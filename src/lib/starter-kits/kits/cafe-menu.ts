import type { StarterKitDefinition } from "../types";

const DATA_TS = `export interface MenuItem {
  id: string;
  name: string;
  category: "قهوه و بار گرم" | "نوشیدنی سرد" | "کیک و صبحانه" | "غذای اصلی";
  price: number;
  tag?: string;
  description: string;
}

export interface TableReservation {
  id: string;
  guestName: string;
  phone: string;
  guests: number;
  time: string;
  note: string;
}

export const CAFE_INFO = {
  name: "کافه رستوران دارچین",
  slogan: "برشته‌کاری تخصصی قهوه و طعم‌های دست‌ساز روزانه",
  hours: "هر روز ۸:۰۰ صبح تا ۲۳:۳۰ شب",
  address: "تهران، بلوار کریمخان، خیابان خردمند شمالی، پلاک ۴۲",
  phone: "۰۲۱-۸۸۳۲۴۵۹۰",
};

export const MENU_CATEGORIES = ["همه", "قهوه و بار گرم", "نوشیدنی سرد", "کیک و صبحانه", "غذای اصلی"] as const;

export const MENU_ITEMS: MenuItem[] = [
  {
    id: "m-1",
    name: "لاته کارامل نمکی دست‌ساز",
    category: "قهوه و بار گرم",
    price: 165_000,
    tag: "محبوب‌ترین",
    description: "اسپرسو دبل عربیکا با شیر تازه و سس کارامل خانگی.",
  },
  {
    id: "m-2",
    name: "دمی کمکس اتیوپی (تک‌خاستگاه)",
    category: "قهوه و بار گرم",
    price: 190_000,
    tag: "ویژه باریستا",
    description: "طعم‌یادهای مرکبات و یاس با برشت مدیوم-لایت تازه.",
  },
  {
    id: "m-3",
    name: "آیس موکا فندق",
    category: "نوشیدنی سرد",
    price: 175_000,
    description: "ترکیب شکلات تلخ بلژیکی، اسپرسو، یخ و سیروپ فندق بو داده.",
  },
  {
    id: "m-4",
    name: "موهیتو لیمو نعناع طبیعی",
    category: "نوشیدنی سرد",
    price: 140_000,
    description: "لیمو ترش تازه، برگ نعناع معطر و سودای خنک.",
  },
  {
    id: "m-5",
    name: "کروسان بادام و نوتلا تنوری",
    category: "کیک و صبحانه",
    price: 185_000,
    tag: "پخت روز",
    description: "خمیر هزارلا کره‌ای پخته‌شده در صبح همان روز با مغز فندق.",
  },
  {
    id: "m-6",
    name: "پاستا پنه آلفردو مرغ گریل",
    category: "غذای اصلی",
    price: 360_000,
    description: "سس خامه و پارمزان تازه با فیله مرغ مزه‌دار شده و قارچ.",
  },
];
`;

const APP_TSX = `import { useMemo, useState } from "react";
import { Calendar, CheckCircle2, Clock, MapPin, Minus, Phone, Plus, Search, ShoppingBag, Sparkles } from "lucide-react";
import { formatToman, toFaDigits } from "./lib/fa";
import { loadJSON, saveJSON } from "./lib/storage";
import { CAFE_INFO, MENU_CATEGORIES, MENU_ITEMS, type TableReservation } from "./data";

type Tab = "menu" | "reserve";
const RES_KEY = "cafe-reservations-v1";

export default function App() {
  const [tab, setTab] = useState<Tab>("menu");
  const [category, setCategory] = useState<string>("همه");
  const [query, setQuery] = useState("");
  const [tray, setTray] = useState<Record<string, number>>({});
  const [tableNo, setTableNo] = useState("۴");
  const [orderSent, setOrderSent] = useState(false);

  const [reservations, setReservations] = useState<TableReservation[]>(() => loadJSON<TableReservation[]>(RES_KEY, []));
  const [guestName, setGuestName] = useState("");
  const [phone, setPhone] = useState("");
  const [guests, setGuests] = useState(2);
  const [time, setTime] = useState("۱۹:۳۰");
  const [note, setNote] = useState("");
  const [reserveOk, setReserveOk] = useState(false);

  const visibleItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MENU_ITEMS.filter((item) => {
      const catOk = category === "همه" || item.category === category;
      const qOk = !q || item.name.toLowerCase().includes(q) || item.description.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [category, query]);

  const trayEntries = Object.entries(tray)
    .filter(([, qty]) => qty > 0)
    .map(([id, qty]) => ({ item: MENU_ITEMS.find((m) => m.id === id)!, qty }))
    .filter((entry) => Boolean(entry.item));

  const trayTotal = trayEntries.reduce((sum, e) => sum + e.item.price * e.qty, 0);
  const trayCount = trayEntries.reduce((sum, e) => sum + e.qty, 0);

  function updateQty(id: string, delta: number) {
    setOrderSent(false);
    setTray((prev) => {
      const next = (prev[id] ?? 0) + delta;
      if (next <= 0) {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      }
      return { ...prev, [id]: next };
    });
  }

  function submitReservation(e: React.FormEvent) {
    e.preventDefault();
    if (guestName.trim().length < 2 || phone.trim().length < 8) return;
    const next: TableReservation = {
      id: "TBL-" + String(101 + reservations.length),
      guestName: guestName.trim(),
      phone: phone.trim(),
      guests,
      time,
      note: note.trim(),
    };
    const updated = [next, ...reservations];
    setReservations(updated);
    saveJSON(RES_KEY, updated);
    setGuestName("");
    setPhone("");
    setNote("");
    setReserveOk(true);
  }

  return (
    <div className="min-h-screen bg-surface text-ink" dir="rtl">
      <header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3.5">
          <div>
            <h1 className="text-base font-black sm:text-lg">{CAFE_INFO.name}</h1>
            <p className="text-xs text-ink-muted">{CAFE_INFO.slogan}</p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTab("menu")}
              className={
                "rounded-full px-4 py-2 text-xs font-bold transition " +
                (tab === "menu" ? "bg-primary text-white" : "bg-surface-muted text-ink")
              }
            >
              منوی دیجیتال
            </button>
            <button
              type="button"
              onClick={() => setTab("reserve")}
              className={
                "rounded-full px-4 py-2 text-xs font-bold transition " +
                (tab === "reserve" ? "bg-primary text-white" : "bg-surface-muted text-ink")
              }
            >
              رزرو میز
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6">
        {tab === "menu" ? (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap gap-1.5">
                  {MENU_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={
                        "rounded-full border px-3 py-1.5 text-xs font-bold transition " +
                        (category === cat
                          ? "border-primary bg-primary text-white"
                          : "border-border bg-card text-ink-muted hover:text-ink")
                      }
                    >
                      {cat}
                    </button>
                  ))}
                </div>
                <div className="relative sm:w-56">
                  <Search size={14} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-ink-muted" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="جست‌وجو در منو…"
                    className="w-full rounded-full border border-border bg-card py-2 pr-8 pl-3 text-xs outline-none focus:border-primary"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {visibleItems.map((item) => {
                  const qty = tray[item.id] ?? 0;
                  return (
                    <article
                      key={item.id}
                      className="flex flex-col justify-between rounded-2xl border border-border bg-card p-4 shadow-xs"
                    >
                      <div>
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-ink-muted">{item.category}</span>
                          {item.tag && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                              <Sparkles size={10} />
                              {item.tag}
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm font-extrabold">{item.name}</h3>
                        <p className="mt-1 text-xs leading-6 text-ink-muted">{item.description}</p>
                      </div>
                      <div className="mt-4 flex items-center justify-between border-t border-border pt-3">
                        <span className="text-sm font-black text-primary">{formatToman(item.price)}</span>
                        {qty > 0 ? (
                          <div className="flex items-center gap-1.5 rounded-full bg-surface-muted p-1">
                            <button
                              type="button"
                              onClick={() => updateQty(item.id, 1)}
                              className="grid size-7 place-items-center rounded-full bg-primary text-white"
                            >
                              <Plus size={13} />
                            </button>
                            <span className="min-w-5 text-center text-xs font-extrabold">{toFaDigits(qty)}</span>
                            <button
                              type="button"
                              onClick={() => updateQty(item.id, -1)}
                              className="grid size-7 place-items-center rounded-full bg-card text-ink"
                            >
                              <Minus size={13} />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => updateQty(item.id, 1)}
                            className="inline-flex items-center gap-1 rounded-full bg-primary px-3.5 py-1.5 text-xs font-bold text-white"
                          >
                            <Plus size={13} />
                            افزودن
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>

            <aside className="h-fit space-y-4 rounded-2xl border border-border bg-card p-5 shadow-xs">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <h2 className="flex items-center gap-2 text-sm font-extrabold">
                  <ShoppingBag size={16} className="text-primary" />
                  سفارش میز
                </h2>
                <label className="flex items-center gap-1.5 text-xs text-ink-muted">
                  شماره میز:
                  <input
                    value={tableNo}
                    onChange={(e) => setTableNo(e.target.value)}
                    className="w-12 rounded-lg border border-border bg-surface px-2 py-1 text-center text-xs font-bold text-ink"
                  />
                </label>
              </div>

              {orderSent ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center text-xs font-bold text-emerald-900">
                  <CheckCircle2 size={22} className="mx-auto mb-2 text-emerald-600" />
                  سفارش میز {toFaDigits(tableNo)} به بار و آشپزخانه ارسال شد!
                </div>
              ) : trayEntries.length === 0 ? (
                <p className="py-4 text-center text-xs leading-6 text-ink-muted">
                  آیتم‌های دلخواهتان را از منو انتخاب کنید تا جمع کل و سفارش میز آماده شود.
                </p>
              ) : (
                <>
                  <ul className="space-y-2 text-xs">
                    {trayEntries.map(({ item, qty }) => (
                      <li key={item.id} className="flex items-center justify-between gap-2">
                        <span>
                          {item.name} × {toFaDigits(qty)}
                        </span>
                        <span className="font-bold">{formatToman(item.price * qty)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="flex items-center justify-between border-t border-border pt-3 text-sm font-black text-primary">
                    <span>جمع کل ({toFaDigits(trayCount)} مورد)</span>
                    <span>{formatToman(trayTotal)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTray({});
                      setOrderSent(true);
                    }}
                    className="w-full rounded-full bg-primary py-2.5 text-xs font-extrabold text-white"
                  >
                    ارسال سفارش به میز {toFaDigits(tableNo)}
                  </button>
                </>
              )}

              <div className="space-y-1.5 border-t border-border pt-3 text-[11px] text-ink-muted">
                <div className="flex items-center gap-1.5">
                  <Clock size={12} className="text-primary" />
                  {CAFE_INFO.hours}
                </div>
                <div className="flex items-center gap-1.5">
                  <MapPin size={12} className="text-primary" />
                  {CAFE_INFO.address}
                </div>
                <div className="flex items-center gap-1.5">
                  <Phone size={12} className="text-primary" />
                  {CAFE_INFO.phone}
                </div>
              </div>
            </aside>
          </div>
        ) : (
          <div className="mx-auto max-w-xl space-y-5">
            <section className="rounded-2xl border border-border bg-card p-5 shadow-xs">
              <h2 className="mb-3 flex items-center gap-2 text-base font-extrabold">
                <Calendar size={18} className="text-primary" />
                رزرو آنلاین میز
              </h2>
              {reserveOk && (
                <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-900">
                  رزرو میز شما با موفقیت ثبت شد! منتظر دیدار شما هستیم.
                </div>
              )}
              <form onSubmit={submitReservation} className="space-y-3">
                <input
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="نام و نام خانوادگی"
                  required
                  className="w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-xs outline-none focus:border-primary"
                />
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="شماره تماس"
                  required
                  className="w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-xs outline-none focus:border-primary"
                />
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-bold">تعداد نفرات</label>
                    <select
                      value={guests}
                      onChange={(e) => setGuests(Number(e.target.value))}
                      className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs"
                    >
                      {[1, 2, 3, 4, 5, 6, 8].map((n) => (
                        <option key={n} value={n}>
                          {toFaDigits(n)} نفر
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold">ساعت حضور</label>
                    <select
                      value={time}
                      onChange={(e) => setTime(e.target.value)}
                      className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs"
                    >
                      {["۱۰:۰۰", "۱۳:۳۰", "۱۷:۰۰", "۱۹:۳۰", "۲۱:۰۰"].map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={2}
                  placeholder="توضیحات اختیاری (مثلاً میز فضای باز یا جشن تولد)"
                  className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs outline-none focus:border-primary"
                />
                <button type="submit" className="w-full rounded-full bg-primary py-3 text-xs font-extrabold text-white">
                  ثبت رزرو میز
                </button>
              </form>
            </section>

            {reservations.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-sm font-extrabold">رزروهای ثبت‌شده شما</h3>
                {reservations.map((r) => (
                  <div key={r.id} className="flex items-center justify-between rounded-xl border border-border bg-card p-3.5 text-xs">
                    <div>
                      <div className="font-bold">{r.guestName} ({toFaDigits(r.guests)} نفر)</div>
                      <div className="text-ink-muted">ساعت {r.time} · {r.phone}</div>
                    </div>
                    <span className="font-mono font-bold text-primary">{toFaDigits(r.id)}</span>
                  </div>
                ))}
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
`;

export const CAFE_MENU_KIT: StarterKitDefinition = {
  id: "cafe-menu",
  title: "منوی دیجیتال کافه و رستوران",
  subtitle: "منوی QR دسته‌بندی‌شده با قیمت تومانی، ثبت سفارش روی میز و رزرو آنلاین میز",
  category: "commerce",
  badge: "QR منو",
  icon: "sparkles",
  kind: "website",
  defaultTemplate: "web",
  needsCloud: false,
  designStyle: "warm-friendly",
  primaryColor: "#c2410c",
  highlights: ["دسته‌بندی بار گرم، سرد، کیک و غذا", "سفارش مستقیم با شماره میز", "فرم رزرو میز با ساعت و تعداد نفرات"],
  screenNames: ["منوی دیجیتال و سفارش میز", "رزرو آنلاین میز"],
  idea: "یک وب‌سایت منوی دیجیتال کافه و رستوران با حس‌وحال گرم و صمیمی، دسته‌بندی نوشیدنی‌ها و غذاها به تومان، جست‌وجو، سبد سفارش روی میز و فرم رزرو آنلاین میز.",
  spec: {
    appName: "کافه رستوران دارچین",
    summary:
      "منوی دیجیتال مدرن و صمیمی برای کافه و رستوران با دسته‌بندی بار گرم، نوشیدنی سرد، کیک و غذای اصلی، سبد سفارش میز و رزرو آنلاین میز.",
    language: "fa",
    targetUsers: "مهمانان کافه و رستوران در سالن (اسکن QR) و مشتریان رزرو آنلاین",
    screens: [
      {
        name: "منوی دیجیتال و سفارش میز",
        purpose: "نمایش دسته‌بندی آیتم‌های منو، جست‌وجو و ارسال سفارش مستقیم به شماره میز",
        elements: ["فیلتر دسته‌بندی منو", "کادر جست‌وجو", "کارت آیتم منو با قیمت تومانی", "سبد سفارش میز"],
      },
      {
        name: "رزرو آنلاین میز",
        purpose: "ثبت رزرو میز با انتخاب تعداد نفرات، ساعت حضور و توضیحات مهمان",
        elements: ["فرم رزرو میز", "انتخاب تعداد نفرات و ساعت", "فهرست رزروهای ثبت‌شده"],
      },
    ],
    features: [
      "دسته‌بندی کامل منو با نشان‌های محبوب‌ترین و پخت روز",
      "جست‌وجوی سریع در نام و توضیحات آیتم‌ها",
      "سفارش مستقیم روی میز با محاسبه خودکار جمع کل تومانی",
      "رزرو آنلاین میز با ذخیره سابقه رزرو",
    ],
    dataModel: [
      {
        entity: "MenuItem",
        fields: [
          { name: "name", type: "string" },
          { name: "category", type: "string" },
          { name: "price", type: "number" },
        ],
      },
      {
        entity: "TableReservation",
        fields: [
          { name: "guestName", type: "string" },
          { name: "guests", type: "number" },
          { name: "time", type: "string" },
        ],
      },
    ],
    needsBackend: false,
    backendReason: "منوی دیجیتال و سفارش میز بدون نیاز به سرور اجرا می‌شود و قابل ارتقا به چاپگر آشپزخانه است.",
    devicePermissions: [],
    designNotes: "سبک گرم و صمیمی با پس‌زمینه کرم، گوشه‌های نرم و رنگ تراکوتا دلنشین.",
    designStyle: "warm-friendly",
    valueProposition: "جایگزین مدرن منوی کاغذی با به‌روزرسانی آنی قیمت‌ها و افزایش سرعت سفارش‌گیری",
    userFlows: ["منوی دیجیتال و سفارش میز ← رزرو آنلاین میز"],
    sampleContent: ["لاته کارامل نمکی", "دمی کمکس اتیوپی", "پاستا پنه آلفردو"],
    primaryColor: "#c2410c",
    starterKitId: "cafe-menu",
    businessModules: [],
  },
  libraries: ["lucide-react"],
  files: [
    { path: "src/data.ts", content: DATA_TS },
    { path: "src/App.tsx", content: APP_TSX },
  ],
};
