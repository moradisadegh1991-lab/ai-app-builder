import type { IconName } from "@/components/ui/Icon";
import type { AppLanguage } from "@/lib/i18n";
import type { ProductTypeChoice } from "@/lib/idea-draft";
import type { ProjectView } from "@/lib/projects";

export type CapabilityChipId =
  | "cart-checkout"
  | "booking-calendar"
  | "admin-panel"
  | "dark-light"
  | "search-filter"
  | "charts-kpi"
  | "telegram-notify"
  | "offline-ready";

export interface CapabilityChip {
  id: CapabilityChipId;
  icon: IconName;
  /** Product types where this chip is most relevant (empty = all). */
  relevantFor?: ProductTypeChoice[];
  label: Record<AppLanguage, string>;
  snippet: Record<AppLanguage, string>;
}

/**
 * Google AI Studio–inspired "Supercharge" capability chips.
 * Toggling chips enriches the user's natural-language prompt without requiring technical phrasing.
 */
export const CAPABILITY_CHIPS: CapabilityChip[] = [
  {
    id: "cart-checkout",
    icon: "credit-card",
    relevantFor: ["website", "webapp"],
    label: {
      fa: "سبد خرید و سفارش",
      ar: "سلة تسوّق وطلبات",
      en: "Cart & Checkout",
    },
    snippet: {
      fa: "سبد خرید کشویی، محاسبهٔ جمع کل به تومان و فرم ثبت و پیگیری سفارش",
      ar: "سلة تسوّق جانبية مع حساب الإجمالي ونموذج إتمام وتتبع الطلب",
      en: "slide-out shopping cart with live totals and order checkout/tracking",
    },
  },
  {
    id: "booking-calendar",
    icon: "clock",
    relevantFor: ["website", "webapp", "app"],
    label: {
      fa: "نوبت‌دهی و تقویم",
      ar: "حجز مواعيد وتقويم",
      en: "Booking & Slots",
    },
    snippet: {
      fa: "انتخاب روز و ساعت آزاد با تقویم شمسی و ثبت رزرو با کد پیگیری",
      ar: "اختيار اليوم والوقت المتاح عبر التقويم مع رقم متابعة للحجز",
      en: "interactive date & time-slot booking with confirmation tracking code",
    },
  },
  {
    id: "admin-panel",
    icon: "shield",
    relevantFor: ["website", "webapp", "app"],
    label: {
      fa: "پنل مدیریت",
      ar: "لوحة تحكم إدارية",
      en: "Admin Dashboard",
    },
    snippet: {
      fa: "پنل مدیریت برای افزودن/ویرایش آیتم‌ها و تغییر وضعیت درخواست‌ها",
      ar: "لوحة إدارة لإضافة وتعديل العناصر وتحديث حالة الطلبات",
      en: "admin management panel to add/edit items and update request statuses",
    },
  },
  {
    id: "search-filter",
    icon: "search",
    label: {
      fa: "جست‌وجو و فیلتر آنی",
      ar: "بحث وتصفية فورية",
      en: "Instant Search",
    },
    snippet: {
      fa: "جست‌وجوی زنده، فیلتر دسته‌بندی و مرتب‌سازی سریع نتایج",
      ar: "بحث فوري وتصفية حسب التصنيفات وفرز سريع للنتائج",
      en: "live instant search, category filters, and fast sorting",
    },
  },
  {
    id: "charts-kpi",
    icon: "activity",
    label: {
      fa: "داشبورد آمار و نمودار",
      ar: "إحصائيات ورسوم بيانية",
      en: "KPI Charts",
    },
    snippet: {
      fa: "کارت‌های خلاصه آمار (KPI) و نمودار تعاملی روند عملکرد",
      ar: "بطاقات مؤشرات أداء (KPI) ورسوم بيانية تفاعلية للاتجاهات",
      en: "summary KPI cards and interactive trend charts",
    },
  },
  {
    id: "dark-light",
    icon: "moon",
    label: {
      fa: "حالت تاریک و روشن",
      ar: "الوضع الداكن والفاتح",
      en: "Dark / Light Mode",
    },
    snippet: {
      fa: "دکمهٔ تغییر فوری بین تم روشن و حالت تاریک با کنتراست بالا",
      ar: "زر تبديل فوري بين الوضع الفاتح والداكن بتباين مريح",
      en: "instant light/dark theme toggle with crisp contrast",
    },
  },
  {
    id: "telegram-notify",
    icon: "zap",
    relevantFor: ["website", "webapp"],
    label: {
      fa: "فرم سریع و پیام‌رسان",
      ar: "نموذج تواصل وتنبيه",
      en: "Smart Forms & Alerts",
    },
    snippet: {
      fa: "فرم تماس/درخواست هوشمند با اعلان آنی و آمادهٔ اتصال به تلگرام یا واتساپ",
      ar: "نموذج تواصل وطلب ذكي مع إشعار فوري جاهز للربط بتلغرام أو واتساب",
      en: "smart lead/contact form with instant confirmation ready for Telegram/WhatsApp",
    },
  },
  {
    id: "offline-ready",
    icon: "smartphone",
    relevantFor: ["app"],
    label: {
      fa: "کارکرد آفلاین گوشی",
      ar: "العمل دون إنترنت",
      en: "Offline-First",
    },
    snippet: {
      fa: "ذخیره‌سازی محلی روی گوشی برای کارکرد کامل حتی بدون اینترنت",
      ar: "تخزين محلي على الهاتف للعمل الكامل حتى دون اتصال بالإنترنت",
      en: "local on-device storage for seamless offline mobile usage",
    },
  },
];

