import { buildTemplateBaseFiles } from "./shared";
import type { PersianStarterTemplate } from "./types";

const APP_TSX = `import { useMemo, useState } from "react";
import { formatPersianNumber, formatShamsiDate, formatToman, isValidIranMobile } from "./utils/persian";

interface Product {
  id: string;
  title: string;
  category: string;
  priceToman: number;
  stock: number;
  badge?: string;
  accent: string;
  description: string;
}

const PRODUCTS: Product[] = [
  {
    id: "scarf-silk",
    title: "شال ابریشم دست‌دوز بهاری",
    category: "پوشاک",
    priceToman: 685_000,
    stock: 12,
    badge: "پرفروش",
    accent: "from-emerald-500/30 to-teal-500/10",
    description: "بافت سبک، ضد چروک و مناسب استفاده روزمره و مجلسی با ارسال فوری.",
  },
  {
    id: "bag-leather",
    title: "کیف دوشی چرم طبیعی مینیمال",
    category: "اکسسوری",
    priceToman: 1_490_000,
    stock: 6,
    badge: "جدید",
    accent: "from-amber-500/30 to-orange-500/10",
    description: "چرم گاوی درجه‌یک با یراق رنگ‌ثابت و ضمانت دوخت ۱۲ ماهه.",
  },
  {
    id: "ceramic-mug",
    title: "ست ماگ سرامیکی لعاب‌دار دست‌ساز",
    category: "دکوراسیون",
    priceToman: 420_000,
    stock: 19,
    accent: "from-sky-500/30 to-indigo-500/10",
    description: "مناسب قهوه دمی و دمنوش؛ قابل شستشو در ماشین ظرفشویی.",
  },
  {
    id: "perfume-oil",
    title: "عطر جیبی رایحه چوب صندل و ترنج",
    category: "زیبایی",
    priceToman: 540_000,
    stock: 9,
    badge: "پیشنهاد ویژه",
    accent: "from-rose-500/30 to-pink-500/10",
    description: "ماندگاری بالا در حجم ۳۰ میلی‌لیتر با بسته‌بندی هدیه.",
  },
];

const CATEGORIES = ["همه", "پوشاک", "اکسسوری", "دکوراسیون", "زیبایی"] as const;

export default function App() {
  const [selectedCategory, setSelectedCategory] = useState<string>("همه");
  const [cart, setCart] = useState<Record<string, number>>({ "scarf-silk": 1 });
  const [customerName, setCustomerName] = useState("");
  const [mobile, setMobile] = useState("");
  const [address, setAddress] = useState("");
  const [checkoutNote, setCheckoutNote] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  const todayShamsi = useMemo(() => formatShamsiDate(new Date()), []);

  const visibleProducts = useMemo(
    () =>
      selectedCategory === "همه"
        ? PRODUCTS
        : PRODUCTS.filter((item) => item.category === selectedCategory),
    [selectedCategory],
  );

  const cartItems = useMemo(
    () =>
      Object.entries(cart)
        .filter(([, qty]) => qty > 0)
        .map(([id, qty]) => {
          const product = PRODUCTS.find((item) => item.id === id);
          return product ? { product, qty } : null;
        })
        .filter((entry): entry is { product: Product; qty: number } => entry !== null),
    [cart],
  );

  const subtotalToman = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.product.priceToman * item.qty, 0),
    [cartItems],
  );
  const shippingToman = subtotalToman >= 1_500_000 || subtotalToman === 0 ? 0 : 65_000;
  const payableToman = subtotalToman + shippingToman;

  function adjustCart(id: string, delta: number) {
    setCheckoutNote(null);
    setCheckoutError(null);
    setCart((prev) => {
      const next = Math.max(0, (prev[id] ?? 0) + delta);
      if (next === 0) {
        const rest = { ...prev };
        delete rest[id];
        return rest;
      }
      return { ...prev, [id]: next };
    });
  }

  function handleZarinpalCheckout(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCheckoutError(null);
    setCheckoutNote(null);

    if (cartItems.length === 0) {
      setCheckoutError("سبد خرید شما خالی است. ابتدا حداقل یک محصول اضافه کنید.");
      return;
    }
    if (customerName.trim().length < 3) {
      setCheckoutError("لطفاً نام و نام خانوادگی تحویل‌گیرنده را کامل وارد کنید.");
      return;
    }
    if (!isValidIranMobile(mobile)) {
      setCheckoutError("شماره موبایل معتبر نیست (مثال: ۰۹۱۲۳۴۵۶۷۸۹).");
      return;
    }
    if (address.trim().length < 10) {
      setCheckoutError("لطفاً نشانی دقیق ارسال و کد پستی را وارد کنید.");
      return;
    }

    const orderCode = \`SHP-\${Date.now().toString().slice(-6)}\`;
    setCheckoutNote(
      \`پیش‌فاکتور \${orderCode} در تاریخ \${todayShamsi} به مبلغ \${formatToman(payableToman)} ثبت شد. آماده اتصال به درگاه پرداخت زرین‌پال نسخه ۴ در سرور شماست.\`,
    );
  }

  return (
    <div dir="rtl" className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4">
          <div className="text-start">
            <h1 className="text-lg font-extrabold text-white">گالری آنلاین ماهور</h1>
            <p className="text-xs text-slate-400">سفارش مستقیم از پیج اینستاگرام • تاریخ امروز: {todayShamsi}</p>
          </div>
          <a
            href="#checkout-panel"
            className="inline-flex items-center gap-2 rounded-full bg-emerald-500 px-4 py-2 text-sm font-bold text-slate-950 transition hover:bg-emerald-400"
          >
            <span>سبد خرید</span>
            <span className="rounded-full bg-slate-950/20 px-2 py-0.5 text-xs">
              {formatPersianNumber(cartItems.reduce((sum, i) => sum + i.qty, 0))}
            </span>
          </a>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-8 px-4 py-8 lg:grid-cols-12">
        <section className="space-y-6 lg:col-span-8">
          <div className="rounded-3xl border border-emerald-500/25 bg-gradient-to-l from-emerald-500/15 via-slate-900 to-slate-900 p-6 text-start">
            <span className="inline-block rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-semibold text-emerald-300">
              ارسال رایگان برای سفارش‌های بالای ۱٬۵۰۰٬۰۰۰ تومان
            </span>
            <h2 className="mt-3 text-2xl font-extrabold text-white">خرید سریع بدون دایرکت و انتظار</h2>
            <p className="mt-2 max-w-2xl text-sm leading-7 text-slate-300">
              محصولات موجود را انتخاب کنید، آدرس را ثبت کنید و با درگاه امن بانکی در کمتر از یک دقیقه سفارش خود را نهایی نمایید.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {CATEGORIES.map((category) => (
              <button
                key={category}
                type="button"
                onClick={() => setSelectedCategory(category)}
                className={\`rounded-full px-4 py-2 text-sm font-medium transition \${
                  selectedCategory === category
                    ? "bg-white text-slate-950"
                    : "border border-white/15 bg-slate-900 text-slate-300 hover:border-white/30"
                }\`}
              >
                {category}
              </button>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {visibleProducts.map((product) => {
              const qty = cart[product.id] ?? 0;
              return (
                <article
                  key={product.id}
                  className="flex flex-col justify-between rounded-2xl border border-white/10 bg-slate-900/75 p-5 text-start"
                >
                  <div>
                    <div className={\`flex h-32 items-end justify-between rounded-xl bg-gradient-to-br \${product.accent} p-4\`}>
                      <span className="rounded-lg bg-slate-950/70 px-2.5 py-1 text-xs text-slate-200">
                        {product.category}
                      </span>
                      {product.badge ? (
                        <span className="rounded-lg bg-emerald-500 px-2.5 py-1 text-xs font-bold text-slate-950">
                          {product.badge}
                        </span>
                      ) : null}
                    </div>
                    <h3 className="mt-4 text-base font-bold text-white">{product.title}</h3>
                    <p className="mt-1 text-xs leading-6 text-slate-400">{product.description}</p>
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-3 border-t border-white/10 pt-4">
                    <div className="text-start">
                      <p className="text-sm font-extrabold text-emerald-300">{formatToman(product.priceToman)}</p>
                      <p className="text-[11px] text-slate-400">موجودی: {formatPersianNumber(product.stock)} عدد</p>
                    </div>
                    {qty === 0 ? (
                      <button
                        type="button"
                        onClick={() => adjustCart(product.id, 1)}
                        className="rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
                      >
                        افزودن به سبد
                      </button>
                    ) : (
                      <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-slate-950 px-2 py-1">
                        <button
                          type="button"
                          onClick={() => adjustCart(product.id, 1)}
                          className="h-7 w-7 rounded-lg bg-emerald-500/20 text-sm font-bold text-emerald-300"
                          aria-label="افزایش تعداد"
                        >
                          +
                        </button>
                        <span className="min-w-6 text-center text-sm font-bold">{formatPersianNumber(qty)}</span>
                        <button
                          type="button"
                          onClick={() => adjustCart(product.id, -1)}
                          className="h-7 w-7 rounded-lg bg-white/10 text-sm font-bold text-slate-200"
                          aria-label="کاهش تعداد"
                        >
                          -
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <aside id="checkout-panel" className="lg:col-span-4">
          <div className="sticky top-24 rounded-3xl border border-white/10 bg-slate-900/90 p-5 text-start">
            <h2 className="text-base font-bold text-white">خلاصه سفارش و تسویه</h2>
            <p className="mt-1 text-xs text-slate-400">تاریخ ثبت سفارش: {todayShamsi}</p>

            <div className="mt-4 space-y-2 border-y border-white/10 py-4">
              {cartItems.length === 0 ? (
                <p className="text-xs text-slate-400">هنوز محصولی در سبد خرید انتخاب نشده است.</p>
              ) : (
                cartItems.map(({ product, qty }) => (
                  <div key={product.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-200">
                      {product.title} × {formatPersianNumber(qty)}
                    </span>
                    <span className="font-semibold text-emerald-300">
                      {formatToman(product.priceToman * qty)}
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="mt-4 space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-300">
                <span>جمع کل کالاها</span>
                <span>{formatToman(subtotalToman)}</span>
              </div>
              <div className="flex items-center justify-between text-slate-300">
                <span>هزینه ارسال پیشتاز</span>
                <span>{shippingToman === 0 ? "رایگان" : formatToman(shippingToman)}</span>
              </div>
              <div className="flex items-center justify-between border-t border-white/10 pt-2 text-sm font-extrabold text-white">
                <span>مبلغ قابل پرداخت</span>
                <span className="text-emerald-300">{formatToman(payableToman)}</span>
              </div>
            </div>

            <form onSubmit={handleZarinpalCheckout} className="mt-5 space-y-3">
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="نام و نام خانوادگی تحویل‌گیرنده"
                className="w-full rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
              />
              <input
                type="tel"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="شماره موبایل (مثلاً ۰۹۱۲۳۴۵۶۷۸۹)"
                className="w-full rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
              />
              <textarea
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="نشانی کامل ارسال و کد پستی"
                className="w-full rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500"
              />
              {checkoutError ? (
                <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                  {checkoutError}
                </p>
              ) : null}
              {checkoutNote ? (
                <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs leading-6 text-emerald-200">
                  {checkoutNote}
                </p>
              ) : null}
              <button
                type="submit"
                className="w-full rounded-xl bg-emerald-500 px-4 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-emerald-400"
              >
                پرداخت امن با درگاه زرین‌پال
              </button>
            </form>
          </div>
        </aside>
      </main>

      <footer className="mt-10 border-t border-white/10 bg-slate-900/50">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 py-6 sm:flex-row sm:items-center">
          <div className="text-start">
            <p className="text-sm font-bold text-white">گالری آنلاین ماهور</p>
            <p className="mt-1 text-xs text-slate-400">پشتیبانی همه‌روزه از ساعت ۱۰ تا ۲۰ • ضمانت اصالت و سلامت کالا</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="rounded-2xl border border-dashed border-emerald-400/40 bg-slate-950 px-4 py-3 text-center">
              <p className="text-xs font-bold text-emerald-300">جایگاه نماد اعتماد الکترونیکی</p>
              <p className="mt-0.5 text-[11px] text-slate-400">کد تایید ای‌نماد فروشگاه در این بخش قرار می‌گیرد</p>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
`;

