"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import type { PlanId } from "@/lib/db/schema";
import { pickLang, type AppLanguage } from "@/lib/i18n";
import { Icon } from "./ui/Icon";

interface PersonaOption {
  id: string;
  label: string;
  subtitle: string;
  recommendedPlan: PlanId;
  planTitle: string;
  reason: string;
  roiNote: string;
}

const PERSONAS: Record<AppLanguage, PersonaOption[]> = {
  fa: [
    {
      id: "explore",
      label: "تست ایده و پروژهٔ شخصی",
      subtitle: "می‌خواهم محیط ساخت و خروجی را امتحان کنم",
      recommendedPlan: "free",
      planTitle: "طرح رایگان",
      reason: "بدون پرداخت اولیه می‌توانید تا ۲ پروژه فعال با مدل‌های اقتصادی بسازید یا کلید API شخصی خودتان را متصل کنید.",
      roiNote: "شروع بدون ریسک مالی؛ ارتقا فقط زمانی که به مدل‌های پرچم‌دار نیاز داشتید.",
    },
    {
      id: "smb",
      label: "کسب‌وکار یا فریلنسر مستقل",
      subtitle: "ساخت سایت فروشگاهی، نوبت‌دهی یا اپ سفارش مشتری",
      recommendedPlan: "plus",
      planTitle: "طرح پلاس (پیشنهاد ویژه)",
      reason: "دسترسی مستقیم به مدل‌های پرچم‌دار (GPT-5، Claude Opus، Gemini Pro)، اصلاح خودکار خطاهای Build و ۱۰ پروژه فعال.",
      roiNote: "کمتر از ۵٪ هزینهٔ برون‌سپاری یک سایت یا اپلیکیشن ساده در بازار.",
    },
    {
      id: "team",
      label: "استارتاپ و تیم محصول",
      subtitle: "توسعهٔ مستمر چند محصول و ویرایش‌های پرتکرار",
      recommendedPlan: "pro",
      planTitle: "طرح پرو",
      reason: "۴ برابر ظرفیت ۵ ساعته و ۵ برابر سهمیهٔ هفتگی نسبت به پلاس به همراه ۵۰ پروژه فعال برای تکرار سریع نسخه‌ها.",
      roiNote: "مناسب تیم‌هایی که هر هفته چندین قابلیت و نسخهٔ جدید منتشر می‌کنند.",
    },
    {
      id: "agency",
      label: "آژانس دیجیتال و تولید انبوه",
      subtitle: "تحویل هم‌زمان ده‌ها پروژه برای کارفرمایان مختلف",
      recommendedPlan: "max",
      planTitle: "طرح مکس",
      reason: "تعداد پروژهٔ نامحدود و ۵ میلیون توکن هفتگی روی قوی‌ترین مدل‌ها برای تحویل صنعتی و بدون وقفه.",
      roiNote: "حداکثر حاشیهٔ سود برای آژانس‌های طراحی سایت و اپلیکیشن.",
    },
  ],
  ar: [
    {
      id: "explore",
      label: "اختبار فكرة ومشروع شخصي",
      subtitle: "أريد تجربة بيئة البناء والمخرجات أولاً",
      recommendedPlan: "free",
      planTitle: "الباقة المجانية",
      reason: "بدون أي دفعة أولية يمكنك بناء مشروعين نشطين بالنماذج الاقتصادية أو ربط مفتاح API الخاص بك.",
      roiNote: "بداية بلا مخاطرة مالية؛ ترقية فقط عندما تحتاج للنماذج الرائدة.",
    },
    {
      id: "smb",
      label: "عمل تجاري أو مستقل",
      subtitle: "بناء متجر إلكتروني أو نظام حجز أو تطبيق طلبات",
      recommendedPlan: "plus",
      planTitle: "باقة بلس (الأكثر ترشيحاً)",
      reason: "وصول مباشر للنماذج الرائدة (GPT-5 وClaude Opus وGemini Pro)، وإصلاح تلقائي لأخطاء البناء و١٠ مشاريع نشطة.",
      roiNote: "أقل من ٥٪ من تكلفة تطوير موقع أو تطبيق بسيط بالاستعانة الخارجية.",
    },
    {
      id: "team",
      label: "شركة ناشئة وفريق منتج",
      subtitle: "تطوير مستمر لعدة منتجات وتعديلات متكررة",
      recommendedPlan: "pro",
      planTitle: "الباقة الاحترافية",
      reason: "٤ أضعاف حصة كل ٥ ساعات و٥ أضعاف الحصة الأسبوعية مقارنة ببلس مع ٥٠ مشروعاً نشطاً للإطلاق السريع.",
      roiNote: "مناسبة للفرق التي تُطلق مزايا وإصدارات جديدة كل أسبوع.",
    },
    {
      id: "agency",
      label: "وكالة رقمية وإنتاج مكثّف",
      subtitle: "تسليم عشرات المشاريع المتزامنة لعملاء مختلفين",
      recommendedPlan: "max",
      planTitle: "باقة ماكس",
      reason: "عدد مشاريع غير محدود و٥ ملايين رمز أسبوعياً على أقوى النماذج لتسليم احترافي بلا توقف.",
      roiNote: "أعلى هامش ربح لوكالات تصميم المواقع وتطبيقات الموبايل.",
    },
  ],
  en: [
    {
      id: "explore",
      label: "Idea Testing & Personal Project",
      subtitle: "I want to try the studio and preview real output",
      recommendedPlan: "free",
      planTitle: "Free Plan",
      reason: "Build up to 2 active projects on economy models with zero upfront payment, or connect your own personal API key.",
      roiNote: "Zero financial risk to start; upgrade only when you want flagship models.",
    },
    {
      id: "smb",
      label: "Small Business or Freelancer",
      subtitle: "Launch an online shop, booking site, or client app",
      recommendedPlan: "plus",
      planTitle: "Plus Plan (Recommended)",
      reason: "Direct access to flagship models (GPT-5, Claude Opus, Gemini Pro), automatic build auto-fix, and 10 active projects.",
      roiNote: "Less than 5% of the cost of outsourcing a standard website or mobile app.",
    },
    {
      id: "team",
      label: "Startup & Product Team",
      subtitle: "Continuous iteration across multiple products",
      recommendedPlan: "pro",
      planTitle: "Pro Plan",
      reason: "4x the 5-hour quota and 5x the weekly quota of Plus, plus 50 active projects for rapid release cycles.",
      roiNote: "Built for teams shipping new features and releases every week.",
    },
    {
      id: "agency",
      label: "Digital Agency & High Volume",
      subtitle: "Deliver dozens of client projects in parallel",
      recommendedPlan: "max",
      planTitle: "Max Plan",
      reason: "Unlimited active projects and 5M weekly tokens on flagship models for non-stop production delivery.",
      roiNote: "Maximum profit margin for web and mobile development agencies.",
    },
  ],
};

