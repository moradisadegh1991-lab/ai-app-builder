"use client";

import { useEffect, useState } from "react";
import { resolveDesignTokens } from "@/lib/design-presets";
import { formatLocalizedNumber, pickLang, type AppLanguage } from "@/lib/i18n";
import { STARTER_KIT_CATALOG, type StarterKitId } from "@/lib/starter-kits/catalog";
import type { StarterKitCategory, StarterKitMeta } from "@/lib/starter-kits/types";
import { useLanguage } from "./LanguageProvider";
import { Icon } from "./ui/Icon";

interface LocalizedKitText {
  title: string;
  subtitle: string;
  badge: string;
  highlights: [string, string, string];
  idea: string;
}

const STARTER_KIT_I18N: Record<StarterKitId, { ar: LocalizedKitText; en: LocalizedKitText }> = {
  "toman-shop": {
    ar: {
      title: "متجر إلكتروني متكامل",
      subtitle: "واجهة عرض منتجات، تصفية حسب الفئة، سلة تسوّق جانبية وتتبع الطلبات",
      badge: "الأكثر طلباً",
      highlights: [
        "سلة تسوّق جانبية مع حساب الشحن المجاني",
        "بحث فوري وتصفية حسب الفئة",
        "إتمام الطلب وتتبع حالته",
      ],
      idea: "متجر إلكتروني حديث مع عرض المنتجات، بحث فوري، تصفية حسب الفئة، سلة تسوّق جانبية تحسب تكلفة الشحن تلقائياً، ونموذج تسجيل ومتابعة الطلبات.",
    },
    en: {
      title: "Modern Online Store",
      subtitle: "Product showcase, category filters, slide-over cart, and order tracking",
      badge: "Best Seller",
      highlights: [
        "Slide-over cart with free shipping calculator",
        "Instant search & category filters",
        "Order checkout & status tracking",
      ],
      idea: "A modern online store with product catalog, instant search, category filtering, slide-over shopping cart with automatic shipping calculation, checkout form, and order status tracking.",
    },
  },
  "clinic-booking": {
    ar: {
      title: "نظام حجز مواعيد العيادات والصالونات",
      subtitle: "عرض الخدمات والأسعار، اختيار اليوم والوقت، ولوحة إدارة المواعيد",
      badge: "جاهز للتشغيل",
      highlights: [
        "اختيار الخدمة والمختص مع التعرفة",
        "اختيار التاريخ والوقت المناسب",
        "لوحة إدارة وتحديث حالة المواعيد",
      ],
      idea: "نظام حجز مواعيد إلكتروني احترافي لعيادة أو صالون أو مركز استشارات يشمل قائمة الخدمات والأسعار، اختيار المختص والتاريخ والوقت، ولوحة لإدارة وتحديث حالة الحجوزات.",
    },
    en: {
      title: "Clinic & Salon Booking System",
      subtitle: "Service & pricing menu, date/time slot picker, and appointment management dashboard",
      badge: "Ready to Launch",
      highlights: [
        "Choose service & specialist with pricing",
        "Interactive date and time slot picker",
        "Dashboard to manage appointment statuses",
      ],
      idea: "A professional online booking system for a clinic, salon, or consulting studio featuring services and pricing, specialist selection, date and time picker, and an admin dashboard to manage appointments.",
    },
  },
  "cafe-menu": {
    ar: {
      title: "قائمة رقمية للمقهى والمطعم",
      subtitle: "قائمة QR مصنّفة مع الأسعار، طلب مباشر للطاولة وحجز طاولة أونلاين",
      badge: "قائمة QR",
      highlights: [
        "تصنيف المشروبات الساخنة والباردة والحلويات والأطباق",
        "طلب مباشر برقم الطاولة",
        "نموذج حجز طاولة بالوقت وعدد الضيوف",
      ],
      idea: "موقع قائمة رقمية دافئة وودودة لمقهى ومطعم مع تصنيف المشروبات والأطباق والأسعار، بحث سريع، سلة طلب للطاولة، ونموذج حجز طاولة أونلاين.",
    },
    en: {
      title: "Digital Café & Restaurant Menu",
      subtitle: "Categorized QR menu with prices, table ordering, and online table reservations",
      badge: "QR Menu",
      highlights: [
        "Categories for hot & cold drinks, desserts & food",
        "Direct table ordering by table number",
        "Table reservation form with time & party size",
      ],
      idea: "A warm, welcoming digital menu website for a café and restaurant with categorized drinks and food, search, table order cart, and an online table reservation form.",
    },
  },
  "corporate-landing": {
    ar: {
      title: "موقع وصفحة هبوط رسمية للشركات",
      subtitle: "التعريف بالعلامة، مؤشرات الثقة، الخدمات والأسعار، نماذج الأعمال ونموذج الاستشارة",
      badge: "شركات B2B",
      highlights: [
        "قسم التعريف وإحصائيات الإنجازات",
        "الخدمات المتخصصة ودراسات الحالة",
        "نموذج طلب استشارة وعرض سعر",
      ],
      idea: "موقع شركات رسمي ومنظّم يشمل الصفحة الرئيسية ومؤشرات الإنجاز، عرض الخدمات المتخصصة، دراسات حالة العملاء، ونموذج طلب استشارة وتواصل.",
    },
    en: {
      title: "Corporate Website & B2B Landing",
      subtitle: "Brand story, trust metrics, service tiers, case studies, and consultation form",
      badge: "Corporate B2B",
      highlights: [
        "Company overview & key achievement stats",
        "Specialized services & client case studies",
        "Consultation & quote request form",
      ],
      idea: "A structured corporate website with brand introduction and KPIs, services with starting rates, client case studies, and a consultation request and contact form.",
    },
  },
  "sales-crm": {
    ar: {
      title: "لوحة CRM ومتابعة المبيعات",
      subtitle: "لوحة مؤشرات المبيعات، مسار العملاء المحتملين، ملاحظات المتابعة والترقية بنقرة",
      badge: "لوحة إدارة",
      highlights: [
        "بطاقات مؤشرات قيمة المسار والمبيعات المؤكدة",
        "تصفية المراحل (عميل جديد حتى الإغلاق)",
        "إضافة عميل محتمل وملاحظات المتابعة",
      ],
      idea: "لوحة إدارة علاقات العملاء (CRM) ومتابعة المبيعات مع بطاقات مؤشرات إجمالي الصفقات والمبيعات المؤكدة، تصفية مراحل التفاوض، بحث، ونموذج إضافة عملاء محتملين وملاحظات متابعة.",
    },
    en: {
      title: "Sales CRM & Pipeline Dashboard",
      subtitle: "Revenue KPIs, lead pipeline stages, follow-up notes, and 1-click stage promotion",
      badge: "Admin Panel",
      highlights: [
        "Pipeline value & closed-won KPI cards",
        "Stage filters from new lead to closed-won",
        "Add new leads & follow-up activity notes",
      ],
      idea: "A sales CRM dashboard with pipeline value and closed revenue KPI cards, stage filters (New Lead, Negotiation, Proposal Sent, Won), search, and forms to add leads and follow-up notes.",
    },
  },
  "field-inspector": {
    ar: {
      title: "تطبيق الفحص الميداني وقوائم التحقق",
      subtitle: "تطبيق موبايل يعمل دون إنترنت مع شريط تبويب سفلي وأولويات وتقرير التقدم اليومي",
      badge: "ملف APK",
      highlights: [
        "يعمل 100٪ دون إنترنت على هواتف أندرويد",
        "شريط تبويب سفلي وأزرار لمس مريحة",
        "شريط تقدم وملخص تقرير الوردية",
      ],
      idea: "تطبيق أندرويد يعمل دون إنترنت للفحص الميداني اليومي مع قوائم تحقق حسب الأولوية، تصفية المهام العاجلة، ملاحظات فنية، وشريط تقدم وتقرير ملخص الوردية.",
    },
    en: {
      title: "Field Inspector & Checklist App",
      subtitle: "Offline-first Android app with bottom tab bar, priorities, technical notes & daily progress",
      badge: "APK Output",
      highlights: [
        "Works 100% offline on Android devices",
        "Bottom tab bar & touch-friendly controls",
        "Progress bar & shift summary report",
      ],
      idea: "An offline-first Android field inspection app with prioritized checklists, urgent and pending filters, technical notes, daily progress tracker, and shift summary reports.",
    },
  },
  "phaser-runner": {
    ar: {
      title: "عدّاء الصحراء (Phaser 3)",
      subtitle: "لعبة أكشن ثنائية الأبعاد بمحرك Phaser 3 مع فيزياء القفز والعملات وتصدير APK",
      badge: "Phaser 3 تجريبي",
      highlights: [
        "محرك Phaser 3 مخصص بمعدل 60 إطاراً في الثانية",
        "تحكم باللمس ولوحة المفاتيح مع حفظ أعلى نتيجة",
        "معاينة فورية على الويب وتصدير مباشر إلى APK",
      ],
      idea: "لعبة أكشن ثنائية الأبعاد بمحرك Phaser 3 تتضمن القفز فوق العقبات وجمع العملات وزيادة السرعة التدريجية وحفظ أفضل نتيجة.",
    },
    en: {
      title: "Desert Runner (Phaser 3)",
      subtitle: "2D endless runner game powered by Phaser 3 with jump physics, coins, touch controls & APK export",
      badge: "Phaser 3 Beta",
      highlights: [
        "Dedicated Phaser 3 60fps 2D game loop",
        "Mobile touch + keyboard controls with saved high score",
        "Instant live web preview & Android APK export",
      ],
      idea: "A 2D endless runner game built with Phaser 3 featuring jump physics, collectible coins, dynamic obstacles, progressive speed, and local high-score persistence.",
    },
  },
  "phaser-puzzle": {
    ar: {
      title: "برج الجواهر (Phaser 3)",
      subtitle: "لعبة ألغاز Match-3 ثنائية الأبعاد بشبكة 6×6 ونظام نقاط وحركات وتحكم باللمس",
      badge: "Phaser 3 تجريبي",
      highlights: [
        "محرك ألعاب Phaser 3 بمنطق Match-3",
        "عداد الحركات والنقاط وحفظ أفضل نتيجة",
        "يعمل على الويب وتطبيق أندرويد APK",
      ],
      idea: "لعبة ألغاز Match-3 بمحرك Phaser 3 مع شبكة 6×6 من الجواهر الملونة والتبديل باللمس وعداد الحركات وحفظ أعلى نتيجة.",
    },
    en: {
      title: "Gem Match Tower (Phaser 3)",
      subtitle: "2D Match-3 puzzle game with 6x6 grid, move counter, score tracking & touch controls",
      badge: "Phaser 3 Beta",
      highlights: [
        "Phaser 3 game engine with horizontal & vertical Match-3 logic",
        "Move counter, live score & saved high score",
        "Runs on Web & exports to Android APK",
      ],
      idea: "A 2D Match-3 puzzle game built with Phaser 3 featuring a 6x6 colorful gem grid, touch swapping, move counter, and saved high score.",
    },
  },
  "phaser-shooter": {
    ar: {
      title: "صائد النجوم (Phaser 3)",
      subtitle: "لعبة أركيد فضائية بإطلاق ليزر وموجات أعداء و3 أرواح وتحكم باللمس وتصدير APK",
      badge: "Phaser 3 تجريبي",
      highlights: [
        "محرك Phaser 3 بإطلاق ليزر تلقائي ويدوي",
        "موجات أعداء متسارعة ونظام 3 أرواح",
        "معاينة فورية على الويب وتصدير APK",
      ],
      idea: "لعبة أركيد فضائية بمحرك Phaser 3 تتضمن تحريك السفينة باللمس ولوحة المفاتيح وإطلاق الليزر وموجات الأعداء وحفظ أفضل نتيجة.",
    },
    en: {
      title: "Star Hunter (Phaser 3)",
      subtitle: "2D arcade space shooter powered by Phaser 3 with auto-laser, enemy waves, 3 lives & APK export",
      badge: "Phaser 3 Beta",
      highlights: [
        "Phaser 3 engine with auto & manual laser fire",
        "Progressive enemy waves, 3 lives & high score",
        "Runs on Web & exports to Android APK",
      ],
      idea: "A 2D arcade space shooter built with Phaser 3 featuring touch & keyboard ship controls, laser fire, progressive enemy waves, 3 lives, and local high-score persistence.",
    },
  },
};