export function getCapabilityChipsForProduct(productType: ProductTypeChoice): CapabilityChip[] {
  return CAPABILITY_CHIPS.filter(
    (chip) => !chip.relevantFor || chip.relevantFor.includes(productType),
  );
}

/**
 * Cleanly appends selected capability chip snippets to the user's idea without duplicating
 * snippets that are already present in the text.
 */
export function composeIdeaWithCapabilities(
  baseIdea: string,
  selectedChipIds: CapabilityChipId[],
  lang: AppLanguage,
): string {
  const trimmed = baseIdea.trim();
  if (selectedChipIds.length === 0) return trimmed;

  const uniqueIds = [...new Set(selectedChipIds)];
  const missingSnippets = uniqueIds
    .map((id) => CAPABILITY_CHIPS.find((c) => c.id === id)?.snippet[lang])
    .filter((snippet): snippet is string => Boolean(snippet))
    .filter((snippet) => !trimmed.includes(snippet));

  if (missingSnippets.length === 0) return trimmed;

  const prefix =
    lang === "fa"
      ? "امکانات کلیدی انتخاب‌شده:"
      : lang === "ar"
        ? "المزايا الأساسية المختارة:"
        : "Selected key capabilities:";
  const list = missingSnippets.map((item) => `- ${item}`).join("\n");

  return trimmed ? `${trimmed}\n\n${prefix}\n${list}` : `${prefix}\n${list}`;
}

export interface LuckyIdeaEntry {
  id: string;
  productType: ProductTypeChoice;
  title: Record<AppLanguage, string>;
  idea: Record<AppLanguage, string>;
  suggestedChips: CapabilityChipId[];
}

