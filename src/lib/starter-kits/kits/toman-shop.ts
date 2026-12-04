import type { StarterKitDefinition } from "../types";

const DATA_TS = `export interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  oldPrice?: number;
  stock: number;
  rating: number;
  badge?: string;
  description: string;
  accent: string;
}

export interface OrderRecord {
  id: string;
  customerName: string;
  phone: string;
  address: string;
  total: number;
  itemCount: number;
  status: "ثبت‌شده" | "در حال آماده‌سازی" | "ارسال‌شده";
  createdAt: string;
}

export const STORE_INFO = {
  name: "فروشگاه آنلاین نگارستان",
  tagline: "ارسال سریع سراسری · ضمانت اصالت و پرداخت امن تومانی",
  phone: "۰۲۱-۸۸۴۵۱۲۳۰",
  freeShippingThreshold: 1_500_000,
  shippingCost: 85_000,
};

export const CATEGORIES = ["همه", "لوازم دیجیتال", "خانه و قهوه", "اکسسوری روزمره", "هدایای ویژه"] as const;

export const INITIAL_PRODUCTS: Product[] = [
  {
    id: "p-1",
    name: "هدفون بی‌سیم نویزکنسلینگ پرو",
    category: "لوازم دیجیتال",
    price: 2_890_000,
    oldPrice: 3_350_000,
    stock: 9,
    rating: 4.9,
    badge: "پرفروش",
    description: "باتری ۳۶ ساعته، شارژ سریع USB-C و کیفیت صدای شفاف برای کار و سفر.",
    accent: "#4f46e5",
  },
  {
    id: "p-2",
    name: "اسپرسوساز دستی سفری استیل",
    category: "خانه و قهوه",
    price: 1_640_000,
    stock: 6,
    rating: 4.8,
    badge: "پیشنهاد ویژه",
    description: "فشار ۱۸ بار واقعی، بدنه ضدزنگ و مناسب کپسول و پودر قهوه.",
    accent: "#c2410c",
  },
  {
    id: "p-3",
    name: "کوله‌پشتی ضدآب لپ‌تاپ ۱۶ اینچ",
    category: "اکسسوری روزمره",
    price: 1_280_000,
    oldPrice: 1_490_000,
    stock: 14,
    rating: 4.7,
    description: "پارچه مقاوم در برابر باران، محفظه ضربه‌گیر لپ‌تاپ و پورت شارژ جانبی.",
    accent: "#087a63",
  },
  {
    id: "p-4",
    name: "پاوربانک ۲۰۰۰۰ میلی‌آمپر فست‌شارژ",
    category: "لوازم دیجیتال",
    price: 1_450_000,
    stock: 12,
    rating: 4.8,
    badge: "جدید",
    description: "توان ۶۵ وات واقعی برای گوشی و تبلت با نمایشگر دیجیتال درصد شارژ.",
    accent: "#2563eb",
  },
  {
    id: "p-5",
    name: "ست ماگ سرامیکی دست‌ساز دوعددی",
    category: "هدایای ویژه",
    price: 620_000,
    stock: 18,
    rating: 4.9,
    description: "لعاب مات مقاوم به حرارت با بسته‌بندی کادویی شیک و کارت تبریک.",
    accent: "#d97706",
  },
  {
    id: "p-6",
    name: "چراغ مطالعه رومیزی لمسی مدرن",
    category: "خانه و قهوه",
    price: 980_000,
    oldPrice: 1_150_000,
    stock: 5,
    rating: 4.6,
    description: "سه طیف نور گرم تا طبیعی، پایه تاشو و محافظ چشم در مطالعه طولانی.",
    accent: "#7c3aed",
  },
];

export const INITIAL_ORDERS: OrderRecord[] = [
  {
    id: "ORD-4051",
    customerName: "سارا محمدی",
    phone: "۰۹۱۲۳۴۵۶۷۸۹",
    address: "تهران، سعادت‌آباد، بلوار دریا، پلاک ۲۴",
    total: 2_890_000,
    itemCount: 1,
    status: "ارسال‌شده",
    createdAt: new Date(Date.now() - 86_400_000 * 2).toISOString(),
  },
  {
    id: "ORD-4052",
    customerName: "امیرحسین کریمی",
    phone: "۰۹۳۵۷۶۵۴۳۲۱",
    address: "اصفهان، خیابان نظر میانی، واحد ۸",
    total: 2_260_000,
    itemCount: 2,
    status: "در حال آماده‌سازی",
    createdAt: new Date(Date.now() - 86_400_000).toISOString(),
  },
];
`;