export const INSTAGRAM_MINISHOP_TEMPLATE: PersianStarterTemplate = {
  slug: "instagram-minishop",
  titleFa: "فروشگاه مینی اینستاگرامی",
  categoryFa: "فروشگاه آنلاین",
  taglineFa: "سبد خرید فوری، تاریخ شمسی سفارش، شبیه‌ساز زرین‌پال v4 و جایگاه ای‌نماد",
  descriptionFa: "فروشگاه آنلاین فارسی آماده برای پیج‌های اینستاگرامی با سبد خرید تعاملی و تسویه ریالی.",
  accentColor: "#10b981",
  featuresFa: [
    "دسته‌بندی محصولات و سبد خرید آنی",
    "نمایش تاریخ شمسی سفارش و قیمت تومان",
    "فرم تسویه آماده اتصال به زرین‌پال نسخه ۴",
    "جایگاه استاندارد نماد اعتماد الکترونیکی در فوتر",
  ],
  files: {
    ...buildTemplateBaseFiles({
      slug: "instagram-minishop",
      titleFa: "گالری آنلاین ماهور | فروشگاه مینی اینستاگرامی",
      descriptionFa: "خرید آنلاین سریع با ارسال پیشتاز، تاریخ شمسی و درگاه پرداخت امن بانکی.",
    }),
    "src/App.tsx": APP_TSX,
  },
};