export const LUCKY_IDEAS: LuckyIdeaEntry[] = [
  {
    id: "specialty-roastery",
    productType: "website",
    title: {
      fa: "رستری و فروشگاه قهوه تخصصی",
      ar: "محمصة ومتجر قهوة مختصة",
      en: "Specialty Coffee Roastery Store",
    },
    idea: {
      fa: "وب‌سایت فروشگاه قهوه تخصصی با معرفی دانه‌های برشته‌کاری روز، فیلتر بر اساس روش دم‌آوری (اسپرسو، وی۶۰، فرنچ‌پرس)، انتخاب وزن و نوع آسیاب، سبد خرید کشویی با قیمت تومانی و صفحهٔ پیگیری سفارش.",
      ar: "موقع متجر قهوة مختصة يعرض المحاصيل المحمّصة حديثاً مع تصفية حسب طريقة التحضير، اختيار الوزن ودرجة الطحن، سلة تسوّق جانبية وتتبع الطلب.",
      en: "A specialty coffee roastery storefront showcasing fresh single-origin beans, brew-method filters, grind & weight selectors, slide-out cart, and order tracking.",
    },
    suggestedChips: ["cart-checkout", "search-filter"],
  },
  {
    id: "boutique-bakery",
    productType: "website",
    title: {
      fa: "قنادی آنلاین و سفارش کیک اختصاصی",
      ar: "مخبز إلكتروني وطلب كيك مخصّص",
      en: "Artisan Bakery & Custom Cake Orders",
    },
    idea: {
      fa: "سایت قنادی مدرن با گالری کیک‌ها و شیرینی‌های روز، محاسبه‌گر سفارش کیک اختصاصی (انتخاب طعم، وزن، نوشته روی کیک و تاریخ تحویل شمسی)، سبد خرید و فرم ارسال فوری.",
      ar: "موقع مخبز وحلويات عصري مع معرض الكيك اليومي، أداة تخصيص الكيك (النكهة، الوزن، العبارة، وتاريخ التسليم)، سلة تسوّق وطلب سريع.",
      en: "An artisan bakery website with a daily pastry showcase, custom cake builder (flavor, weight, inscription, delivery date), shopping cart, and quick checkout.",
    },
    suggestedChips: ["cart-checkout", "telegram-notify"],
  },
  {
    id: "architecture-studio",
    productType: "website",
    title: {
      fa: "استودیوی معماری و طراحی داخلی",
      ar: "استوديو عمارة وتصميم داخلي",
      en: "Architecture & Interior Design Studio",
    },
    idea: {
      fa: "وب‌سایت معرفی استودیوی معماری و بازسازی با نمایش پروژه‌های قبل و بعد، فیلتر نوع پروژه (مسکونی، اداری، کافه)، برآوردگر اولیه هزینه بازسازی بر اساس متراژ و فرم درخواست مشاوره.",
      ar: "موقع استوديو عمارة وتصميم داخلي يعرض مشاريع قبل وبعد مع تصفية حسب نوع المشروع، حاسبة تقديرية لتكلفة التجديد حسب المساحة ونموذج حجز استشارة.",
      en: "An architecture & interior design studio website with before/after project portfolios, category filters, square-meter renovation estimator, and consultation booking.",
    },
    suggestedChips: ["search-filter", "dark-light"],
  },
  {
    id: "dental-clinic-portal",
    productType: "webapp",
    title: {
      fa: "سامانه نوبت‌دهی و پرونده کلینیک دندانپزشکی",
      ar: "نظام مواعيد وملفات عيادة أسنان",
      en: "Dental Clinic Booking & Patient Portal",
    },
    idea: {
      fa: "وب‌اپلیکیشن نوبت‌دهی و مدیریت کلینیک دندانپزشکی با انتخاب پزشک و نوع درمان، تقویم شمسی وقت‌های آزاد، ثبت نوبت با کد پیگیری و پنل منشی برای تأیید، تغییر ساعت و مشاهده آمار مراجعات روزانه.",
      ar: "تطبيق ويب لحجز وإدارة عيادة أسنان مع اختيار الطبيب ونوع العلاج، تقويم الأوقات المتاحة، رمز متابعة للحجز، ولوحة للسكرتارية لتأكيد المواعيد وإحصائيات اليوم.",
      en: "A dental clinic booking and management web app with doctor & treatment selection, live available time slots, booking reference codes, and a receptionist dashboard.",
    },
    suggestedChips: ["booking-calendar", "admin-panel"],
  },
  {
    id: "freelancer-finance",
    productType: "webapp",
    title: {
      fa: "داشبورد مدیریت پروژه و فاکتور فریلنسرها",
      ar: "لوحة إدارة المشاريع والفواتير للمستقلين",
      en: "Freelancer Project & Invoice Hub",
    },
    idea: {
      fa: "وب‌اپلیکیشن مدیریت پروژه‌ها، زمان‌بندی تسک‌ها و صدور فاکتور تومانی برای فریلنسرها و تیم‌های کوچک، همراه با وضعیت پرداخت (پرداخت‌شده، در انتظار، سررسید گذشته)، نمودار درآمد ماهانه و لیست مشتریان.",
      ar: "تطبيق ويب لإدارة المشاريع والمهام وإصدار الفواتير للمستقلين والفرق الصغيرة مع حالة الدفع، رسم بياني للدخل الشهري ودليل العملاء.",
      en: "A freelancer hub web app for tracking client projects, milestone tasks, and invoices with payment status badges, monthly revenue charts, and client directory.",
    },
    suggestedChips: ["charts-kpi", "dark-light"],
  },
  {
    id: "gym-membership",
    productType: "webapp",
    title: {
      fa: "پنل مدیریت باشگاه ورزشی و برنامه‌های تمرینی",
      ar: "نظام إدارة النادي الرياضي وبرامج التمرين",
      en: "Fitness Club & Member Portal",
    },
    idea: {
      fa: "وب‌اپلیکیشن مدیریت باشگاه ورزشی شامل ثبت اعضا، پیگیری تاریخ انقضای شهریه به تاریخ شمسی، انتخاب کلاس‌های گروهی، داشبورد حضور روزانه و هشدار تمدید اشتراک.",
      ar: "تطبيق ويب لإدارة نادٍ رياضي يشمل تسجيل الأعضاء، متابعة انتهاء الاشتراك، حجز الحصص الجماعية، لوحة الحضور اليومي وتنبيهات التجديد.",
      en: "A fitness club management web app with member profiles, subscription expiry tracking, group class scheduling, daily attendance KPIs, and renewal reminders.",
    },
    suggestedChips: ["admin-panel", "charts-kpi"],
  },
  {
    id: "smart-expense-app",
    productType: "app",
    title: {
      fa: "اپ هوشمند مدیریت دخل‌وخرج و بودجه",
      ar: "تطبيق ذكي لإدارة المصاريف والميزانية",
      en: "Smart Budget & Expense Tracker App",
    },
    idea: {
      fa: "اپلیکیشن اندروید مدیریت هزینه‌های روزانه و درآمدها به تومان با دسته‌بندی رنگی (خوراک، حمل‌ونقل، قبوض، پس‌انداز)، تعیین سقف بودجه ماهانه، نمودار سهم هر دسته و کارکرد کامل آفلاین روی گوشی.",
      ar: "تطبيق أندرويد لإدارة المصاريف والدخل اليومي مع تصنيفات ملوّنة، تحديد سقف الميزانية الشهرية، رسوم بيانية لنسبة كل فئة وعمل كامل دون إنترنت.",
      en: "An offline-first Android personal finance app for logging daily income and expenses with color-coded categories, monthly budget limits, and spending breakdown charts.",
    },
    suggestedChips: ["charts-kpi", "offline-ready"],
  },
  {
    id: "habit-focus-app",
    productType: "app",
    title: {
      fa: "اپ عادت‌سازی و تایمر تمرکز روزانه",
      ar: "تطبيق بناء العادات ومؤقّت التركيز",
      en: "Daily Habit Streak & Focus Timer App",
    },
    idea: {
      fa: "اپلیکیشن اندروید ساخت عادت‌های روزانه و تایمر تمرکز پومودورو با شمارنده روزهای پیوسته (Streak)، لیست کارهای امروز، نمودار پیشرفت هفتگی و حالت تاریک چشم‌نواز.",
      ar: "تطبيق أندرويد لبناء العادات اليومية مع مؤقّت بومودورو للتركيز، عدّاد الأيام المتتالية، قائمة مهام اليوم، رسم التقدم الأسبوعي والوضع الداكن.",
      en: "An Android daily habit & Pomodoro focus app with streak counters, today's checklist, weekly completion chart, and eye-friendly dark mode.",
    },
    suggestedChips: ["offline-ready", "dark-light"],
  },
  {
    id: "site-inspection-app",
    productType: "app",
    title: {
      fa: "اپ چک‌لیست ایمنی و بازرسی کارگاه",
      ar: "تطبيق قوائم السلامة والتفتيش الميداني",
      en: "Safety & Site Inspection Checklist App",
    },
    idea: {
      fa: "اپلیکیشن اندروید بازرسی ایمنی و فنی کارگاه با چک‌لیست‌های قابل‌تنظیم، ثبت وضعیت (تأیید، نیازمند اصلاح، بحرانی)، یادداشت بازرس، جست‌وجو در گزارش‌های قبلی و خلاصه درصد انطباق روزانه.",
      ar: "تطبيق أندرويد لتفتيش السلامة والمواقع الميدانية مع قوائم تحقق مرنة، حالة الفحص، ملاحظات المفتش، البحث في السجل وملخص نسبة الالتزام اليومي.",
      en: "An offline Android field safety inspection app with customizable checklists, pass/fix/critical statuses, inspector notes, report search, and daily compliance KPIs.",
    },
    suggestedChips: ["offline-ready", "search-filter"],
  },
];