export function PricingAdvisor() {
  const { lang } = useLanguage();
  const [selectedId, setSelectedId] = useState("smb");
  const personas = PERSONAS[lang];
  const active = personas.find((p) => p.id === selectedId) ?? personas[1]!;
  const arrowForward = lang === "en" ? "arrow-right" : "arrow-left";

  function scrollToPlan(planId: PlanId) {
    document.getElementById(`plan-${planId}`)?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      block: "center",
    });
  }

  return (
    <section
      aria-label={pickLang(lang, "راهنمای انتخاب سریع طرح", "دليل الاختيار السريع للباقة", "Quick plan advisor")}
      className="rounded-3xl border border-line bg-surface p-6 shadow-xs sm:p-8"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="eyebrow">
            {pickLang(lang, "انتخاب هوشمند بر اساس هدف", "اختيار ذكي حسب هدفك", "SMART PLAN RECOMMENDER")}
          </span>
          <h2 className="mt-1 text-xl font-black text-fg sm:text-2xl">
            {pickLang(
              lang,
              "کدام طرح بیشترین بازدهی را برای شما دارد؟",
              "أي باقة تحقق لك أعلى عائد؟",
              "Which plan gives you the highest ROI?",
            )}
          </h2>
        </div>
        <span className="text-xs text-muted">
          {pickLang(lang, "هدف کاری خودتان را انتخاب کنید:", "اختر هدفك العملي:", "Select your primary goal:")}
        </span>
      </div>

      <div
        className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        role="tablist"
        aria-label={pickLang(lang, "نوع کاربری", "نوع الاستخدام", "Use case")}
      >
        {personas.map((item) => {
          const selected = item.id === selectedId;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setSelectedId(item.id)}
              className={`flex flex-col items-start rounded-2xl border p-4 text-start transition ${
                selected
                  ? "border-primary bg-primary-soft/60 ring-2 ring-primary/15"
                  : "border-line bg-surface-2 hover:border-primary-line"
              }`}
            >
              <span className="text-sm font-extrabold text-fg">{item.label}</span>
              <span className="mt-1 text-xs leading-5 text-muted">{item.subtitle}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-5 flex flex-col justify-between gap-4 rounded-2xl border border-primary-line bg-primary-soft/40 p-5 sm:flex-row sm:items-center">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-sm font-black text-primary-soft-fg">
            <Icon name="sparkles" size={16} />
            {pickLang(lang, "پیشنهاد برای شما:", "الموصى به لك:", "Recommended for you:")} {active.planTitle}
          </div>
          <p className="text-xs leading-6 text-fg-2 sm:text-sm">{active.reason}</p>
          <p className="text-xs font-semibold text-muted">{active.roiNote}</p>
        </div>
        <button
          type="button"
          onClick={() => scrollToPlan(active.recommendedPlan)}
          className="btn-primary shrink-0 self-start sm:self-center"
        >
          {pickLang(lang, `مشاهده ${active.planTitle}`, `عرض ${active.planTitle}`, `View ${active.planTitle}`)}
          <Icon name={arrowForward} size={15} />
        </button>
      </div>
    </section>
  );
}