function localizeKit(kit: StarterKitMeta, lang: AppLanguage): StarterKitMeta {
  if (lang === "fa") return kit;
  const localized = STARTER_KIT_I18N[kit.id]?.[lang];
  if (!localized) return kit;
  return {
    ...kit,
    title: localized.title,
    subtitle: localized.subtitle,
    badge: localized.badge,
    highlights: localized.highlights,
    idea: localized.idea,
  };
}

interface PreviewState {
  kit: StarterKitMeta;
  loading: boolean;
  html: string | null;
  error: string | null;
  device: "desktop" | "mobile";
}

export function StarterKitGallery({
  selectedId,
  disabled = false,
  onSelect,
  onClear,
}: {
  selectedId: StarterKitId | null;
  disabled?: boolean;
  onSelect: (kit: StarterKitMeta) => void;
  onClear: () => void;
}) {
  const { lang } = useLanguage();
  const [category, setCategory] = useState<"all" | StarterKitCategory>("all");
  const [preview, setPreview] = useState<PreviewState | null>(null);

  const categoryTabs: { id: "all" | StarterKitCategory; label: string }[] = [
    { id: "all", label: pickLang(lang, "همه تمپلیت‌ها", "جميع القوالب", "All Templates") },
    { id: "commerce", label: pickLang(lang, "فروشگاه و کافه", "متاجر ومقاهي", "Shop & Café") },
    { id: "booking", label: pickLang(lang, "نوبت‌دهی", "حجز مواعيد", "Booking") },
    { id: "business", label: pickLang(lang, "شرکتی و CRM", "شركات و CRM", "Business & CRM") },
    { id: "mobile", label: pickLang(lang, "اپ موبایل (APK)", "تطبيق موبايل (APK)", "Mobile App (APK)") },
  ];

  const visibleKits =
    category === "all"
      ? STARTER_KIT_CATALOG
      : STARTER_KIT_CATALOG.filter((kit) => kit.category === category);

  const selectedKitRaw = selectedId ? STARTER_KIT_CATALOG.find((k) => k.id === selectedId) ?? null : null;
  const selectedKit = selectedKitRaw ? localizeKit(selectedKitRaw, lang) : null;

  async function openPreview(kit: StarterKitMeta) {
    const localized = localizeKit(kit, lang);
    setPreview({
      kit: localized,
      loading: true,
      html: null,
      error: null,
      device: kit.kind === "app" ? "mobile" : "desktop",
    });

    try {
      const res = await fetch(`/api/starter-kits/${kit.id}/preview`, { cache: "force-cache" });
      const data = (await res.json()) as { ok?: boolean; html?: string; error?: string };
      if (!res.ok || !data.ok || !data.html) {
        setPreview((cur) =>
          cur && cur.kit.id === kit.id
            ? {
                ...cur,
                loading: false,
                error:
                  data.error ??
                  pickLang(
                    lang,
                    "بارگذاری پیش‌نمایش زنده ناموفق بود.",
                    "فشل تحميل المعاينة الحية.",
                    "Failed to load live preview.",
                  ),
              }
            : cur,
        );
        return;
      }
      setPreview((cur) => (cur && cur.kit.id === kit.id ? { ...cur, loading: false, html: data.html! } : cur));
    } catch {
      setPreview((cur) =>
        cur && cur.kit.id === kit.id
          ? {
              ...cur,
              loading: false,
              error: pickLang(
                lang,
                "ارتباط برای دریافت پیش‌نمایش زنده برقرار نشد.",
                "تعذّر الاتصال لجلب المعاينة الحية.",
                "Could not connect to load live preview.",
              ),
            }
          : cur,
      );
    }
  }

  useEffect(() => {
    if (!preview) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPreview(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [preview]);

  const previewLocalized = preview ? localizeKit(preview.kit, lang) : null;

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface-2/60 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-extrabold text-fg sm:text-sm">
              <Icon name="zap" size={15} className="text-primary" />
              {pickLang(
                lang,
                "کتابخانهٔ تمپلیت‌های کد واقعی و قابل‌ریمیکس (Real Starter Kits)",
                "مكتبة القوالب البرمجية الجاهزة للريمكس (Starter Kits)",
                "Real Remixable Starter Kits",
              )}
            </h3>
            <span className="badge badge-success !text-[10px]">
              {pickLang(
                lang,
                "تحویل آنی در ۱ ثانیه · ۰ توکن اولیه",
                "تسليم فوري في ثانية واحدة · 0 رموز أولية",
                "Instant 1s launch · 0 initial tokens",
              )}
            </span>
          </div>
          <p className="mt-1 text-xs leading-6 text-muted">
            {pickLang(
              lang,
              "هر تمپلیت دارای کد واقعیِ مهندسی‌شده و تست‌شده است؛ پیش‌نمایش زنده را امتحان کنید، با ۱ کلیک ریمیکس کنید و سپس هر بخشش را با هوش مصنوعی شخصی‌سازی کنید.",
              "كل قالب مبني بكود حقيقي مُهندَس ومختبَر؛ جرّب المعاينة الحية، أعد تخصيصه بنقرة واحدة ثم عدّل أي جزء بالذكاء الاصطناعي.",
              "Every template ships with real, tested code. Try the live preview, remix in 1 click, then customize any part with AI.",
            )}
          </p>
        </div>

        <div
          className="flex flex-wrap gap-1.5"
          role="tablist"
          aria-label={pickLang(lang, "فیلتر دسته تمپلیت‌ها", "تصفية فئة القوالب", "Filter template categories")}
        >
          {categoryTabs.map((tab) => {
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(tab.id)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                  active
                    ? "border-primary bg-primary text-primary-fg"
                    : "border-line bg-surface text-fg-2 hover:border-primary-line"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {visibleKits.map((rawKit) => {
          const kit = localizeKit(rawKit, lang);
          const isSelected = selectedId === kit.id;
          const { palette } = resolveDesignTokens(kit.designStyle, kit.primaryColor);
          return (
            <div
              key={kit.id}
              className={`flex flex-col justify-between gap-3 rounded-xl border p-3.5 transition ${
                isSelected
                  ? "border-primary bg-primary-soft/50 ring-2 ring-primary-line"
                  : "border-line bg-surface hover:border-primary-line"
              }`}
            >
              <div className="space-y-2.5">
                {/* Mini themed visual header bar */}
                <div
                  className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2"
                  style={{
                    backgroundColor: palette.surface,
                    borderColor: palette.border,
                  }}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="grid size-7 shrink-0 place-items-center rounded-lg text-white"
                      style={{ backgroundColor: palette.primary }}
                    >
                      <Icon name={kit.icon} size={14} />
                    </span>
                    <span className="truncate text-xs font-extrabold" style={{ color: palette.text }}>
                      {kit.title}
                    </span>
                  </div>
                  <span
                    className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold"
                    style={{ backgroundColor: palette.mutedSurface, color: palette.mutedText }}
                  >
                    {kit.kind === "website"
                      ? pickLang(lang, "وب‌سایت", "موقع ويب", "Website")
                      : pickLang(lang, "اپ APK", "تطبيق APK", "APK App")}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="badge badge-brand !px-2 !py-0 !text-[10px]">{kit.badge}</span>
                  <span className="badge !px-2 !py-0 !text-[10px]">
                    {pickLang(
                      lang,
                      `${formatLocalizedNumber(kit.screenNames.length, lang)} صفحهٔ کامل`,
                      `${formatLocalizedNumber(kit.screenNames.length, lang)} شاشات كاملة`,
                      `${formatLocalizedNumber(kit.screenNames.length, lang)} full screens`,
                    )}
                  </span>
                </div>

                <p className="text-[11px] leading-5 text-muted">{kit.subtitle}</p>

                <ul className="space-y-1 text-[11px] text-fg-2">
                  {kit.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-1.5">
                      <Icon name="check" size={12} className="mt-0.5 shrink-0 text-success" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex items-center gap-2 border-t border-line pt-2.5">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => void openPreview(kit)}
                  className="btn-secondary btn-sm flex-1 !min-h-8 !text-[11px]"
                >
                  <Icon name="eye" size={13} />
                  {pickLang(lang, "پیش‌نمایش زنده", "معاينة حية", "Live Preview")}
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => (isSelected ? onClear() : onSelect(kit))}
                  aria-pressed={isSelected}
                  className={`btn-sm flex-1 !min-h-8 !text-[11px] ${isSelected ? "btn-primary" : "btn-secondary"}`}
                >
                  <Icon name={isSelected ? "check" : "sparkles"} size={13} />
                  {isSelected
                    ? pickLang(lang, "انتخاب‌شده", "مُختار", "Selected")
                    : pickLang(lang, "ریمیکس ۱-کلیکی", "ريمكس بنقرة", "1-Click Remix")}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {selectedKit && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary-line bg-primary-soft/60 px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <Icon name="check-circle" size={16} className="shrink-0 text-primary" />
            <span className="leading-6 text-fg">
              {lang === "en" ? (
                <>
                  <strong>Instant Remix</strong> is active on <strong>“{selectedKit.title}”</strong> — your project will launch immediately with full source code &amp; live preview, and you can customize branding or features below.
                </>
              ) : lang === "ar" ? (
                <>
                  وضع <strong>الريمكس السريع</strong> مفعّل على قالب <strong>«{selectedKit.title}»</strong> — يُنشأ المشروع فوراً بكود كامل ومعاينة حية، ويمكنك تخصيص اسم العلامة أو المزايا أدناه.
                </>
              ) : (
                <>
                  حالت <strong>ریمیکس سریع</strong> روی تمپلیت <strong>«{selectedKit.title}»</strong> فعال است — پروژه بلافاصله با کد کامل و پیش‌نمایش زنده ساخته می‌شود و می‌توانید نام برند یا امکانات را پایین شخصی‌سازی کنید.
                </>
              )}
            </span>
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={onClear}
            className="btn-ghost btn-sm shrink-0 text-[11px]"
          >
            <Icon name="x" size={13} />
            {pickLang(lang, "لغو تمپلیت (شروع از صفر)", "إلغاء القالب (البدء من الصفر)", "Clear kit (start from scratch)")}
          </button>
        </div>
      )}

      {/* Interactive Live Sandboxed Starter Kit Preview Modal */}
      {preview && previewLocalized && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={pickLang(
            lang,
            `پیش‌نمایش زنده ${previewLocalized.title}`,
            `معاينة حية: ${previewLocalized.title}`,
            `Live preview: ${previewLocalized.title}`,
          )}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs sm:p-6"
          onClick={(event) => {
            if (event.target === event.currentTarget) setPreview(null);
          }}
        >
          <div className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface-2 px-4 py-3">
              <div className="flex items-center gap-2.5">
                <span
                  className="grid size-8 place-items-center rounded-lg text-white"
                  style={{ backgroundColor: previewLocalized.primaryColor }}
                >
                  <Icon name={previewLocalized.icon} size={16} />
                </span>
                <div>
                  <h4 className="text-sm font-extrabold text-fg">
                    {pickLang(
                      lang,
                      `پیش‌نمایش زنده: ${previewLocalized.title}`,
                      `معاينة حية: ${previewLocalized.title}`,
                      `Live Preview: ${previewLocalized.title}`,
                    )}
                  </h4>
                  <p className="text-[11px] text-muted">
                    {pickLang(
                      lang,
                      "این نسخهٔ واقعیِ کامپایل‌شدهٔ تمپلیت است — روی دکمه‌ها، تب‌ها و فرم‌ها کلیک کنید.",
                      "هذه النسخة الحقيقية المُجمّعة للقالب — جرّب النقر على الأزرار والتبويبات والنماذج.",
                      "This is the real compiled template — try clicking buttons, tabs, and forms.",
                    )}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div
                  className="segmented"
                  role="group"
                  aria-label={pickLang(lang, "اندازه نمایش", "حجم العرض", "Viewport size")}
                >
                  <button
                    type="button"
                    aria-pressed={preview.device === "mobile"}
                    onClick={() => setPreview((cur) => (cur ? { ...cur, device: "mobile" } : cur))}
                  >
                    <Icon name="smartphone" size={13} />
                    {pickLang(lang, "موبایل", "موبايل", "Mobile")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={preview.device === "desktop"}
                    onClick={() => setPreview((cur) => (cur ? { ...cur, device: "desktop" } : cur))}
                  >
                    <Icon name="monitor" size={13} />
                    {pickLang(lang, "دسکتاپ", "سطح المكتب", "Desktop")}
                  </button>
                </div>

                <button
                  type="button"
                  className="btn-primary btn-sm"
                  onClick={() => {
                    onSelect(previewLocalized);
                    setPreview(null);
                  }}
                >
                  <Icon name="sparkles" size={14} />
                  {pickLang(lang, "انتخاب و ریمیکس این تمپلیت", "اختيار وريمكس هذا القالب", "Select & Remix Kit")}
                </button>

                <button
                  type="button"
                  aria-label={pickLang(lang, "بستن پیش‌نمایش", "إغلاق المعاينة", "Close preview")}
                  onClick={() => setPreview(null)}
                  className="btn-ghost btn-sm !px-2"
                >
                  <Icon name="x" size={16} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-surface-2/80 p-3 sm:p-5">
              <div
                className="mx-auto h-full overflow-hidden rounded-xl border border-line-strong bg-white shadow-card transition-[max-width] duration-300"
                style={{ maxWidth: preview.device === "mobile" ? "24rem" : "100%" }}
              >
                {preview.loading ? (
                  <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                    <span className="spinner !size-6" aria-hidden="true" />
                    <div className="text-xs font-bold text-fg">
                      {pickLang(
                        lang,
                        "در حال کامپایل پیش‌نمایش زندهٔ تمپلیت…",
                        "جارٍ تجميع المعاينة الحية للقالب…",
                        "Compiling live template preview…",
                      )}
                    </div>
                  </div>
                ) : preview.error ? (
                  <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                    <Icon name="alert-circle" size={24} className="text-warning" />
                    <p className="text-xs text-fg-2">{preview.error}</p>
                  </div>
                ) : preview.html ? (
                  <iframe
                    title={pickLang(
                      lang,
                      `پیش‌نمایش زنده ${previewLocalized.title}`,
                      `معاينة حية ${previewLocalized.title}`,
                      `Live preview of ${previewLocalized.title}`,
                    )}
                    srcDoc={preview.html}
                    sandbox="allow-scripts"
                    className="h-full w-full border-0 bg-white"
                  />
                ) : null}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