const APP_TSX = `import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Minus,
  Package,
  Plus,
  Search,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { formatJalali, formatToman, toFaDigits } from "./lib/fa";
import { loadJSON, saveJSON } from "./lib/storage";
import {
  CATEGORIES,
  INITIAL_ORDERS,
  INITIAL_PRODUCTS,
  STORE_INFO,
  type OrderRecord,
  type Product,
} from "./data";

type Tab = "shop" | "orders";

interface CartItem {
  productId: string;
  qty: number;
}

const CART_KEY = "toman-shop-cart-v1";
const ORDERS_KEY = "toman-shop-orders-v1";

export default function App() {
  const [tab, setTab] = useState<Tab>("shop");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("همه");
  const [cartOpen, setCartOpen] = useState(false);
  const [cart, setCart] = useState<CartItem[]>(() => loadJSON<CartItem[]>(CART_KEY, []));
  const [orders, setOrders] = useState<OrderRecord[]>(() => loadJSON<OrderRecord[]>(ORDERS_KEY, INITIAL_ORDERS));

  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [formError, setFormError] = useState("");
  const [lastOrderId, setLastOrderId] = useState<string | null>(null);

  const productMap = useMemo(() => new Map<string, Product>(INITIAL_PRODUCTS.map((p) => [p.id, p])), []);

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return INITIAL_PRODUCTS.filter((p) => {
      const catOk = category === "همه" || p.category === category;
      const qOk = !q || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [query, category]);

  function updateCart(next: CartItem[]) {
    setCart(next);
    saveJSON(CART_KEY, next);
  }

  function addToCart(productId: string) {
    const existing = cart.find((c) => c.productId === productId);
    const product = productMap.get(productId);
    if (!product) return;
    if (existing) {
      if (existing.qty >= product.stock) return;
      updateCart(cart.map((c) => (c.productId === productId ? { ...c, qty: c.qty + 1 } : c)));
    } else {
      updateCart([...cart, { productId, qty: 1 }]);
    }
  }

  function changeQty(productId: string, delta: number) {
    const next = cart
      .map((item) => (item.productId === productId ? { ...item, qty: item.qty + delta } : item))
      .filter((item) => item.qty > 0);
    updateCart(next);
  }

  const cartLines = cart
    .map((item) => {
      const product = productMap.get(item.productId);
      return product ? { ...item, product } : null;
    })
    .filter((line): line is { productId: string; qty: number; product: Product } => line !== null);

  const totalItems = cartLines.reduce((sum, l) => sum + l.qty, 0);
  const subtotal = cartLines.reduce((sum, l) => sum + l.product.price * l.qty, 0);
  const shipping = subtotal === 0 || subtotal >= STORE_INFO.freeShippingThreshold ? 0 : STORE_INFO.shippingCost;
  const grandTotal = subtotal + shipping;

  function submitOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!cartLines.length) return;
    if (customerName.trim().length < 2 || phone.trim().length < 8 || address.trim().length < 6) {
      setFormError("لطفاً نام، شماره تماس معتبر و نشانی ارسال را کامل وارد کنید.");
      return;
    }
    const id = "ORD-" + String(4053 + orders.length);
    const nextOrder: OrderRecord = {
      id,
      customerName: customerName.trim(),
      phone: phone.trim(),
      address: address.trim(),
      total: grandTotal,
      itemCount: totalItems,
      status: "ثبت‌شده",
      createdAt: new Date().toISOString(),
    };
    const nextOrders = [nextOrder, ...orders];
    setOrders(nextOrders);
    saveJSON(ORDERS_KEY, nextOrders);
    updateCart([]);
    setCustomerName("");
    setPhone("");
    setAddress("");
    setFormError("");
    setLastOrderId(id);
    setCartOpen(false);
    setTab("orders");
  }

  return (
    <div className="min-h-screen bg-surface text-ink" dir="rtl">
      <header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="grid size-10 place-items-center rounded-xl bg-primary text-white shadow-sm">
              <ShoppingBag size={20} />
            </span>
            <div>
              <h1 className="text-base font-extrabold leading-tight sm:text-lg">{STORE_INFO.name}</h1>
              <p className="hidden text-xs text-ink-muted sm:block">{STORE_INFO.tagline}</p>
            </div>
          </div>

          <nav className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTab("shop")}
              className={
                "rounded-xl px-3.5 py-2 text-xs font-bold transition " +
                (tab === "shop" ? "bg-primary text-white" : "bg-surface-muted text-ink hover:opacity-85")
              }
            >
              فروشگاه
            </button>
            <button
              type="button"
              onClick={() => setTab("orders")}
              className={
                "rounded-xl px-3.5 py-2 text-xs font-bold transition " +
                (tab === "orders" ? "bg-primary text-white" : "bg-surface-muted text-ink hover:opacity-85")
              }
            >
              سفارش‌ها ({toFaDigits(orders.length)})
            </button>
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="relative inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-bold text-ink transition hover:border-primary"
            >
              <ShoppingCart size={16} className="text-primary" />
              <span className="hidden sm:inline">سبد خرید</span>
              {totalItems > 0 && (
                <span className="grid min-w-5 place-items-center rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                  {toFaDigits(totalItems)}
                </span>
              )}
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        {lastOrderId && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
            <div className="flex items-center gap-2 font-bold">
              <CheckCircle2 size={18} className="text-emerald-600" />
              سفارش شما با کد پیگیری {toFaDigits(lastOrderId)} با موفقیت ثبت شد!
            </div>
            <button
              type="button"
              onClick={() => setLastOrderId(null)}
              className="rounded-lg px-2 py-1 font-semibold hover:bg-emerald-100"
            >
              بستن
            </button>
          </div>
        )}

        {tab === "shop" ? (
          <div className="space-y-6">
            {/* Hero Banner */}
            <section className="rounded-2xl border border-border bg-gradient-to-l from-primary/10 via-card to-accent/10 p-5 sm:p-7">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="max-w-xl space-y-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-3 py-1 text-xs font-bold text-primary">
                    <Sparkles size={13} />
                    ارسال رایگان سفارش‌های بالای {formatToman(STORE_INFO.freeShippingThreshold)}
                  </span>
                  <h2 className="text-xl font-black leading-snug sm:text-2xl">
                    خرید مستقیم با قیمت شفاف تومانی و تحویل اکسپرس
                  </h2>
                  <p className="text-xs leading-6 text-ink-muted sm:text-sm">
                    محصولات منتخب را با فیلتر سریع مقایسه کنید، به سبد خرید اضافه کنید و در کمتر از یک دقیقه سفارش خود را ثبت کنید.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:w-64">
                  <div className="rounded-xl border border-border bg-card p-3 text-center">
                    <div className="text-lg font-black text-primary">{toFaDigits(INITIAL_PRODUCTS.length)}</div>
                    <div className="text-[11px] text-ink-muted">کالای آماده ارسال</div>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3 text-center">
                    <div className="text-lg font-black text-primary">{toFaDigits("4.8")}</div>
                    <div className="text-[11px] text-ink-muted">رضایت خریداران</div>
                  </div>
                </div>
              </div>
            </section>

            {/* Search & Categories */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={
                      "rounded-full border px-3.5 py-1.5 text-xs font-bold transition " +
                      (category === cat
                        ? "border-primary bg-primary text-white"
                        : "border-border bg-card text-ink-muted hover:text-ink")
                    }
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-72">
                <Search size={15} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-ink-muted" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="جست‌وجوی نام یا مشخصات محصول…"
                  className="w-full rounded-xl border border-border bg-card py-2.5 pr-9 pl-3 text-xs outline-none focus:border-primary"
                />
              </div>
            </div>

            {/* Product Grid */}
            {filteredProducts.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center text-sm text-ink-muted">
                محصولی با این فیلتر پیدا نشد. فیلتر دسته‌بندی یا عبارت جست‌وجو را تغییر دهید.
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredProducts.map((product) => {
                  const inCart = cart.find((c) => c.productId === product.id);
                  return (
                    <article
                      key={product.id}
                      className="flex flex-col justify-between rounded-2xl border border-border bg-card p-4 shadow-xs transition hover:border-primary/50"
                    >
                      <div>
                        <div
                          className="relative mb-3.5 flex h-36 items-center justify-center rounded-xl"
                          style={{ background: \`linear-gradient(135deg, \${product.accent}18, \${product.accent}33)\` }}
                        >
                          <Package size={42} style={{ color: product.accent }} />
                          {product.badge && (
                            <span className="absolute top-2.5 right-2.5 rounded-full bg-card/90 px-2.5 py-0.5 text-[10px] font-bold text-ink shadow-xs">
                              {product.badge}
                            </span>
                          )}
                          <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-card/90 px-2 py-0.5 text-[11px] font-bold text-ink">
                            <Star size={11} className="text-amber-500" />
                            {toFaDigits(product.rating)}
                          </span>
                        </div>

                        <div className="mb-1 flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                          <span>{product.category}</span>
                          <span>موجودی: {toFaDigits(product.stock)} عدد</span>
                        </div>
                        <h3 className="text-sm font-extrabold leading-6">{product.name}</h3>
                        <p className="mt-1 text-xs leading-6 text-ink-muted">{product.description}</p>
                      </div>

                      <div className="mt-4 flex items-end justify-between gap-2 border-t border-border pt-3">
                        <div>
                          {product.oldPrice && (
                            <div className="text-[11px] text-ink-muted line-through">
                              {formatToman(product.oldPrice)}
                            </div>
                          )}
                          <div className="text-sm font-black text-primary">{formatToman(product.price)}</div>
                        </div>

                        {inCart ? (
                          <div className="flex items-center gap-1.5 rounded-xl border border-primary/30 bg-surface-muted p-1">
                            <button
                              type="button"
                              aria-label="افزایش تعداد"
                              onClick={() => changeQty(product.id, 1)}
                              className="grid size-7 place-items-center rounded-lg bg-primary text-white"
                            >
                              <Plus size={14} />
                            </button>
                            <span className="min-w-6 text-center text-xs font-extrabold">
                              {toFaDigits(inCart.qty)}
                            </span>
                            <button
                              type="button"
                              aria-label="کاهش تعداد"
                              onClick={() => changeQty(product.id, -1)}
                              className="grid size-7 place-items-center rounded-lg bg-card text-ink"
                            >
                              <Minus size={14} />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => addToCart(product.id)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-bold text-white transition hover:opacity-90"
                          >
                            <Plus size={14} />
                            افزودن به سبد
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold">پیگیری و تاریخچه سفارش‌ها</h2>
              <button
                type="button"
                onClick={() => setTab("shop")}
                className="rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-bold hover:border-primary"
              >
                بازگشت به فروشگاه
              </button>
            </div>
            <div className="grid gap-3">
              {orders.map((order) => (
                <div
                  key={order.id}
                  className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-extrabold text-primary">{toFaDigits(order.id)}</span>
                      <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-[11px] font-bold">
                        {order.status}
                      </span>
                      <span className="text-[11px] text-ink-muted">{formatJalali(order.createdAt, "long")}</span>
                    </div>
                    <div className="text-sm font-bold">
                      {order.customerName} · <span className="font-normal text-ink-muted">{order.phone}</span>
                    </div>
                    <p className="text-xs text-ink-muted">{order.address}</p>
                  </div>
                  <div className="text-end">
                    <div className="text-sm font-black text-primary">{formatToman(order.total)}</div>
                    <div className="text-[11px] text-ink-muted">{toFaDigits(order.itemCount)} قلم کالا</div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Slide-over Cart & Checkout Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/45 backdrop-blur-xs">
          <div className="flex h-full w-full max-w-md flex-col bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b border-border px-4 py-3.5">
              <h3 className="flex items-center gap-2 text-sm font-extrabold">
                <ShoppingCart size={16} className="text-primary" />
                سبد خرید ({toFaDigits(totalItems)})
              </h3>
              <button
                type="button"
                aria-label="بستن سبد خرید"
                onClick={() => setCartOpen(false)}
                className="grid size-8 place-items-center rounded-lg bg-surface-muted text-ink"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              {cartLines.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-8 text-center text-xs text-ink-muted">
                  سبد خرید شما خالی است. از صفحه فروشگاه محصولات دلخواهتان را اضافه کنید.
                </div>
              ) : (
                <>
                  <ul className="space-y-2.5">
                    {cartLines.map(({ product, qty }) => (
                      <li
                        key={product.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface-muted/60 p-3"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold">{product.name}</div>
                          <div className="mt-0.5 text-xs font-extrabold text-primary">
                            {formatToman(product.price * qty)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => changeQty(product.id, 1)}
                            className="grid size-7 place-items-center rounded-lg bg-card border border-border"
                          >
                            <Plus size={12} />
                          </button>
                          <span className="min-w-6 text-center text-xs font-bold">{toFaDigits(qty)}</span>
                          <button
                            type="button"
                            onClick={() => changeQty(product.id, -1)}
                            className="grid size-7 place-items-center rounded-lg bg-card border border-border"
                          >
                            {qty === 1 ? <Trash2 size={12} className="text-rose-600" /> : <Minus size={12} />}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>

                  <div className="space-y-1.5 rounded-xl border border-border bg-surface p-3 text-xs">
                    <div className="flex justify-between text-ink-muted">
                      <span>جمع کالاها</span>
                      <span>{formatToman(subtotal)}</span>
                    </div>
                    <div className="flex justify-between text-ink-muted">
                      <span>هزینه ارسال</span>
                      <span>{shipping === 0 ? "رایگان" : formatToman(shipping)}</span>
                    </div>
                    <div className="flex justify-between border-t border-border pt-2 text-sm font-black text-primary">
                      <span>مبلغ قابل پرداخت</span>
                      <span>{formatToman(grandTotal)}</span>
                    </div>
                  </div>

                  <form onSubmit={submitOrder} className="space-y-2.5">
                    <div className="text-xs font-extrabold">مشخصات تحویل گیرنده</div>
                    <input
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="نام و نام خانوادگی"
                      className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs outline-none focus:border-primary"
                    />
                    <input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="شماره موبایل (مثلاً ۰۹۱۲۳۴۵۶۷۸۹)"
                      className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs outline-none focus:border-primary"
                    />
                    <textarea
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="نشانی دقیق ارسال و کد پستی"
                      rows={2}
                      className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs outline-none focus:border-primary"
                    />
                    {formError && <p className="text-xs font-semibold text-rose-600">{formError}</p>}
                    <button
                      type="submit"
                      className="w-full rounded-xl bg-primary py-2.5 text-xs font-extrabold text-white transition hover:opacity-90"
                    >
                      ثبت نهایی سفارش ({formatToman(grandTotal)})
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
`;

