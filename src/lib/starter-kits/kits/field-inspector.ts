import type { StarterKitDefinition } from "../types";

const DATA_TS = `export type Priority = "فوری" | "متوسط" | "عادی";

export interface InspectionItem {
  id: string;
  title: string;
  zone: string;
  priority: Priority;
  done: boolean;
  note: string;
  checkedAt?: string;
}

export const INITIAL_ITEMS: InspectionItem[] = [
  {
    id: "chk-1",
    title: "کنترل فشار پمپ اصلی ایستگاه A",
    zone: "سالن تولید ۱",
    priority: "فوری",
    done: true,
    note: "فشار روی ۶.۲ بار پایدار و نرمال است.",
    checkedAt: new Date().toISOString(),
  },
  {
    id: "chk-2",
    title: "بازرسی تابلو برق اضطراری و ارتینگ",
    zone: "اتاق تأسیسات",
    priority: "فوری",
    done: false,
    note: "نیاز به بررسی دمای فیوز خروجی خط ۲.",
  },
  {
    id: "chk-3",
    title: "بررسی کپسول‌های اطفای حریق طبقه همکف",
    zone: "انبار مرکزی",
    priority: "متوسط",
    done: false,
    note: "تاریخ شارژ و پلمپ ایمنی چک شود.",
  },
  {
    id: "chk-4",
    title: "نظافت سنسورهای نوری خط بسته‌بندی",
    zone: "سالن تولید ۲",
    priority: "عادی",
    done: true,
    note: "سنسورها تمیز و تست عملکرد انجام شد.",
    checkedAt: new Date().toISOString(),
  },
];
`;

