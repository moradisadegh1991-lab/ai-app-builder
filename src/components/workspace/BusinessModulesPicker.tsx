"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import {
  BUSINESS_MODULE_CATALOG,
  type BusinessModuleId,
  type BusinessModuleMeta,
} from "@/lib/business-modules/catalog";
import { formatLocalizedNumber, pickLang, type AppLanguage } from "@/lib/i18n";
import { Icon } from "../ui/Icon";

function localizedModuleMeta(
  mod: BusinessModuleMeta,
  lang: AppLanguage,
): { title: string; subtitle: string; badge: string; deliverables: string[] } {
  if (lang === "fa") {
    return {
      title: mod.title,
      subtitle: mod.subtitle,
      badge: mod.badge,
      deliverables: mod.deliverables,
    };
  }
  switch (mod.id) {
    case "telegram-bale-alerts":
      return pickLang(
        lang,
        { title: mod.title, subtitle: mod.subtitle, badge: mod.badge, deliverables: mod.deliverables },
        {
          title: "إشعارات تيليغرام وبله التلقائية",
          subtitle: "إرسال فوري لإشعارات الطلبات والحجوزات ونماذج التواصل إلى بوت المدير على Telegram أو Bale",
          badge: "أتمتة",
          deliverables: [
            "قوالب رسائل جاهزة ومنسّقة للطلبات والمواعيد",
            "دعم متزامن لـ Telegram Bot API وتطبيق Bale",
            "وضع معاينة واختبار آمن قبل ربط رمز البوت",
          ],
        },
        {
          title: "Telegram & Bale Instant Alerts",
          subtitle: "Send instant order, booking, and contact notifications to your admin Telegram or Bale bot",
          badge: "Automation",
          deliverables: [
            "Ready-made formatted message templates for orders & bookings",
            "Dual support for Telegram Bot API and Bale messenger",
            "Safe preview & test mode before connecting bot tokens",
          ],
        },
      );
    case "payment-gateway":
      return pickLang(
        lang,
        { title: mod.title, subtitle: mod.subtitle, badge: mod.badge, deliverables: mod.deliverables },
        {
          title: "هيكل بوابة الدفع الجاهز (زرين‌بال / Stripe)",
          subtitle: "تدفق قياسي للدفع عبر زرين‌بال و Stripe مع وضع تجريبي (Sandbox) للاختبار الكامل",
          badge: "مبيعات وإيرادات",
          deliverables: [
            "عميل قياسي لطلب والتحقق من دفعات Zarinpal v4",
            "هيكل جاهز لـ Stripe Checkout للمدفوعات الدولية",
            "وضع Sandbox لاختبار تجربة الدفع بالكامل في المعاينة الحية",
          ],
        },
        {
          title: "Payment Gateway Starter (Zarinpal / Stripe)",
          subtitle: "Standard Zarinpal & Stripe Checkout flow with a built-in sandbox simulator for testing",
          badge: "Monetization",
          deliverables: [
            "Standard Zarinpal v4 payment request & verification client",
            "Ready-to-wire Stripe Checkout skeleton for international cards",
            "Sandbox mode to test full checkout flow inside live preview",
          ],
        },
      );
    case "otp-admin":
      return pickLang(
        lang,
        { title: mod.title, subtitle: mod.subtitle, badge: mod.badge, deliverables: mod.deliverables },
        {
          title: "تسجيل الدخول برمز الجوال (OTP) ولوحة الإدارة",
          subtitle: "مصادقة برقم الجوال ورمز تحقق مؤقت مع لوحة إدارة جاهزة للطلبات والعناصر (Admin CRUD)",
          badge: "إدارة وأمان",
          deliverables: [
            "التحقق من رقم الجوال ورمز التأكيد المكوّن من ٦ أرقام",
            "لوحة إدارة جانبية جاهزة (Admin CRUD) مع البحث والتعديل والحذف",
            "تخزين آمن لجلسة المدير وجاهزية للربط بمزوّد الرسائل",
          ],
        },
        {
          title: "Mobile OTP Login & Admin CRUD Panel",
          subtitle: "Phone number OTP authentication with countdown timer and a ready-to-use Admin CRUD drawer",
          badge: "Admin & Auth",
          deliverables: [
            "Phone number validation and 6-digit OTP verification flow",
            "Slide-over Admin CRUD drawer with search, edit, and delete",
            "Secure admin session handling ready for SMS provider keys",
          ],
        },
      );
    case "seo-pack":
      return pickLang(
        lang,
        { title: mod.title, subtitle: mod.subtitle, badge: mod.badge, deliverables: mod.deliverables },
        {
          title: "حزمة السيو التلقائية (Meta و OpenGraph و Schema)",
          subtitle: "تحسين شامل لمحركات البحث والمشاركة الاجتماعية مع robots.txt و sitemap.xml",
          badge: "نمو وسيو",
          deliverables: [
            "وسوم OpenGraph و Twitter Card و Canonical كاملة في index.html",
            "بيانات منظّمة JSON-LD (Schema.org) مخصصة لاسم ووصف علامتك",
            "ملفات robots.txt و sitemap.xml جاهزة مع تحديث ديناميكي لعناوين الصفحات",
          ],
        },
        {
          title: "Auto SEO Pack (Meta, OpenGraph, Schema)",
          subtitle: "Full search engine & social sharing optimization with robots.txt and sitemap.xml",
          badge: "Growth & SEO",
          deliverables: [
            "Complete OpenGraph, Twitter Card & Canonical tags in index.html",
            "Structured JSON-LD (Schema.org) tailored to your brand metadata",
            "Ready robots.txt, sitemap.xml & dynamic per-page SEO titles",
          ],
        },
      );
  }
}

