import type { IconName } from "@/components/ui/Icon";
import { BUSINESS_MODULE_IDS, isBusinessModuleId, type BusinessModuleId } from "./ids";

export { BUSINESS_MODULE_IDS, isBusinessModuleId, type BusinessModuleId };

export interface BusinessModuleMeta {
  id: BusinessModuleId;
  title: string;
  subtitle: string;
  badge: string;
  icon: IconName;
  deliverables: string[];
  envVars: string[];
  aiWirePrompt: string;
}

/**
 * Client-safe catalog of Plug-and-Play Business Modules (P2-3).
 * Full TypeScript/HTML code generators stay on the server in `src/lib/business-modules/index.ts`.
 */
export const BUSINESS_MODULE_CATALOG: readonly BusinessModuleMeta[] = [
  {
    id: "telegram-bale-alerts",
    title: "اطلاع‌رسانی خودکار تلگرام و بله",
    subtitle: "ارسال آنی گزارش سفارش، رزرو نوبت یا فرم تماس جدید به ربات تلگرام یا بله مدیر",
    badge: "اتوماسیون",
    icon: "zap",
    deliverables: [
      "قالب آماده پیام فارسی سفارش و نوبت با تاریخ شمسی",
      "پشتیبانی هم‌زمان از Bot API تلگرام و پیام‌رسان بله",
      "حالت پیش‌نمایش و تست ایمن پیش از اتصال توکن ربات",
    ],
    envVars: ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID", "BALE_BOT_TOKEN", "BALE_CHAT_ID"],
    aiWirePrompt:
      "ماژول اطلاع‌رسانی تلگرام و بله (src/lib/modules/telegramBale.ts) نصب شده است؛ آن را به فرم ثبت سفارش/نوبت/تماس متصل کن و یک دکمه تست اعلان به مدیر در بخش تنظیمات یا پس از ثبت نمایش بده.",
  },
  {
    id: "payment-gateway",
    title: "اسکلت آمادهٔ درگاه پرداخت (زرین‌پال / Stripe)",
    subtitle: "فرایند استاندارد شروع پرداخت تومانی زرین‌پال و دلاری Stripe با شبیه‌ساز سندباکس برای تست",
    badge: "فروش و درآمد",
    icon: "credit-card",
    deliverables: [
      "کلاینت استاندارد درخواست و تأیید پرداخت زرین‌پال v4 (تومان/ریال)",
      "اسکلت آماده Stripe Checkout برای پرداخت بین‌المللی",
      "حالت آزمایشی (Sandbox) برای بررسی کامل جریان تسویه در پیش‌نمایش زنده",
    ],
    envVars: ["ZARINPAL_MERCHANT_ID", "ZARINPAL_CALLBACK_URL", "STRIPE_SECRET_KEY"],
    aiWirePrompt:
      "ماژول درگاه پرداخت زرین‌پال و Stripe (src/lib/modules/paymentGateway.ts) نصب شده است؛ دکمه «پرداخت آنلاین» را در سبد خرید یا فرم رزرو به این ماژول وصل کن و رسید/کد پیگیری را به کاربر نمایش بده.",
  },
  {
    id: "otp-admin",
    title: "ورود با موبایل (OTP) و پنل مدیریت (Admin CRUD)",
    subtitle: "احراز هویت با شماره موبایل ایران، کد یک‌بارمصرف تایمردار و پنل مدیریت سفارش‌ها و آیتم‌ها",
    badge: "مدیریت و امنیت",
    icon: "shield",
    deliverables: [
      "اعتبارسنجی شماره موبایل ایران (۰۹xxxxxxxxx) و کد تأیید ۶ رقمی",
      "پنل مدیریت کشویی آماده (Admin CRUD) با جست‌وجو، ویرایش و حذف",
      "ذخیره‌سازی ایمن نشست مدیر و آماده اتصال به پنل پیامک",
    ],
    envVars: ["OTP_SMS_API_KEY", "OTP_SMS_SENDER", "ADMIN_PHONE_NUMBERS"],
    aiWirePrompt:
      "ماژول ورود با شماره موبایل (OTP) و پنل مدیریت (src/lib/modules/otpAdmin.ts و src/components/modules/OtpAdminDrawer.tsx) نصب شده است؛ یک دکمه «ورود / پنل مدیریت» در هدر اضافه کن که این پنل را باز کند و رکوردهای اصلی برنامه را مدیریت کند.",
  },
  {
    id: "seo-pack",
    title: "پک سئوی خودکار (Meta، OpenGraph، Schema)",
    subtitle: "بهینه‌سازی کامل برای گوگل، اشتراک‌گذاری در شبکه‌های اجتماعی، robots.txt و sitemap.xml",
    badge: "رشد و سئو",
    icon: "globe",
    deliverables: [
      "تگ‌های کامل OpenGraph، Twitter Card و Canonical در index.html",
      "داده ساختاریافته JSON-LD (Schema.org) متناسب با نام و توضیحات برند",
      "فایل‌های آماده robots.txt، sitemap.xml و تغییر پویا عنوان صفحات",
    ],
    envVars: ["VITE_SITE_URL"],
    aiWirePrompt:
      "پک سئوی خودکار (src/lib/modules/seo.ts، index.html، robots.txt و sitemap.xml) نصب شده است؛ هنگام تغییر صفحه/تب در src/App.tsx تابع setPageSeo را با عنوان و توضیح فارسی همان صفحه صدا بزن.",
  },
] as const;

const CATALOG_MAP = new Map<BusinessModuleId, BusinessModuleMeta>(
  BUSINESS_MODULE_CATALOG.map((item) => [item.id, item]),
);

export function getBusinessModuleMeta(id: BusinessModuleId): BusinessModuleMeta {
  return CATALOG_MAP.get(id)!;
}
