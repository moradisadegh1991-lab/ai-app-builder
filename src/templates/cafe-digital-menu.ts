import { buildTemplateBaseFiles } from "./shared";
import type { PersianStarterTemplate } from "./types";

const APP_TSX = `import { useMemo, useState } from "react";
import { formatPersianNumber, formatToman } from "./utils/persian";

interface MenuItem {
  id: string;
  name: string;
  category: "قهوه تخصصی" | "نوشیدنی سرد" | "صبحانه و میان‌وعده";
  priceToman: number;
  note: string;
}

const MENU_ITEMS: MenuItem[] = [
  {
    id: "latte",
    name: "لاته عربیکا با شیر تازه",
    category: "قهوه تخصصی",
    priceToman: 135_000,
    note: "دبل اسپرسو، بافت شیر مخملی و عطر ملایم کارامل",
  },
  {
    id: "v60",
    name: "قهوه دمی تک‌خاستگاه اتیوپی",
    category: "قهوه تخصصی",
    priceToman: 165_000,
    note: "دم‌آوری دستی با طعم‌یاد میوه‌های استوایی",
  },
  {
    id: "mojito",
    name: "موهیتو نعنای تازه و لیمو",
    category: "نوشیدنی سرد",
    priceToman: 120_000,
    note: "تهیه‌شده با آب‌لیموی تازه و یخ خردشده",
  },
  {
    id: "iced-matcha",
    name: "آیس ماچا لاته عسلی",
    category: "نوشیدنی سرد",
    priceToman: 155_000,
    note: "پودر ماچای ژاپنی درجه‌یک با عسل طبیعی",
  },
  {
    id: "croissant",
    name: "کروسان کره‌ای پخت روز",
    category: "صبحانه و میان‌وعده",
    priceToman: 110_000,
    note: "ترد و لایه‌لایه، سرو گرم همراه با مربای خانگی",
  },
  {
    id: "cheesecake",
    name: "چیزکیک پسته و زعفران",
    category: "صبحانه و میان‌وعده",
    priceToman: 180_000,
    note: "تهیه‌شده با پسته رفسنجان و زعفران قائنات",
  },
];

const CATEGORIES = ["همه", "قهوه تخصصی", "نوشیدنی سرد", "صبحانه و میان‌وعده"] as const;

export default function App() {
  const [category, setCategory] = useState<string>("همه");
  const [tableNumber, setTableNumber] = useState<string>("۴");
  const [orderMap, setOrderMap] = useState<Record<string, number>>({});
  const [submittedCode, setSubmittedCode] = useState<string | null>(null);

  const visibleItems = useMemo(
    () => (category === "همه" ? MENU_ITEMS : MENU_ITEMS.filter((i) => i.category === category)),
    [category],
  );

  const selectedItems = useMemo(
    () =>
      Object.entries(orderMap)
        .filter(([, count]) => count > 0)
        .map(([id, count]) => {
          const found = MENU_ITEMS.find((m) => m.id === id);
          return found ? { item: found, count } : null;
        })
        .filter((entry): entry is { item: MenuItem; count: number } => entry !== null),
    [orderMap],
  );

  const totalToman = useMemo(
    () => selectedItems.reduce((sum, entry) => sum + entry.item.priceToman * entry.count, 0),
    [selectedItems],
  );

  function updateQty(id: string, delta: number) {
    setSubmittedCode(null);
    setOrderMap((prev) => {
      const next = Math.max(0, (prev[id] ?? 0) + delta);
      if (next === 0) {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      }
      return { ...prev, [id]: next };
    });
  }

  function submitTableOrder() {
    if (selectedItems.length === 0) return;
    const code = \`TBL-\${Date.now().toString().slice(-4)}\`;
    setSubmittedCode(
      \`سفارش میز شماره \${tableNumber} با کد پیگیری \${code} به آشپزخانه ارسال شد. مبلغ کل: \${formatToman(totalToman)}.\`,
    );
  }

  return (
    <div dir="rtl" className="min-h-screen bg-stone-950 pb-28 text-stone-100">
      <header className="sticky top-0 z-20 border-b border-amber-500/20 bg-stone-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-4">
          <div className="text-start">
            <h1 className="text-lg font-extrabold text-amber-300">کافه روستریا سرو</h1>
            <p className="text-xs text-stone-400">منوی دیجیتال هوشمند • سفارش مستقیم سر میز</p>
          </div>
          <label className="flex items-center gap-2 rounded-xl border border-amber-400/30 bg-stone-900 px-3 py-1.5 text-xs">
            <span className="text-stone-300">شماره میز:</span>
            <select
              value={tableNumber}
              onChange={(e) => setTableNumber(e.target.value)}
              className="bg-transparent font-bold text-amber-300 focus:outline-none"
            >
              {["۱", "۲", "۳", "۴", "۵", "۶", "تراس"].map((num) => (
                <option key={num} value={num} className="bg-stone-900 text-stone-100">
                  {num}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-5 px-4 py-6">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={\`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition \${
                category === cat
                  ? "bg-amber-400 text-stone-950"
                  : "border border-white/10 bg-stone-900 text-stone-300 hover:border-amber-400/40"
              }\`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          {visibleItems.map((item) => {
            const count = orderMap[item.id] ?? 0;
            return (
              <article
                key={item.id}
                className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-stone-900/80 p-4 text-start"
              >
                <div className="space-y-1">
                  <span className="text-[11px] font-medium text-amber-300/90">{item.category}</span>
                  <h2 className="text-sm font-bold text-white">{item.name}</h2>
                  <p className="text-xs text-stone-400">{item.note}</p>
                  <p className="pt-1 text-xs font-extrabold text-amber-300">{formatToman(item.priceToman)}</p>
                </div>

                {count === 0 ? (
                  <button
                    type="button"
                    onClick={() => updateQty(item.id, 1)}
                    className="shrink-0 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-extrabold text-stone-950 hover:bg-amber-300"
                  >
                    افزودن
                  </button>
                ) : (
                  <div className="flex shrink-0 items-center gap-2 rounded-xl border border-amber-400/30 bg-stone-950 px-2 py-1">
                    <button
                      type="button"
                      onClick={() => updateQty(item.id, 1)}
                      className="h-7 w-7 rounded-lg bg-amber-400/20 text-sm font-bold text-amber-300"
                    >
                      +
                    </button>
                    <span className="min-w-5 text-center text-xs font-bold">{formatPersianNumber(count)}</span>
                    <button
                      type="button"
                      onClick={() => updateQty(item.id, -1)}
                      className="h-7 w-7 rounded-lg bg-white/10 text-sm font-bold text-stone-200"
                    >
                      -
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>

        {submittedCode ? (
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/15 p-4 text-start text-xs leading-6 text-emerald-200">
            {submittedCode}
          </div>
        ) : null}
      </main>

      {selectedItems.length > 0 ? (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-amber-400/25 bg-stone-950/95 p-4 backdrop-blur-md">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-4">
            <div className="text-start">
              <p className="text-xs text-stone-400">
                میز شماره {tableNumber} • {formatPersianNumber(selectedItems.reduce((s, x) => s + x.count, 0))} قلم
              </p>
              <p className="text-sm font-extrabold text-amber-300">{formatToman(totalToman)}</p>
            </div>
            <button
              type="button"
              onClick={submitTableOrder}
              className="rounded-xl bg-amber-400 px-5 py-3 text-xs font-extrabold text-stone-950 transition hover:bg-amber-300"
            >
              ثبت سفارش سر میز
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
`;

