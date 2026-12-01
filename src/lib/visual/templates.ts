import type { VisualProject, VisualComponent } from "./schema";

export type VisualTemplateId = "daily" | "maintenance" | "appointment" | "store" | "crm";

export const VISUAL_TEMPLATE_LABELS: Record<VisualTemplateId, string> = {
  daily: "قالب گزارش روزانه",
  maintenance: "قالب تعمیرات",
  appointment: "قالب نوبت‌دهی",
  store: "قالب فروشگاه آنلاین",
  crm: "قالب باشگاه مشتریان",
};

const definitions: Record<
  VisualTemplateId,
  { primary: string; title: string; pages: [string, string, string, string][] }
> = {
  daily: {
    primary: "#087a63",
    title: "گزارش روزانه",
    pages: [
      ["خانه", "/", "نمای کلی گزارش‌های روزانه و درصد پیشرفت فعالیت‌ها", "ثبت گزارش امروز"],
      ["گزارش‌ها", "/reports", "فهرست گزارش‌های ثبت‌شده به تفکیک تاریخ شمسی", "مشاهده جزئیات"],
      ["گزارش جدید", "/new-report", "فرم ثبت فعالیت، نفرات و یادداشت بازدید میدانی", "ذخیره در فهرست"],
      ["وضعیت", "/status", "خلاصه وضعیت آیتم‌های باز و تکمیل‌شده", "به‌روزرسانی وضعیت"],
    ],
  },
  maintenance: {
    primary: "#0f766e",
    title: "درخواست تعمیرات",
    pages: [
      ["داشبورد", "/", "نمای کلی درخواست‌های تعمیرات و موارد فوری", "ثبت اعلام خرابی"],
      ["درخواست جدید", "/request", "ثبت مشخصات تجهیز، شرح ایراد و سطح اولویت", "ارسال به واحد فنی"],
      ["درخواست‌ها", "/requests", "فهرست تیکت‌های باز و در دست اقدام", "فیلتر بر اساس اولویت"],
      ["وضعیت", "/status", "گزارش زمان انجام و تاریخچه سرویس دوره‌ای", "تأیید اتمام کار"],
    ],
  },
  appointment: {
    primary: "#087a63",
    title: "نوبت‌دهی",
    pages: [
      ["معرفی", "/", "سامانه رزرو آنلاین نوبت با انتخاب سریع خدمت و ساعت حضور", "رزرو نوبت جدید"],
      ["خدمات", "/services", "فهرست خدمات تخصصی همراه با مدت زمان و تعرفه شفاف", "انتخاب خدمت"],
      ["زمان‌ها", "/times", "انتخاب روز و بازه زمانی آزاد در تقویم شمسی", "ادامه رزرو"],
      ["درخواست", "/booking", "تکمیل نام و شماره همراه و دریافت کد پیگیری نوبت", "قطعی‌کردن نوبت"],
    ],
  },
  store: {
    primary: "#087a63",
    title: "فروشگاه آنلاین",
    pages: [
      ["ویترین", "/", "معرفی محصولات منتخب با ارسال سریع و تضمین کیفیت", "مشاهده محصولات"],
      ["محصولات", "/products", "فهرست دسته‌بندی‌شده کالاها با قیمت به تومان", "افزودن به سبد خرید"],
      ["سبد خرید", "/cart", "مرور اقلام انتخابی، جمع کل سفارش و هزینه ارسال", "تکمیل سفارش"],
      ["پیگیری", "/orders", "مشاهده وضعیت آماده‌سازی و ارسال سفارش‌های مشتری", "استعلام سفارش"],
    ],
  },
  crm: {
    primary: "#0d6e5b",
    title: "باشگاه مشتریان",
    pages: [
      ["پیشخوان فروش", "/", "شاخص کل فروش ماهانه، مشتریان فعال و پیگیری‌های امروز", "افزودن مشتری جدید"],
      ["سرنخ‌ها", "/leads", "فهرست مشتریان بالقوه در مراحل مذاکره تا خرید قطعی", "ثبت نتیجه تماس"],
      ["مشتریان", "/customers", "پرونده خرید، امتیاز وفاداری و اطلاعات تماس مشتریان", "مشاهده سوابق"],
      ["گزارش فروش", "/analytics", "تحلیل نرخ تبدیل سرنخ‌ها و پرفروش‌ترین خدمات", "خروجی گزارش"],
    ],
  },
};

export function createVisualTemplate(kind: VisualTemplateId, nextId: () => string): VisualProject {
  const definition = definitions[kind];
  return {
    schemaVersion: 1,
    revision: 0,
    designTokens: { primary: definition.primary, background: "#ffffff", direction: "rtl" },
    pages: definition.pages.map(([title, route, text, cta]) => ({
      id: nextId(),
      title,
      route,
      components: [
        {
          id: nextId(),
          type: "heading",
          props: { text: title },
          style: { fontSize: 28, padding: 12, color: "#172d27" },
          children: [],
        } satisfies VisualComponent,
        {
          id: nextId(),
          type: "card",
          props: {},
          style: { padding: 16, radius: 16, background: "#f6f8f5", width: "full" },
          children: [
            {
              id: nextId(),
              type: "text",
              props: { text },
              style: { fontSize: 16, padding: 8, color: "#4c6156" },
              children: [],
            } satisfies VisualComponent,
            {
              id: nextId(),
              type: "button",
              props: { text: cta },
              style: { fontSize: 14, padding: 10, radius: 12, background: definition.primary, color: "#ffffff" },
              children: [],
            } satisfies VisualComponent,
          ],
        } satisfies VisualComponent,
      ],
    })),
  };
}