/**
 * Picks a fresh "I'm Feeling Lucky" idea matching the product type (avoiding repeating the current idea).
 */
export function pickLuckyIdea(
  productType: ProductTypeChoice,
  lang: AppLanguage,
  currentIdea = "",
  randomValue?: number,
): LuckyIdeaEntry {
  const pool = LUCKY_IDEAS.filter((entry) => entry.productType === productType);
  const candidates = pool.length > 0 ? pool : LUCKY_IDEAS;
  const normalizedCurrent = currentIdea.trim();
  const nonRepeating = candidates.filter((entry) => entry.idea[lang].trim() !== normalizedCurrent);
  const effective = nonRepeating.length > 0 ? nonRepeating : candidates;
  const r = typeof randomValue === "number" ? Math.min(0.999999, Math.max(0, randomValue)) : Math.random();
  const index = Math.floor(r * effective.length);
  return effective[index] ?? effective[0]!;
}

export interface StudioCheckpointItem {
  id: string;
  versionNumber: number;
  kind: string;
  summary: string;
  fileCount: number;
  createdAt: string;
  isCurrent: boolean;
  model: string;
}

/**
 * Builds an ordered timeline of Studio Checkpoints (oldest -> newest) for the Split Studio conversation rail.
 */
export function buildStudioCheckpoints(project: Pick<ProjectView, "generations">): StudioCheckpointItem[] {
  const gens = project.generations ?? [];
  if (gens.length === 0) return [];
  // project.generations is newest-first; reverse so the conversation rail flows naturally top -> bottom.
  return [...gens].reverse().map((gen, idx) => ({
    id: gen.id,
    versionNumber: idx + 1,
    kind: gen.kind,
    summary: gen.notes ?? "",
    fileCount: gen.fileCount,
    createdAt: gen.createdAt,
    isCurrent: gen.isCurrent,
    model: gen.model,
  }));
}