const APP_TSX = `import { useMemo, useState } from "react";
import { AlertCircle, Check, CheckCircle2, ClipboardList, Plus, Trash2 } from "lucide-react";
import { formatJalali, toFaDigits } from "./lib/fa";
import { loadJSON, saveJSON } from "./lib/storage";
import { INITIAL_ITEMS, type InspectionItem, type Priority } from "./data";

type Tab = "checklist" | "add" | "report";
const STORAGE_KEY = "field-inspector-v1";

export default function App() {
  const [tab, setTab] = useState<Tab>("checklist");
  const [items, setItems] = useState<InspectionItem[]>(() => loadJSON<InspectionItem[]>(STORAGE_KEY, INITIAL_ITEMS));
  const [filter, setFilter] = useState<"همه" | "انجام‌نشده" | "فوری">("همه");

  const [title, setTitle] = useState("");
  const [zone, setZone] = useState("سالن تولید ۱");
  const [priority, setPriority] = useState<Priority>("متوسط");
  const [note, setNote] = useState("");

  function persist(next: InspectionItem[]) {
    setItems(next);
    saveJSON(STORAGE_KEY, next);
  }

  const doneCount = items.filter((i) => i.done).length;
  const progress = items.length ? Math.round((doneCount / items.length) * 100) : 0;

  const visibleItems = useMemo(() => {
    return items.filter((item) => {
      if (filter === "انجام‌نشده") return !item.done;
      if (filter === "فوری") return item.priority === "فوری";
      return true;
    });
  }, [items, filter]);

  function toggleItem(id: string) {
    persist(
      items.map((item) =>
        item.id === id
          ? { ...item, done: !item.done, checkedAt: !item.done ? new Date().toISOString() : undefined }
          : item,
      ),
    );
  }

  function addItem(e: React.FormEvent) {
    e.preventDefault();
    if (title.trim().length < 3) return;
    const next: InspectionItem = {
      id: "chk-" + String(Date.now()),
      title: title.trim(),
      zone: zone.trim() || "بخش عمومی",
      priority,
      done: false,
      note: note.trim() || "ثبت‌شده در بازرسی میدانی",
    };
    persist([next, ...items]);
    setTitle("");
    setNote("");
    setTab("checklist");
  }

  function deleteItem(id: string) {
    persist(items.filter((i) => i.id !== id));
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col bg-surface pb-20 text-ink" dir="rtl">
      <header className="sticky top-0 z-20 border-b border-border bg-card px-4 py-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="grid size-9 place-items-center rounded-xl bg-primary text-white">
              <ClipboardList size={18} />
            </span>
            <div>
              <h1 className="text-sm font-extrabold">بازرس میدانی و چک‌لیست روزانه</h1>
              <p className="text-[11px] text-ink-muted">{formatJalali(new Date(), "full")}</p>
            </div>
          </div>
          <span className="rounded-full bg-primary/15 px-2.5 py-1 text-xs font-black text-primary">
            {toFaDigits(progress)}٪
          </span>
        </div>

        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-surface-muted">
          <div
            className="h-full rounded-full bg-primary transition-all duration-300"
            style={{ width: \`\${progress}%\` }}
          />
        </div>
      </header>

      <main className="flex-1 space-y-4 p-4">
        {tab === "checklist" && (
          <>
            <div className="flex gap-1.5">
              {(["همه", "انجام‌نشده", "فوری"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={
                    "flex-1 rounded-xl border py-2 text-xs font-bold transition " +
                    (filter === f ? "border-primary bg-primary text-white" : "border-border bg-card text-ink-muted")
                  }
                >
                  {f}
                </button>
              ))}
            </div>

            <div className="space-y-2.5">
              {visibleItems.map((item) => (
                <div
                  key={item.id}
                  className={
                    "rounded-xl border p-3.5 transition " +
                    (item.done ? "border-emerald-200 bg-emerald-50/40" : "border-border bg-card")
                  }
                >
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      aria-label="تغییر وضعیت بازرسی"
                      onClick={() => toggleItem(item.id)}
                      className={
                        "mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg border transition " +
                        (item.done
                          ? "border-primary bg-primary text-white"
                          : "border-border bg-surface text-transparent")
                      }
                    >
                      <Check size={15} />
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[10px] font-bold text-ink-muted">
                          {item.zone}
                        </span>
                        <span
                          className={
                            "rounded-md px-2 py-0.5 text-[10px] font-bold " +
                            (item.priority === "فوری"
                              ? "bg-rose-100 text-rose-700"
                              : item.priority === "متوسط"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-surface-muted text-ink-muted")
                          }
                        >
                          {item.priority}
                        </span>
                      </div>
                      <h3 className={"mt-1 text-xs font-extrabold sm:text-sm " + (item.done ? "line-through opacity-70" : "")}>
                        {item.title}
                      </h3>
                      <p className="mt-1 text-xs leading-5 text-ink-muted">{item.note}</p>
                    </div>

                    <button
                      type="button"
                      aria-label="حذف مورد"
                      onClick={() => deleteItem(item.id)}
                      className="grid size-8 shrink-0 place-items-center rounded-lg text-ink-muted hover:text-rose-600"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === "add" && (
          <form onSubmit={addItem} className="space-y-3 rounded-xl border border-border bg-card p-4">
            <h2 className="text-sm font-extrabold">ثبت مورد بازرسی جدید</h2>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="عنوان بازرسی (مثلاً: بررسی نشتی شیر فلکه ورودی)"
              required
              className="w-full rounded-xl border border-border bg-surface px-3 py-3 text-xs outline-none focus:border-primary"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <input
                value={zone}
                onChange={(e) => setZone(e.target.value)}
                placeholder="بخش یا محل"
                className="rounded-xl border border-border bg-surface px-3 py-2.5 text-xs outline-none focus:border-primary"
              />
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
                className="rounded-xl border border-border bg-surface px-3 py-2.5 text-xs"
              >
                <option value="فوری">اولویت فوری</option>
                <option value="متوسط">اولویت متوسط</option>
                <option value="عادی">اولویت عادی</option>
              </select>
            </div>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              placeholder="یادداشت فنی یا مقدار اندازه‌گیری‌شده…"
              className="w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-xs outline-none focus:border-primary"
            />
            <button type="submit" className="w-full rounded-xl bg-primary py-3 text-xs font-extrabold text-white">
              افزودن به چک‌لیست امروز
            </button>
          </form>
        )}

        {tab === "report" && (
          <section className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-border bg-card p-4 text-center">
                <CheckCircle2 size={22} className="mx-auto text-emerald-600" />
                <div className="mt-2 text-xl font-black text-ink">{toFaDigits(doneCount)}</div>
                <div className="text-xs text-ink-muted">تکمیل‌شده</div>
              </div>
              <div className="rounded-xl border border-border bg-card p-4 text-center">
                <AlertCircle size={22} className="mx-auto text-amber-600" />
                <div className="mt-2 text-xl font-black text-ink">{toFaDigits(items.length - doneCount)}</div>
                <div className="text-xs text-ink-muted">باقی‌مانده</div>
              </div>
            </div>
            <div className="rounded-xl border border-border bg-card p-4 text-xs leading-6 text-ink-muted">
              <div className="mb-1 font-extrabold text-ink">خلاصه وضعیت شیفت</div>
              تا این لحظه {toFaDigits(doneCount)} مورد از {toFaDigits(items.length)} آیتم چک‌لیست ({toFaDigits(progress)}٪) در حافظه گوشی ثبت شده و بدون نیاز به اینترنت در دسترس است.
            </div>
          </section>
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav className="fixed right-0 bottom-0 left-0 z-30 border-t border-border bg-card">
        <div className="mx-auto grid max-w-lg grid-cols-3">
          {(
            [
              ["checklist", "چک‌لیست", ClipboardList],
              ["add", "ثبت مورد", Plus],
              ["report", "گزارش روز", CheckCircle2],
            ] as const
          ).map(([id, label, IconComp]) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={
                  "flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] font-bold transition " +
                  (active ? "text-primary" : "text-ink-muted")
                }
              >
                <IconComp size={18} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
`;

