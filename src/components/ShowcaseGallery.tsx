"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { formatLocalizedNumber, pickLang, projectKindLabel, type AppLanguage } from "@/lib/i18n";
import { IDEA_DRAFT_KEY, IDEA_DRAFT_PRODUCT_KEY } from "@/lib/idea-draft";
import {
  SHOWCASE_CATEGORIES,
  type ShowcaseCategoryFilter,
  type ShowcaseItem,
} from "@/lib/showcase-shared";
import { api } from "./api";
import { Icon } from "./ui/Icon";

const CATEGORY_LABELS: Record<ShowcaseCategoryFilter, Record<AppLanguage, string>> = {
  all: { fa: "همه نمونه‌کارها", ar: "جميع النماذج", en: "All Showcases" },
  commerce: { fa: "فروشگاه و کافه", ar: "المتاجر والمقاهي", en: "Stores & Cafés" },
  booking: { fa: "نوبت‌دهی و خدمات", ar: "الحجوزات والخدمات", en: "Booking & Services" },
  business: { fa: "شرکتی و CRM", ar: "الشركات وCRM", en: "Business & CRM" },
  mobile: { fa: "اپ اندروید (APK)", ar: "تطبيقات أندرويد (APK)", en: "Android Apps (APK)" },
  game: { fa: "بازی (Phaser 3)", ar: "ألعاب (Phaser 3)", en: "Games (Phaser 3)" },
  content: { fa: "آموزش و محتوا", ar: "التعليم والمحتوى", en: "Courses & Content" },
};

interface LocalizedStarterItem {
  title: string;
  tagline: string;
  badge: string;
  screens: string[];
  features: string[];
  ideaPrompt: string;
}

