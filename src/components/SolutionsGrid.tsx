"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { BLUEPRINT_SELECT_EVENT, COMMERCIAL_BLUEPRINTS, type BlueprintKind, type CommercialBlueprint } from "@/lib/blueprints";
import { formatLocalizedNumber, pickLang, type AppLanguage } from "@/lib/i18n";
import { Icon } from "./ui/Icon";

interface LocalizedBlueprintCopy {
  title: string;
  subtitle: string;
  badge: string;
  revenueAngle: string;
  highlights: [string, string, string];
  idea: string;
}

const BLUEPRINT_I18N: Record<string, Record<Exclude<AppLanguage, "fa">, LocalizedBlueprintCopy>> = {
  shop: {
    ar: {
      title: "متجر إلكتروني وطلب سريع",
      subtitle: "بديل احترافي للطلب عبر الرسائل مع سلة تسوّق وتصنيفات وأسعار واضحة",
      badge: "الأكثر طلباً",
      revenueAngle: "مبيعات مباشرة على مدار الساعة دون عمولات المنصات الوسيطة",
      highlights: ["واجهة منتجات وتصفية حسب التصنيف", "سلة تسوّق وحساب المجموع تلقائياً", "إدارة الطلبات وتتبع حالتها"],
      idea: "موقع متجر إلكتروني عصري وسريع لعرض المنتجات بالتصنيفات والبحث الفوري، وبطاقات منتجات بالأسعار وحالة التوفر، وسلة تسوّق جانبية، ونموذج تسجيل الطلب ولوحة متابعة حالة الطلبات.",
    },
    en: {
      title: "Online Store & Quick Checkout",
      subtitle: "Upgrade from DM orders to a full storefront with cart, filters, and order tracking",
      badge: "Most Popular",
      revenueAngle: "Direct 24/7 sales with zero marketplace commissions",
      highlights: ["Catalog & category filtering", "Slide-out cart & automatic totals", "Order management & status tracking"],
      idea: "A modern, fast online storefront with product categories, instant search, pricing and stock badges, slide-out shopping cart, customer checkout form, and an order status tracking panel.",
    },
  },
  booking: {
    ar: {
      title: "نظام حجز مواعيد إلكتروني",
      subtitle: "مثالي للعيادات وصالونات التجميل والمستشارين ومراكز الخدمات",
      badge: "دخل خدمي",
      revenueAngle: "تقليل المكالمات المتكررة ومنع المواعيد الضائعة",
      highlights: ["قائمة الخدمات والأسعار", "اختيار اليوم والفترة الزمنية المتاحة", "لوحة إدارة المواعيد اليومية"],
      idea: "نظام حجز مواعيد إلكتروني احترافي لعيادة أو صالون أو مركز استشارات يتضمن قائمة الخدمات والأسعار واختيار اليوم والوقت ونموذج بيانات العميل ولوحة إدارة وتأكيد الحجوزات.",
    },
    en: {
      title: "Online Booking & Appointments",
      subtitle: "Built for clinics, salons, consultants, and service businesses",
      badge: "Service Revenue",
      revenueAngle: "Eliminate repetitive phone calls and reduce no-shows",
      highlights: ["Service catalog & transparent pricing", "Date & time-slot availability picker", "Daily appointment management dashboard"],
      idea: "A professional online appointment booking portal for a clinic, salon, or consultancy featuring services and pricing, date and time-slot selection, client contact details, and a booking management dashboard.",
    },
  },
  "field-report": {
    ar: {
      title: "تطبيق تقارير وتفتيش ميداني",
      subtitle: "تسجيل قوائم الفحص اليومية ومراقبة الجودة والتقدم على هاتف أندرويد",
      badge: "ملف APK",
      revenueAngle: "جاهز للبيع لمشاريع المقاولات والمصانع وفرق التفتيش",
      highlights: ["عمل دون إنترنت على الهاتف", "قائمة فحص بالأولويات وملاحظات فنية", "مؤشر التقدم اليومي"],
      idea: "تطبيق أندرويد لتسجيل تقارير التفتيش الميداني اليومي مع إمكانية إنشاء قوائم فحص وتحديد الأولوية وحالة الإنجاز وملاحظات فنية لكل بند وملخص نسبة التقدم اليومي على الهاتف.",
    },
    en: {
      title: "Field Inspection & Report App",
      subtitle: "Daily checklists, quality control, and shift progress right on Android",
      badge: "APK Output",
      revenueAngle: "Ready to sell to construction, industrial, and inspection teams",
      highlights: ["Works offline on mobile devices", "Prioritized checklists & field notes", "Daily shift completion progress chart"],
      idea: "An offline-capable Android app for daily field inspection and reporting with customizable checklists, priority levels, completion toggles, technical notes per item, and daily shift progress summaries.",
    },
  },
  maintenance: {
    ar: {
      title: "تطبيق متابعة الصيانة والخدمات الفنية",
      subtitle: "تسجيل بلاغات الأعطال وتوجيه الفنيين وسجل الصيانة الدورية",
      badge: "مناسب لـ B2B",
      revenueAngle: "قابل للتسويق لشركات الصيانة والمجمّعات والورش",
      highlights: ["تسجيل البلاغات حسب مستوى الاستعجال", "تتبع الحالة حتى إغلاق الطلب", "أرشيف كامل لسجل الصيانة"],
      idea: "تطبيق لمتابعة طلبات الصيانة والخدمات الفنية (CMMS خفيف) لتسجيل المعدّة أو الموقع ووصف العطل ومستوى الأولوية وتحديث الحالة (جديد، قيد التنفيذ، مكتمل) والتكلفة التقديرية وسجل الصيانة.",
    },
    en: {
      title: "Maintenance & Service Tracker App",
      subtitle: "Log fault tickets, assign technicians, and keep preventive service history",
      badge: "B2B Ready",
      revenueAngle: "Easy to sell to facility managers, service firms, and workshops",
      highlights: ["Priority-tagged fault tickets", "Status workflow from open to resolved", "Complete equipment repair history"],
      idea: "A lightweight CMMS maintenance and repair tracking app to log equipment or location, fault description, urgency level, status workflow (new, in progress, completed), estimated cost, and full repair history.",
    },
  },
  academy: {
    ar: {
      title: "أكاديمية إلكترونية وتسجيل الدورات",
      subtitle: "عرض الدورات التدريبية والمناهج والمدربين وتسجيل المتدربين",
      badge: "بيع المحتوى",
      revenueAngle: "تحويل خبرتك وتدريبك إلى مصدر دخل متكرر",
      highlights: ["صفحة تفاصيل الدورة والمنهج", "نموذج تسجيل وحجز مقعد", "الأسئلة الشائعة وآراء الطلاب"],
      idea: "موقع أكاديمية تعليمية عصرية يتضمن معرض الدورات وتصفية حسب المستوى وصفحة تفاصيل المنهج والتعريف بالمدرب والرسوم وآراء المشاركين ونموذج التسجيل والاستشارة.",
    },
    en: {
      title: "Online Academy & Course Enrollment",
      subtitle: "Showcase courses, syllabus modules, instructors, and student signups",
      badge: "Digital Products",
      revenueAngle: "Turn your expertise and training into recurring revenue",
      highlights: ["Course landing page & curriculum", "Enrollment & pre-registration form", "FAQs and student testimonials"],
      idea: "A modern online academy website with a course catalog, level filters, detailed syllabus pages, instructor bios, transparent tuition pricing, student reviews, and an online registration form.",
    },
  },
  crm: {
    ar: {
      title: "نادي العملاء ومتابعة المبيعات (CRM)",
      subtitle: "توثيق العملاء المحتملين وتذكيرات المتابعة وسجل المشتريات",
      badge: "نمو المبيعات",
      revenueAngle: "رفع معدل تحويل العملاء المحتملين وتكرار الشراء",
      highlights: ["قمع المبيعات من عميل جديد حتى الإغلاق", "توثيق المكالمات وملاحظات المتابعة", "مؤشر إجمالي المبيعات الشهرية"],
      idea: "نظام خفيف لإدارة علاقات العملاء (CRM) ومتابعة المبيعات للأعمال الصغيرة لتسجيل بيانات العميل وقيمة الصفقة وحالة التفاوض (عميل جديد، تفاوض، ناجح، مفقود) مع لوحة ملخص المبيعات.",
    },
    en: {
      title: "Customer Club & Sales CRM",
      subtitle: "Track sales leads, follow-up reminders, and customer purchase history",
      badge: "Sales Growth",
      revenueAngle: "Boost lead conversion rates and repeat customer orders",
      highlights: ["Lead pipeline from new to closed-won", "Call logs & follow-up notes", "Monthly revenue KPI summary"],
      idea: "A lightweight sales CRM for small businesses with customer contact records, deal values, pipeline stages (new lead, negotiating, won, lost), follow-up notes, and a monthly revenue dashboard.",
    },
  },
};