export const FIELD_INSPECTOR_KIT: StarterKitDefinition = {
  id: "field-inspector",
  title: "اپ بازرسی میدانی و چک‌لیست",
  subtitle: "اپ موبایل آفلاین با نوار تب پایین، اولویت‌بندی، یادداشت فنی و درصد پیشرفت روزانه",
  category: "mobile",
  badge: "خروجی APK",
  icon: "check-circle",
  kind: "app",
  defaultTemplate: "capacitor",
  needsCloud: false,
  designStyle: "minimal-clean",
  primaryColor: "#087a63",
  highlights: ["کارکرد ۱۰۰٪ آفلاین روی گوشی اندروید", "نوار تب پایین و دکمه‌های لمسی استاندارد", "نوار پیشرفت و گزارش خلاصه شیفت"],
  screenNames: ["چک‌لیست روزانه", "ثبت مورد بازرسی", "گزارش پیشرفت شیفت"],
  idea: "یک اپلیکیشن اندروید آفلاین ثبت گزارش و بازرسی میدانی روزانه با چک‌لیست اولویت‌دار، فیلتر موارد فوری و انجام‌نشده، یادداشت فنی، نوار پیشرفت روزانه و تاریخ شمسی.",
  spec: {
    appName: "بازرس میدانی روزانه",
    summary:
      "اپلیکیشن موبایل آفلاین برای کنترل کیفیت و بازرسی روزانه تجهیزات و کارگاه با چک‌لیست اولویت‌دار، یادداشت فنی، نوار پیشرفت و گزارش خلاصه شیفت به تاریخ شمسی.",
    language: "fa",
    targetUsers: "بازرسان کنترل کیفیت، مهندسان نگهداری و تعمیرات و سرپرستان کارگاه",
    screens: [
      {
        name: "چک‌لیست روزانه",
        purpose: "مشاهده و تیک زدن آیتم‌های بازرسی با فیلتر موارد فوری و انجام‌نشده",
        elements: ["نوار پیشرفت درصدی", "فیلتر فوری و انجام‌نشده", "کارت بازرسی با دکمه تیک لمسی"],
      },
      {
        name: "ثبت مورد بازرسی",
        purpose: "افزودن مورد جدید با انتخاب محل، سطح اولویت و یادداشت فنی",
        elements: ["فرم عنوان و محل", "انتخاب اولویت", "کادر یادداشت فنی"],
      },
      {
        name: "گزارش پیشرفت شیفت",
        purpose: "نمایش تعداد موارد تکمیل‌شده، باقی‌مانده و خلاصه عملکرد روزانه",
        elements: ["آمار تکمیل‌شده و باقی‌مانده", "خلاصه وضعیت شیفت"],
      },
    ],
    features: [
      "کارکرد کاملاً آفلاین با ذخیره‌سازی روی حافظه دستگاه",
      "فیلتر سریع موارد فوری و انجام‌نشده",
      "محاسبه لحظه‌ای درصد پیشرفت روزانه در هدر",
      "رابط لمسی موبایل با نوار تب پایین و تاریخ شمسی",
    ],
    dataModel: [
      {
        entity: "InspectionItem",
        fields: [
          { name: "title", type: "string" },
          { name: "zone", type: "string" },
          { name: "priority", type: "string" },
          { name: "done", type: "boolean" },
        ],
      },
    ],
    needsBackend: false,
    backendReason: "تمام اطلاعات چک‌لیست به‌صورت آفلاین روی خود گوشی ذخیره می‌شود تا در محیط کارگاه بدون اینترنت کار کند.",
    devicePermissions: [],
    designNotes: "طراحی موبایل‌محور مینیمال با دکمه‌های لمسی بالای ۴۴ پیکسل و نوار تب پایین.",
    designStyle: "minimal-clean",
    valueProposition: "جایگزین سریع فرم‌های کاغذی بازرسی با ثبت دقیق آفلاین و گزارش فوری پیشرفت",
    userFlows: ["چک‌لیست روزانه ← ثبت مورد بازرسی ← گزارش پیشرفت شیفت"],
    sampleContent: ["کنترل فشار پمپ اصلی", "بازرسی تابلو برق اضطراری", "بررسی کپسول‌های اطفای حریق"],
    primaryColor: "#087a63",
    starterKitId: "field-inspector",
    businessModules: [],
  },
  libraries: ["lucide-react"],
  files: [
    { path: "src/data.ts", content: DATA_TS },
    { path: "src/App.tsx", content: APP_TSX },
  ],
};
