"use client";

import { useState } from "react";
import type { PlanId } from "@/lib/db/schema";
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

const PERSONAS: PersonaOption[] = [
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
];

export function PricingAdvisor() {
  const [selectedId, setSelectedId] = useState("smb");
  const active = PERSONAS.find((p) => p.id === selectedId) ?? PERSONAS[1]!;

  function scrollToPlan(planId: PlanId) {
    document.getElementById(`plan-${planId}`)?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      block: "center",
    });
  }

  return (
    <section
      aria-label="راهنمای انتخاب سریع طرح"
      className="rounded-3xl border border-line bg-surface p-6 shadow-xs sm:p-8"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="eyebrow">انتخاب هوشمند بر اساس هدف</span>
          <h2 className="mt-1 text-xl font-black text-fg sm:text-2xl">
            کدام طرح بیشترین بازدهی را برای شما دارد؟
          </h2>
        </div>
        <span className="text-xs text-muted">هدف کاری خودتان را انتخاب کنید:</span>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" role="tablist" aria-label="نوع کاربری">
        {PERSONAS.map((item) => {
          const selected = item.id === selectedId;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setSelectedId(item.id)}
              className={`flex flex-col items-start rounded-2xl border p-4 text-right transition ${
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
            پیشنهاد برای شما: {active.planTitle}
          </div>
          <p className="text-xs leading-6 text-fg-2 sm:text-sm">{active.reason}</p>
          <p className="text-xs font-semibold text-muted">{active.roiNote}</p>
        </div>
        <button
          type="button"
          onClick={() => scrollToPlan(active.recommendedPlan)}
          className="btn-primary shrink-0 self-start sm:self-center"
        >
          مشاهده {active.planTitle}
          <Icon name="arrow-left" size={15} />
        </button>
      </div>
    </section>
  );
}