export function SolutionsGrid() {
  const { lang } = useLanguage();
  const [filter, setFilter] = useState<"all" | BlueprintKind>("all");

  const items = COMMERCIAL_BLUEPRINTS.filter((bp) => filter === "all" || bp.kind === filter);
  const arrowForward = lang === "en" ? "arrow-right" : "arrow-left";

  function localize(bp: CommercialBlueprint): LocalizedBlueprintCopy {
    if (lang === "fa") {
      return {
        title: bp.title,
        subtitle: bp.subtitle,
        badge: bp.badge,
        revenueAngle: bp.revenueAngle,
        highlights: bp.highlights,
        idea: bp.idea,
      };
    }
    return (
      BLUEPRINT_I18N[bp.id]?.[lang] ?? {
        title: bp.title,
        subtitle: bp.subtitle,
        badge: bp.badge,
        revenueAngle: bp.revenueAngle,
        highlights: bp.highlights,
        idea: bp.idea,
      }
    );
  }

  function choose(bp: CommercialBlueprint, localizedIdea: string) {
    window.dispatchEvent(
      new CustomEvent(BLUEPRINT_SELECT_EVENT, {
        detail: { idea: localizedIdea, kind: bp.kind, needsCloud: bp.needsCloud },
      }),
    );
  }

  const totalCount = formatLocalizedNumber(COMMERCIAL_BLUEPRINTS.length, lang);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex rounded-xl border border-line bg-surface p-1 shadow-xs"
          role="group"
          aria-label={pickLang(lang, "فیلتر نوع محصول", "تصفية نوع المنتج", "Filter by product type")}
        >
          {[
            {
              key: "all" as const,
              label: pickLang(
                lang,
                `همهٔ راهکارها (${totalCount})`,
                `جميع الحلول (${totalCount})`,
                `All Blueprints (${totalCount})`,
              ),
            },
            {
              key: "website" as const,
              label: pickLang(lang, "وب‌سایت‌های درآمدزا", "مواقع ويب مُربحة", "Revenue Websites"),
            },
            {
              key: "app" as const,
              label: pickLang(lang, "اپلیکیشن‌های اندروید", "تطبيقات أندرويد", "Android Apps"),
            },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              aria-pressed={filter === tab.key}
              onClick={() => setFilter(tab.key)}
              className={`rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                filter === tab.key
                  ? "bg-primary text-primary-fg shadow-xs"
                  : "text-muted hover:text-fg"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <span className="text-xs text-muted">
          {pickLang(
            lang,
            "با کلیک روی هر الگو، متن کامل آن در کادر بالای صفحه قرار می‌گیرد و قابل شخصی‌سازی است.",
            "عند النقر على أي قالب، يُملأ وصفه الكامل في مربع الفكرة أعلاه ويمكنك تخصيصه بحرية.",
            "Click any blueprint to load its full prompt into the composer above and customize it.",
          )}
        </span>
      </div>

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((bp) => {
          const copy = localize(bp);
          return (
            <article
              key={bp.id}
              className="group relative flex flex-col justify-between rounded-3xl border border-line bg-surface p-6 shadow-xs transition duration-300 hover:-translate-y-1 hover:border-primary-line hover:shadow-card"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="grid size-11 place-items-center rounded-2xl bg-primary-soft text-primary-soft-fg transition group-hover:bg-primary group-hover:text-primary-fg">
                    <Icon name={bp.icon} size={21} />
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="badge badge-brand">{copy.badge}</span>
                    <span className="badge">
                      {bp.kind === "website"
                        ? pickLang(lang, "وب‌سایت", "موقع ويب", "Website")
                        : pickLang(lang, "اپ APK", "تطبيق APK", "Android APK")}
                    </span>
                  </div>
                </div>

                <h3 className="mt-4 text-lg font-extrabold text-fg">{copy.title}</h3>
                <p className="mt-1.5 text-xs leading-6 text-muted">{copy.subtitle}</p>

                <div className="mt-4 rounded-xl border border-primary-line/60 bg-primary-soft/50 px-3 py-2 text-[11px] font-semibold text-primary-soft-fg">
                  {pickLang(lang, "مزیت تجاری:", "الميزة التجارية:", "Business edge:")} {copy.revenueAngle}
                </div>

                <ul className="mt-4 space-y-2 text-xs text-fg-2">
                  {copy.highlights.map((h) => (
                    <li key={h} className="flex items-center gap-2">
                      <Icon name="check" size={14} className="text-success-fg" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => choose(bp, copy.idea)}
                className="btn-secondary mt-6 w-full justify-between group-hover:border-primary group-hover:text-primary"
              >
                <span>
                  {pickLang(lang, "انتخاب و شخصی‌سازی این الگو", "اختيار وتخصيص هذا القالب", "Select & Customize Blueprint")}
                </span>
                <Icon name={arrowForward} size={15} />
              </button>
            </article>
          );
        })}
      </div>
    </div>
  );
}
