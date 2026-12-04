import { isStarterKitId, STARTER_KIT_IDS, type StarterKitId } from "./ids";
import type { StarterKitMeta } from "./types";

export { isStarterKitId, STARTER_KIT_IDS, type StarterKitId };

/**
 * Lightweight Starter Kit catalog metadata safe to import from client components
 * (keeps full kit source code exclusively on the server).
 */
export const STARTER_KIT_CATALOG: readonly StarterKitMeta[] = [
  {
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
    highlights: [
      "سبد خرید کشویی با محاسبه ارسال رایگان",
      "جست‌وجوی آنی و فیلتر دسته‌بندی",
      "ثبت سفارش و پیگیری با تاریخ شمسی",
    ],
    screenNames: ["ویترین فروشگاه", "سبد خرید و تسویه", "پیگیری سفارش‌ها"],
    idea: "یک فروشگاه آنلاین مدرن با قیمت‌گذاری تومانی، جست‌وجوی آنی، فیلتر دسته‌بندی محصولات، سبد خرید کشویی با محاسبه خودکار هزینه ارسال و فرم ثبت و پیگیری سفارش‌ها به تاریخ شمسی.",
  },
  {
    id: "clinic-booking",
    title: "سامانه نوبت‌دهی کلینیک و سالن",
    subtitle: "معرفی خدمات و تعرفه تومانی، انتخاب روز و ساعت شمسی و داشبورد مدیریت نوبت‌ها",
    category: "booking",
    badge: "آماده اجرا",
    icon: "clock",
    kind: "website",
    defaultTemplate: "web",
    needsCloud: false,
    designStyle: "minimal-clean",
    primaryColor: "#087a63",
    highlights: [
      "انتخاب خدمت و متخصص با تعرفه تومانی",
      "انتخاب روز شمسی و ساعت حضور",
      "داشبورد مدیریت و تغییر وضعیت نوبت",
    ],
    screenNames: ["انتخاب خدمت و رزرو نوبت", "داشبورد نوبت‌های ثبت‌شده"],
    idea: "یک سامانه نوبت‌دهی آنلاین حرفه‌ای برای کلینیک، سالن یا مرکز مشاوره با فهرست خدمات و تعرفه تومانی، انتخاب متخصص، انتخاب روز شمسی و بازه زمانی و داشبورد مدیریت و تغییر وضعیت نوبت‌ها.",
  },
  {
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
    highlights: [
      "دسته‌بندی بار گرم، سرد، کیک و غذا",
      "سفارش مستقیم با شماره میز",
      "فرم رزرو میز با ساعت و تعداد نفرات",
    ],
    screenNames: ["منوی دیجیتال و سفارش میز", "رزرو آنلاین میز"],
    idea: "یک وب‌سایت منوی دیجیتال کافه و رستوران با حس‌وحال گرم و صمیمی، دسته‌بندی نوشیدنی‌ها و غذاها به تومان، جست‌وجو، سبد سفارش روی میز و فرم رزرو آنلاین میز.",
  },
  {
    id: "corporate-landing",
    title: "لندینگ و سایت شرکتی رسمی",
    subtitle: "معرفی برند، شاخص‌های اعتماد، خدمات با تعرفه تومانی، نمونه‌پروژه‌ها و فرم مشاوره",
    category: "business",
    badge: "شرکتی B2B",
    icon: "globe",
    kind: "website",
    defaultTemplate: "web",
    needsCloud: false,
    designStyle: "corporate-formal",
    primaryColor: "#1d4ed8",
    highlights: [
      "بخش معرفی و آمار دستاوردها",
      "خدمات تخصصی و مطالعات موردی",
      "فرم درخواست مشاوره و استعلام",
    ],
    screenNames: ["صفحه اصلی", "خدمات تخصصی", "پروژه‌ها و مشتریان", "درخواست مشاوره"],
    idea: "یک وب‌سایت شرکتی رسمی و ساختارمند شامل صفحه معرفی برند و آمار کلیدی، معرفی خدمات با تعرفه شروع به تومان، مطالعات موردی مشتریان و فرم ثبت درخواست مشاوره و تماس.",
  },
  {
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
    highlights: [
      "کارت‌های شاخص ارزش قیف و فروش موفق",
      "فیلتر مراحل (سرنخ جدید تا موفق)",
      "ثبت سرنخ جدید و یادداشت پیگیری",
    ],
    screenNames: ["داشبورد و قیف فروش", "ثبت فرصت فروش جدید"],
    idea: "یک پنل مدیریت ارتباط با مشتری (CRM) و پیگیری فروش با کارت‌های شاخص ارزش کل قیف و فروش قطعی به تومان، فیلتر مراحل مذاکره (سرنخ جدید، مذاکره، ارسال پیشنهاد، موفق)، جست‌وجو و فرم ثبت سرنخ و یادداشت پیگیری.",
  },
  {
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
    highlights: [
      "کارکرد ۱۰۰٪ آفلاین روی گوشی اندروید",
      "نوار تب پایین و دکمه‌های لمسی استاندارد",
      "نوار پیشرفت و گزارش خلاصه شیفت",
    ],
    screenNames: ["چک‌لیست روزانه", "ثبت مورد بازرسی", "گزارش پیشرفت شیفت"],
    idea: "یک اپلیکیشن اندروید آفلاین ثبت گزارش و بازرسی میدانی روزانه با چک‌لیست اولویت‌دار، فیلتر موارد فوری و انجام‌نشده، یادداشت فنی، نوار پیشرفت روزانه و تاریخ شمسی.",
  },
] as const;

const META_MAP = new Map<StarterKitId, StarterKitMeta>(STARTER_KIT_CATALOG.map((item) => [item.id, item]));

export function getStarterKitMeta(id?: string | null): StarterKitMeta | null {
  if (!id || !isStarterKitId(id)) return null;
  return META_MAP.get(id) ?? null;
}