const STARTER_KIT_I18N: Record<string, Record<Exclude<AppLanguage, "fa">, LocalizedStarterItem>> = {
  "toman-shop": {
    ar: {
      title: "متجر إلكتروني متكامل",
      tagline: "واجهة منتجات وتصفية حسب التصنيف وسلة تسوّق جانبية وتتبع الطلبات",
      badge: "الأكثر مبيعاً",
      screens: ["واجهة المتجر", "السلة والدفع", "تتبع الطلبات"],
      features: [
        "سلة تسوّق جانبية مع حساب الشحن المجاني",
        "بحث فوري وتصفية حسب التصنيفات",
        "تسجيل الطلبات ومتابعة حالتها",
      ],
      ideaPrompt:
        "متجر إلكتروني عصري مع بحث فوري وتصفية تصنيفات وسلة تسوّق جانبية تحسب الشحن تلقائياً ونموذج تسجيل ومتابعة الطلبات.",
    },
    en: {
      title: "Modern Online Storefront",
      tagline: "Product catalog, category filters, slide-out cart, and order status tracking",
      badge: "Best Seller",
      screens: ["Storefront", "Cart & Checkout", "Order Tracking"],
      features: [
        "Slide-out cart with free-shipping progress",
        "Instant search & category filtering",
        "Customer checkout & order status tracking",
      ],
      ideaPrompt:
        "A modern online storefront with instant search, product category filters, slide-out shopping cart with automatic shipping calculation, and customer order tracking.",
    },
  },
  "clinic-booking": {
    ar: {
      title: "نظام حجز مواعيد العيادات والصالونات",
      tagline: "عرض الخدمات والأسعار واختيار اليوم والوقت ولوحة إدارة المواعيد",
      badge: "جاهز للإطلاق",
      screens: ["اختيار الخدمة والحجز", "لوحة المواعيد المسجلة"],
      features: [
        "اختيار الخدمة والأخصائي مع الأسعار",
        "اختيار التاريخ والوقت المتاح بسهولة",
        "لوحة إدارة وتحديث حالة المواعيد",
      ],
      ideaPrompt:
        "نظام حجز مواعيد إلكتروني احترافي لعيادة أو صالون يتضمن قائمة الخدمات والأسعار واختيار الأخصائي والتاريخ والوقت ولوحة إدارة الحجوزات.",
    },
    en: {
      title: "Clinic & Salon Booking System",
      tagline: "Service catalog with pricing, date & slot picker, and booking dashboard",
      badge: "Ready to Launch",
      screens: ["Service & Booking", "Appointments Dashboard"],
      features: [
        "Pick service & specialist with clear pricing",
        "Interactive date and time-slot picker",
        "Admin dashboard to manage appointment status",
      ],
      ideaPrompt:
        "A professional online appointment booking system for a clinic, salon, or consultancy with service listings, specialist selection, date & time slots, and an appointment dashboard.",
    },
  },
  "cafe-menu": {
    ar: {
      title: "قائمة QR رقمية للمقاهي والمطاعم",
      tagline: "قائمة مصنّفة بالأسعار وطلب مباشر من الطاولة وحجز طاولات إلكتروني",
      badge: "قائمة QR",
      screens: ["القائمة الرقمية وطلب الطاولة", "حجز الطاولات"],
      features: [
        "تصنيفات المشروبات الساخنة والباردة والحلويات",
        "طلب مباشر برقم الطاولة من الهاتف",
        "نموذج حجز طاولة بالوقت وعدد الضيوف",
      ],
      ideaPrompt:
        "موقع قائمة رقمية دافئة لمقهى أو مطعم بتصنيفات المشروبات والأطعمة وبحث فوري وسلة طلبات على الطاولة ونموذج حجز طاولة إلكتروني.",
    },
    en: {
      title: "Digital QR Café & Restaurant Menu",
      tagline: "Categorized QR menu, direct table ordering, and online table reservations",
      badge: "QR Menu",
      screens: ["Digital Menu & Order", "Table Reservations"],
      features: [
        "Categorized hot/cold drinks, pastries & meals",
        "Direct ordering by table number",
        "Online table reservation with party size & time",
      ],
      ideaPrompt:
        "A warm, welcoming digital café & restaurant menu website with categorized drinks and food, search, table-side order cart, and an online table reservation form.",
    },
  },
  "corporate-landing": {
    ar: {
      title: "موقع وهبوط شركات رسمي (B2B)",
      tagline: "التعريف بالعلامة ومؤشرات الثقة والخدمات ودراسات الحالة ونموذج استشارة",
      badge: "شركات B2B",
      screens: ["الرئيسية", "الخدمات التخصصية", "المشاريع والعملاء", "طلب استشارة"],
      features: [
        "قسم التعريف وإحصائيات الإنجازات",
        "الخدمات التخصصية ودراسات الحالة",
        "نموذج طلب استشارة وعرض سعر",
      ],
      ideaPrompt:
        "موقع شركات رسمي ومنظّم يشمل التعريف بالعلامة التجارية والمؤشرات الرئيسية وعرض الخدمات ودراسات الحالة ونموذج طلب الاستشارة والتواصل.",
    },
    en: {
      title: "Official Corporate & B2B Website",
      tagline: "Brand overview, trust metrics, tiered services, case studies, and inquiry form",
      badge: "Corporate B2B",
      screens: ["Home", "Services", "Case Studies", "Consultation"],
      features: [
        "Brand positioning & key impact metrics",
        "Specialized services & client case studies",
        "Consultation & quote request form",
      ],
      ideaPrompt:
        "A structured corporate B2B website featuring company overview, trust metrics, service catalog with starting prices, client case studies, and a consultation request form.",
    },
  },
  "sales-crm": {
    ar: {
      title: "لوحة CRM ومتابعة المبيعات",
      tagline: "مؤشرات الأداء وقمع العملاء المحتملين وملاحظات المتابعة وترقية المرحلة بنقرة",
      badge: "لوحة إدارة",
      screens: ["لوحة التحكم وقمع المبيعات", "إضافة فرصة بيع"],
      features: [
        "بطاقات مؤشرات قيمة الصفقات والمبيعات المغلقة",
        "تصفية مراحل التفاوض من عميل جديد حتى الإغلاق",
        "تسجيل عميل جديد وملاحظات المتابعة",
      ],
      ideaPrompt:
        "لوحة إدارة علاقات العملاء (CRM) ومتابعة المبيعات مع بطاقات مؤشرات القيمة الإجمالية وتصفية مراحل الصفقة (جديد، تفاوض، عرض سعر، ناجح) وبحث ونموذج إضافة عميل.",
    },
    en: {
      title: "Sales CRM & Pipeline Dashboard",
      tagline: "Revenue KPIs, lead pipeline, follow-up notes, and 1-click stage advancement",
      badge: "Admin Panel",
      screens: ["Sales Pipeline Dashboard", "New Deal Form"],
      features: [
        "Pipeline value & closed-won KPI cards",
        "Stage filters (New Lead to Closed-Won)",
        "Add new leads & log follow-up notes",
      ],
      ideaPrompt:
        "A sales CRM dashboard with pipeline value and closed revenue KPI cards, deal stage filters (new lead, negotiating, proposal sent, won), search, and a form to add leads and follow-up notes.",
    },
  },
  "field-inspector": {
    ar: {
      title: "تطبيق التفتيش الميداني وقوائم الفحص",
      tagline: "تطبيق موبايل يعمل دون إنترنت بشريط تبويب سفلي وأولويات وملاحظات فنية",
      badge: "ملف APK",
      screens: ["قائمة الفحص اليومية", "إضافة بند فحص", "تقرير تقدم الوردية"],
      features: [
        "يعمل ١٠٠٪ دون إنترنت على هواتف أندرويد",
        "شريط تبويب سفلي وأزرار لمس قياسية",
        "شريط التقدم وتقرير ملخص الوردية",
      ],
      ideaPrompt:
        "تطبيق أندرويد يعمل دون إنترنت لتسجيل تقارير التفتيش الميداني اليومي مع قوائم فحص بالأولويات وتصفية الحالات العاجلة وملاحظات فنية ومؤشر التقدم اليومي.",
    },
    en: {
      title: "Field Inspector & Checklist App",
      tagline: "Offline mobile app with bottom tab bar, priority tags, notes, and shift progress",
      badge: "APK Output",
      screens: ["Daily Checklist", "Add Inspection Item", "Shift Progress Report"],
      features: [
        "Works 100% offline on Android phones",
        "Mobile bottom tab bar & touch-friendly UI",
        "Progress tracker & daily shift summary",
      ],
      ideaPrompt:
        "An offline Android field inspection and reporting app with prioritized checklists, urgent/pending filters, technical notes, and daily shift progress summaries.",
    },
  },
};