/**
 * Reusable Plug-and-Play Business Modules Selector (P2-3):
 * - In Stage 1 (Requirements): toggles modules directly on `AppSpec.businessModules` via `onChange`.
 * - In Stage 2 (Code Studio): installs selected modules with 1 click (0-token instant install or AI UI wire-up) via `onApply`.
 */
export function BusinessModulesPicker({
  selected,
  disabled = false,
  mode = "spec",
  onChange,
  onApply,
}: {
  selected: readonly BusinessModuleId[];
  disabled?: boolean;
  mode?: "spec" | "code";
  onChange?: (next: BusinessModuleId[]) => void;
  onApply?: (modules: BusinessModuleId[], applyWithAi: boolean) => Promise<boolean>;
}) {
  const { lang } = useLanguage();
  const [draft, setDraft] = useState<BusinessModuleId[]>([...selected]);
  const [busyMode, setBusyMode] = useState<"instant" | "ai" | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    setDraft([...selected]);
  }, [selected]);

  const activeList = mode === "spec" ? [...selected] : draft;
  const hasUnsaved =
    mode === "code" &&
    (draft.length !== selected.length || draft.some((id) => !selected.includes(id)));

  function toggleModule(id: BusinessModuleId) {
    if (disabled || busyMode) return;
    const exists = activeList.includes(id);
    const next = exists ? activeList.filter((m) => m !== id) : [...activeList, id];
    if (mode === "spec") {
      onChange?.(next);
    } else {
      setDraft(next);
      setStatusMessage(null);
    }
  }

  async function applyModules(applyWithAi: boolean) {
    if (!onApply || disabled || busyMode) return;
    setBusyMode(applyWithAi ? "ai" : "instant");
    setStatusMessage(null);
    try {
      const ok = await onApply(draft, applyWithAi);
      if (ok) {
        setStatusMessage(
          applyWithAi
            ? pickLang(
                lang,
                "ماژول‌ها نصب شدند و اتصال هوشمند به صفحات در صف اجرا قرار گرفت.",
                "تم تثبيت الوحدات وجدولة ربطها الذكي بالصفحات.",
                "Modules installed and AI UI wiring has been queued.",
              )
            : draft.length > 0
              ? pickLang(
                  lang,
                  `${formatLocalizedNumber(draft.length, lang)} ماژول کسب‌وکار با موفقیت نصب و تأیید شد.`,
                  `تم تثبيت واعتماد ${formatLocalizedNumber(draft.length, lang)} وحدة أعمال بنجاح.`,
                  `${formatLocalizedNumber(draft.length, lang)} business module(s) installed and verified.`,
                )
              : pickLang(
                  lang,
                  "ماژول‌های کسب‌وکار غیرفعال شدند.",
                  "تم تعطيل وحدات الأعمال.",
                  "Business modules have been disabled.",
                ),
        );
      }
    } finally {
      setBusyMode(null);
    }
  }

  return (
    <div className="rounded-2xl border border-line bg-surface p-4 shadow-xs sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary-soft-fg">
            <Icon name="zap" size={16} />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-xs font-extrabold text-fg sm:text-sm">
                {pickLang(
                  lang,
                  "ماژول‌های آمادهٔ کسب‌وکار (Plug-and-Play)",
                  "وحدات الأعمال الجاهزة (Plug-and-Play)",
                  "Plug-and-Play Business Modules",
                )}
              </h4>
              {activeList.length > 0 && (
                <span className="badge badge-success !py-0 !text-[10px]">
                  {pickLang(
                    lang,
                    `${formatLocalizedNumber(activeList.length, lang)} ماژول فعال`,
                    `${formatLocalizedNumber(activeList.length, lang)} وحدة مفعّلة`,
                    `${formatLocalizedNumber(activeList.length, lang)} active`,
                  )}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] leading-5 text-muted">
              {mode === "spec"
                ? pickLang(
                    lang,
                    "قابلیت‌های پول‌ساز آماده را همین‌جا انتخاب کنید تا با کد استاندارد و تأییدشده در پروژه قرار بگیرند.",
                    "اختر ميزات الأعمال الجاهزة هنا لتُضاف بكود قياسي ومعتمد داخل مشروعك.",
                    "Select ready-made revenue & growth capabilities here so they are generated with clean, verified code.",
                  )
                : pickLang(
                    lang,
                    "با ۱ کلیک ماژول‌های آمادهٔ فروش، اطلاع‌رسانی، ورود OTP و سئو را به پروژه اضافه کنید (نصب فوری ۰ توکن یا اتصال کامل با AI).",
                    "أضف وحدات الدفع والإشعارات وتسجيل الدخول OTP والسيو بنقرة واحدة (تثبيت فوري بـ ٠ رمز أو ربط كامل عبر AI).",
                    "Add payments, bot alerts, OTP admin, and SEO modules in 1 click (0-token instant install or full AI UI wiring).",
                  )}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {BUSINESS_MODULE_CATALOG.map((mod) => {
          const isEnabled = activeList.includes(mod.id);
          const localized = localizedModuleMeta(mod, lang);
          return (
            <button
              key={mod.id}
              type="button"
              disabled={disabled || busyMode !== null}
              aria-pressed={isEnabled}
              onClick={() => toggleModule(mod.id)}
              className={`flex flex-col justify-between gap-2.5 rounded-xl border p-3.5 text-start transition ${
                isEnabled
                  ? "border-primary bg-primary-soft/45 ring-1 ring-primary-line"
                  : "border-line bg-surface-2 hover:border-primary-line"
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`grid size-7 shrink-0 place-items-center rounded-lg ${
                        isEnabled ? "bg-primary text-primary-fg" : "bg-surface text-fg-2 border border-line"
                      }`}
                    >
                      <Icon name={mod.icon} size={14} />
                    </span>
                    <span className="text-xs font-extrabold text-fg">{localized.title}</span>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      isEnabled ? "bg-primary text-primary-fg" : "bg-surface text-muted border border-line"
                    }`}
                  >
                    {isEnabled ? pickLang(lang, "فعال", "مفعّل", "Active") : localized.badge}
                  </span>
                </div>

                <p className="text-[11px] leading-5 text-muted">{localized.subtitle}</p>

                <ul className="space-y-1 text-[11px] text-fg-2">
                  {localized.deliverables.map((item) => (
                    <li key={item} className="flex items-start gap-1.5">
                      <Icon
                        name="check"
                        size={12}
                        className={`mt-0.5 shrink-0 ${isEnabled ? "text-primary" : "text-success"}`}
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </button>
          );
        })}
      </div>

      {statusMessage && (
        <div
          role="status"
          className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-success-line bg-success-soft px-3.5 py-2 text-xs font-semibold text-success-fg"
        >
          <span className="inline-flex items-center gap-1.5">
            <Icon name="check-circle" size={14} />
            {statusMessage}
          </span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            aria-label={pickLang(lang, "بستن پیام", "إغلاق الرسالة", "Dismiss message")}
            className="btn-ghost btn-sm !min-h-6 !px-1.5 !text-success-fg"
          >
            <Icon name="x" size={13} />
          </button>
        </div>
      )}

      {mode === "code" && onApply && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-line pt-3.5">
          <span className="text-[11px] text-muted">
            {hasUnsaved
              ? pickLang(
                  lang,
                  "تغییرات انتخاب ماژول‌ها آمادهٔ اعمال است — نصب فوری رایگان (۰ توکن) است.",
                  "تغييرات الوحدات جاهزة للتطبيق — التثبيت الفوري مجاني (٠ رمز).",
                  "Module selection changes are ready — instant install is free (0 tokens).",
                )
              : draft.length > 0
                ? pickLang(
                    lang,
                    "می‌توانید ماژول‌های فعال را با AI به دکمه‌ها و فرم‌های صفحات متصل کنید.",
                    "يمكنك ربط الوحدات المفعّلة بأزرار ونماذج الصفحات باستخدام الذكاء الاصطناعي.",
                    "You can wire active modules into your page buttons and forms with AI.",
                  )
                : pickLang(
                    lang,
                    "برای شروع، یک یا چند ماژول بالا را انتخاب کنید.",
                    "للبدء، اختر وحدة أو أكثر من الأعلى.",
                    "Select one or more modules above to get started.",
                  )}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={disabled || busyMode !== null || !hasUnsaved}
              onClick={() => void applyModules(false)}
              className="btn-secondary btn-sm"
            >
              <Icon name="zap" size={13} />
              {busyMode === "instant"
                ? pickLang(lang, "در حال نصب فوری…", "جارٍ التثبيت الفوري…", "Installing…")
                : pickLang(lang, "نصب فوری ماژول‌ها (۰ توکن)", "تثبيت فوري للوحدات (٠ رمز)", "Instant Install (0 tokens)")}
            </button>
            <button
              type="button"
              disabled={disabled || busyMode !== null || draft.length === 0}
              onClick={() => void applyModules(true)}
              className="btn-primary btn-sm"
            >
              <Icon name="sparkles" size={13} />
              {busyMode === "ai"
                ? pickLang(lang, "در حال اتصال هوشمند…", "جارٍ الربط الذكي…", "Wiring with AI…")
                : pickLang(lang, "نصب و اتصال به صفحات با AI", "تثبيت وربط بالصفحات عبر AI", "Install & Wire UI with AI")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