export const CAFE_DIGITAL_MENU_TEMPLATE: PersianStarterTemplate = {
  slug: "cafe-digital-menu",
  titleFa: "منوی دیجیتال QR کافه و رستوران",
  categoryFa: "کافه و رستوران",
  taglineFa: "منوی موبایل‌محور، قیمت‌گذاری تومان و ثبت سفارش مستقیم سر میز",
  descriptionFa: "منوی آنلاین سریع برای کافه‌ها و رستوران‌ها با انتخاب شماره میز و سبد سفارش آنی.",
  accentColor: "#f59e0b",
  featuresFa: [
    "طراحی موبایل‌محور مناسب اسکن کد QR روی میز",
    "دسته‌بندی نوشیدنی و غذا با نمایش قیمت تومان",
    "انتخاب شماره میز و نوار ثابت جمع کل سفارش",
    "آماده اتصال به چاپگر آشپزخانه یا درگاه پرداخت",
  ],
  files: {
    ...buildTemplateBaseFiles({
      slug: "cafe-digital-menu",
      titleFa: "کافه روستریا سرو | منوی دیجیتال هوشمند",
      descriptionFa: "مشاهده منوی آنلاین کافه و ثبت مستقیم سفارش سر میز.",
    }),
    "src/App.tsx": APP_TSX,
  },
};