function localizeShowcaseItem(item: ShowcaseItem, lang: AppLanguage): ShowcaseItem {
  if (lang === "fa") return item;

  const localizedCreator =
    item.creatorLabel === "تیم Idea2App AI"
      ? pickLang(lang, "تیم Idea2App AI", "فريق Idea2App AI", "Idea2App AI Team")
      : item.creatorLabel === "سازندهٔ Idea2App"
        ? pickLang(lang, "سازندهٔ Idea2App", "مطوّر في Idea2App", "Idea2App Creator")
        : item.creatorLabel;

  if (item.sourceType === "starter-kit") {
    const kitCopy = STARTER_KIT_I18N[item.sourceId]?.[lang];
    if (kitCopy) {
      return {
        ...item,
        title: kitCopy.title,
        tagline: kitCopy.tagline,
        badge: kitCopy.badge,
        screens: kitCopy.screens,
        features: kitCopy.features,
        ideaPrompt: kitCopy.ideaPrompt,
        creatorLabel: localizedCreator,
      };
    }
  }

  const localizedBadge =
    item.sourceType === "community" && item.badge === "ساختهٔ کاربران"
      ? pickLang(lang, "ساختهٔ کاربران", "من المجتمع", "Community")
      : item.badge;

  return {
    ...item,
    badge: localizedBadge,
    creatorLabel: localizedCreator,
  };
}