export const TOMAN_SHOP_KIT: StarterKitDefinition = {
  id: "toman-shop",
  title: "فروشگاه آنلاین تومانی",
  subtitle: "ویترین محصول، فیلتر دسته‌بندی، سبد خرید کشویی و پیگیری سفارش با تاریخ شمسی",
  category: "commerce",
  badge: "پرفروش‌ترین",
  icon: "layers",
  kind: "website",
  defaultTemplate: "web",
  needsCloud: false,
  designStyle: "modern-vibrant",
  primaryColor: "#4f46e5",
  highlights: ["سبد خرید کشویی با محاسبه ارسال رایگان", "جست‌وجوی آنی و فیلتر دسته‌بندی", "ثبت سفارش و پیگیری با تاریخ شمسی"],
  screenNames: ["ویترین فروشگاه", "سبد خرید و تسویه", "پیگیری سفارش‌ها"],
  idea: "یک فروشگاه آنلاین مدرن با قیمت‌گذاری تومانی، جست‌وجوی آنی، فیلتر دسته‌بندی محصولات، سبد خرید کشویی با محاسبه خودکار هزینه ارسال و فرم ثبت و پیگیری سفارش‌ها به تاریخ شمسی.",
  spec: {
    appName: "فروشگاه آنلاین نگارستان",
    summary:
      "فروشگاه آنلاین مدرن و واکنش‌گرا با نمایش محصولات به تومان، جست‌وجو و فیلتر دسته‌بندی، سبد خرید کشویی، محاسبه ارسال رایگان و تاریخچه سفارش‌ها به تاریخ شمسی.",
    language: "fa",
    targetUsers: "فروشندگان اینستاگرامی، فروشگاه‌های آنلاین و مشتریان خرید اینترنتی",
    screens: [
      {
        name: "ویترین فروشگاه",
        purpose: "نمایش محصولات با فیلتر دسته‌بندی، جست‌وجو، امتیاز و قیمت تومانی",
        elements: ["بنر ارسال رایگان", "فیلتر دسته‌بندی", "کادر جست‌وجو", "کارت محصول و افزودن به سبد"],
      },
      {
        name: "سبد خرید و تسویه",
        purpose: "مدیریت تعداد کالاها، محاسبه جمع کل تومانی و ثبت اطلاعات ارسال",
        elements: ["لیست اقلام سبد", "محاسبه هزینه ارسال", "فرم نام، موبایل و آدرس", "دکمه ثبت نهایی سفارش"],
      },
      {
        name: "پیگیری سفارش‌ها",
        purpose: "مشاهده کد پیگیری، وضعیت آماده‌سازی و تاریخ شمسی سفارش‌های ثبت‌شده",
        elements: ["کارت سفارش", "کد پیگیری", "نشان وضعیت سفارش", "مبلغ کل تومانی"],
      },
    ],
    features: [
      "نمایش محصولات با قیمت تومانی، تخفیف و نشان موجودی",
      "جست‌وجوی لحظه‌ای و فیلتر دسته‌بندی کالاها",
      "سبد خرید کشویی با تغییر تعداد و محاسبه خودکار ارسال رایگان",
      "فرم ثبت سفارش مشتری با ذخیره ماندگار و صدور کد پیگیری",
      "تاریخچه سفارش‌ها با تاریخ شمسی فارسی",
    ],
    dataModel: [
      {
        entity: "Product",
        fields: [
          { name: "name", type: "string" },
          { name: "category", type: "string" },
          { name: "price", type: "number" },
          { name: "stock", type: "number" },
        ],
      },
      {
        entity: "Order",
        fields: [
          { name: "customerName", type: "string" },
          { name: "phone", type: "string" },
          { name: "total", type: "number" },
          { name: "status", type: "string" },
        ],
      },
    ],
    needsBackend: false,
    backendReason: "در نسخهٔ آماده تمام سبد خرید و سفارش‌ها به‌صورت فوری روی مرورگر ذخیره می‌شوند و آمادهٔ اتصال به سرور است.",
    devicePermissions: [],
    designNotes: "سبک مدرن پرانرژی با کارت‌های تمیز، رنگ اصلی نیلی و چیدمان کاملاً راست‌به‌چپ فارسی.",
    designStyle: "modern-vibrant",
    valueProposition: "فروش مستقیم ۲۴ ساعته بدون کارمزد واسطه‌ها با تجربهٔ خرید سریع در موبایل و دسکتاپ",
    userFlows: ["ویترین فروشگاه ← سبد خرید و تسویه ← پیگیری سفارش‌ها"],
    sampleContent: ["هدفون بی‌سیم نویزکنسلینگ پرو", "اسپرسوساز دستی سفری", "کوله‌پشتی ضدآب لپ‌تاپ"],
    primaryColor: "#4f46e5",
    starterKitId: "toman-shop",
    businessModules: [],
  },
  libraries: ["lucide-react"],
  files: [
    { path: "src/data.ts", content: DATA_TS },
    { path: "src/App.tsx", content: APP_TSX },
  ],
};