/**
 * Interactive Public Showcase Gallery & 1-Click Social Remix ("شبیه این بساز", P3-4):
 * Visitors can browse live products built with Idea2App AI, interact with them in an isolated
 * preview modal (mobile/desktop), and remix any project into their own workspace with 1 click.
 */
export function ShowcaseGallery({
  initialItems,
  signedIn,
}: {
  initialItems: ShowcaseItem[];
  signedIn: boolean;
}) {
  const { lang } = useLanguage();
  const router = useRouter();
  const [category, setCategory] = useState<ShowcaseCategoryFilter>("all");
  const [kindFilter, setKindFilter] = useState<"all" | "website" | "app">("all");
  const [query, setQuery] = useState("");
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const [viewport, setViewport] = useState<"desktop" | "mobile">("desktop");
  const [remixingKey, setRemixingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const localizedItems = useMemo(
    () => initialItems.map((item) => localizeShowcaseItem(item, lang)),
    [initialItems, lang],
  );

  const previewItem = useMemo(
    () => (previewKey ? localizedItems.find((item) => item.key === previewKey) ?? null : null),
    [localizedItems, previewKey],
  );

  useEffect(() => {
    if (!previewKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPreviewKey(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previewKey]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return localizedItems.filter((item, idx) => {
      if (category !== "all" && item.category !== category) return false;
      if (kindFilter !== "all" && item.kind !== kindFilter) return false;
      if (q) {
        const raw = initialItems[idx];
        const hay = `${item.title} ${item.tagline} ${item.features.join(" ")} ${item.screens.join(" ")} ${raw?.title ?? ""} ${raw?.tagline ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [localizedItems, initialItems, category, kindFilter, query]);

  async function handleRemix(item: ShowcaseItem) {
    if (remixingKey) return;
    setError(null);

    if (!signedIn) {
      try {
        sessionStorage.setItem(IDEA_DRAFT_KEY, item.ideaPrompt);
        sessionStorage.setItem(IDEA_DRAFT_PRODUCT_KEY, item.kind === "app" ? "app" : "website");
      } catch {
        // storage unavailable
      }
      router.push(`/?remix=${encodeURIComponent(item.sourceId)}#login`);
      return;
    }

    setRemixingKey(item.key);
    try {
      const res = await api<{ id: string; redirectUrl: string }>("/api/showcase/remix", {
        method: "POST",
        body: JSON.stringify({
          sourceType: item.sourceType,
          sourceId: item.sourceId,
        }),
      });
      router.push(res.redirectUrl || `/projects/${res.id}`);
    } catch (err) {
      setError((err as Error).message);
      setRemixingKey(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="tablist"
          aria-label={pickLang(lang, "دسته‌بندی نمونه‌کارها", "تصنيفات النماذج", "Showcase categories")}
        >
          {SHOWCASE_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={category === cat.id}
              onClick={() => setCategory(cat.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                category === cat.id
                  ? "bg-primary text-primary-fg shadow-xs"
                  : "border border-line bg-surface-2 text-fg-2 hover:border-primary-line hover:text-primary"
              }`}
            >
              {CATEGORY_LABELS[cat.id][lang]}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="inline-flex rounded-xl border border-line bg-surface-2 p-0.5 text-xs">
            {(
              [
                { id: "all", label: pickLang(lang, "همه", "الكل", "All") },
                { id: "website", label: projectKindLabel("website", lang) },
                { id: "app", label: projectKindLabel("app", lang) },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setKindFilter(opt.id)}
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                  kindFilter === opt.id ? "bg-surface text-fg shadow-xs" : "text-muted hover:text-fg"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="relative min-w-52">
            <Icon
              name="search"
              size={15}
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={pickLang(lang, "جست‌وجو در نمونه‌کارها…", "ابحث في النماذج…", "Search showcases…")}
              aria-label={pickLang(lang, "جست‌وجو در نمونه‌کارها", "ابحث في النماذج", "Search showcases")}
              className="input !py-1.5 !ps-9 text-xs"
            />
          </div>
        </div>
      </div>

      {error && (
        <div role="alert" className="alert alert-danger text-xs">
          <Icon name="alert-circle" className="mt-0.5 shrink-0" size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Showcase Grid */}
      {filtered.length === 0 ? (
        <div className="empty-state rounded-3xl border border-line bg-surface py-12">
          <span className="empty-state-icon">
            <Icon name="search" />
          </span>
          <p className="text-sm font-bold text-fg">
            {pickLang(
              lang,
              "نمونه‌کاری با این فیلتر پیدا نشد.",
              "لم يتم العثور على نماذج مطابقة لهذا الفلتر.",
              "No showcases match your current filters.",
            )}
          </p>
          <button
            type="button"
            onClick={() => {
              setCategory("all");
              setKindFilter("all");
              setQuery("");
            }}
            className="btn-secondary btn-sm mt-2"
          >
            {pickLang(lang, "نمایش همه نمونه‌کارها", "عرض جميع النماذج", "Show all showcases")}
          </button>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => {
            const isRemixing = remixingKey === item.key;
            return (
              <article
                key={item.key}
                className="group flex flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-xs transition duration-200 hover:-translate-y-0.5 hover:border-primary-line hover:shadow-card"
              >
                {/* Branded visual preview header */}
                <div
                  className="relative flex flex-col justify-between gap-3 px-5 pb-4 pt-5"
                  style={{
                    background: `linear-gradient(135deg, ${item.primaryColor}18 0%, ${item.primaryColor}08 100%)`,
                    borderBottom: "1px solid var(--line)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`badge !py-0.5 !text-[10px] ${
                        item.sourceType === "community" ? "badge-success" : "badge-brand"
                      }`}
                    >
                      {item.badge}
                    </span>
                    <span className="badge !py-0.5 !text-[10px]">
                      <Icon name={item.kind === "app" ? "smartphone" : "globe"} size={11} />
                      {projectKindLabel(item.kind, lang)}
                    </span>
                  </div>

                  <div className="flex items-start gap-3">
                    <span
                      className="grid size-11 shrink-0 place-items-center rounded-2xl text-base font-black text-white shadow-xs"
                      style={{ backgroundColor: item.primaryColor }}
                    >
                      {item.title.slice(0, 1)}
                    </span>
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-extrabold text-fg group-hover:text-primary">
                        {item.title}
                      </h3>
                      <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-fg-2">
                        {item.tagline}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Highlights & screens */}
                <div className="flex flex-1 flex-col gap-3 p-5">
                  {item.features.length > 0 && (
                    <ul className="space-y-1.5 text-xs text-fg-2">
                      {item.features.slice(0, 3).map((feat) => (
                        <li key={feat} className="flex items-start gap-1.5">
                          <Icon name="check" size={13} className="mt-0.5 shrink-0 text-success-fg" />
                          <span className="line-clamp-1">{feat}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {item.screens.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {item.screens.slice(0, 3).map((scr) => (
                        <span
                          key={scr}
                          className="rounded-lg border border-line bg-surface-2 px-2 py-0.5 text-[10px] font-semibold text-muted"
                        >
                          {scr}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Footer meta */}
                  <div className="mt-auto flex items-center justify-between border-t border-line pt-3 text-[11px] text-muted">
                    <span className="truncate">
                      {pickLang(lang, `توسط ${item.creatorLabel}`, `بواسطة ${item.creatorLabel}`, `By ${item.creatorLabel}`)}
                    </span>
                    <div className="flex items-center gap-2.5">
                      {item.viewsCount > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <Icon name="eye" size={12} />
                          {formatLocalizedNumber(item.viewsCount, lang)}
                        </span>
                      )}
                      {item.remixCount > 0 && (
                        <span className="inline-flex items-center gap-1 font-semibold text-primary">
                          <Icon name="sparkles" size={12} />
                          {formatLocalizedNumber(item.remixCount, lang)}{" "}
                          {pickLang(lang, "ریمیکس", "استنساخ", "remixes")}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setViewport(item.kind === "app" ? "mobile" : "desktop");
                        setPreviewKey(item.key);
                      }}
                      className="btn-secondary btn-sm flex-1 justify-center text-xs"
                    >
                      <Icon name="eye" size={14} />
                      {pickLang(lang, "پیش‌نمایش زنده", "معاينة حية", "Live Preview")}
                    </button>
                    <button
                      type="button"
                      disabled={remixingKey !== null}
                      onClick={() => void handleRemix(item)}
                      className="btn-primary btn-sm flex-1 justify-center text-xs"
                    >
                      {isRemixing ? (
                        <span className="spinner !size-3.5" aria-hidden="true" />
                      ) : (
                        <Icon name="sparkles" size={14} />
                      )}
                      {isRemixing
                        ? pickLang(lang, "در حال ساخت…", "جارٍ الإنشاء…", "Creating…")
                        : pickLang(lang, "شبیه این بساز", "ابنِ مثله", "Remix This")}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Interactive Sandboxed Live Preview Modal */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={pickLang(
            lang,
            `پیش‌نمایش زنده ${previewItem.title}`,
            `معاينة حية لـ ${previewItem.title}`,
            `Live preview of ${previewItem.title}`,
          )}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewKey(null);
          }}
        >
          <div className="flex h-[88dvh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-pop">
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-line bg-surface-2 px-4 py-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="truncate text-sm font-extrabold text-fg">{previewItem.title}</h3>
                  <span className="badge !py-0 !text-[10px]">{previewItem.badge}</span>
                </div>
                <p className="truncate text-[11px] text-muted">{previewItem.tagline}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-line bg-surface p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setViewport("desktop")}
                    className={`rounded-md px-2 py-1 font-semibold ${
                      viewport === "desktop" ? "bg-primary text-primary-fg" : "text-muted"
                    }`}
                  >
                    {pickLang(lang, "دسکتاپ", "سطح المكتب", "Desktop")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewport("mobile")}
                    className={`rounded-md px-2 py-1 font-semibold ${
                      viewport === "mobile" ? "bg-primary text-primary-fg" : "text-muted"
                    }`}
                  >
                    {pickLang(lang, "موبایل", "الهاتف", "Mobile")}
                  </button>
                </div>

                <a
                  href={previewItem.previewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary btn-sm !min-h-8 text-xs"
                >
                  <Icon name="external" size={13} />
                  {pickLang(lang, "تب جدید", "نافذة جديدة", "New Tab")}
                </a>

                <button
                  type="button"
                  disabled={remixingKey !== null}
                  onClick={() => void handleRemix(previewItem)}
                  className="btn-primary btn-sm !min-h-8 text-xs"
                >
                  <Icon name="sparkles" size={13} />
                  {pickLang(lang, "شبیه این بساز", "ابنِ مثله", "Remix This")}
                </button>

                <button
                  type="button"
                  onClick={() => setPreviewKey(null)}
                  aria-label={pickLang(lang, "بستن پیش‌نمایش", "إغلاق المعاينة", "Close preview")}
                  className="btn-ghost btn-sm !min-h-8 !px-2"
                >
                  <Icon name="x" size={16} />
                </button>
              </div>
            </div>

            <div className="flex flex-1 items-center justify-center overflow-auto bg-surface-3/60 p-3">
              <iframe
                title={pickLang(
                  lang,
                  `پیش‌نمایش ${previewItem.title}`,
                  `معاينة ${previewItem.title}`,
                  `Preview of ${previewItem.title}`,
                )}
                src={previewItem.previewUrl}
                sandbox="allow-scripts allow-forms"
                className={`h-full rounded-2xl border border-line bg-white shadow-card transition-all ${
                  viewport === "mobile" ? "w-[390px] max-w-full" : "w-full"
                }`}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
