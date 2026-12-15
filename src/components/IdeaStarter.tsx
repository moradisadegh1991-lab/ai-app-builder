"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { BLUEPRINT_SELECT_EVENT, COMMERCIAL_BLUEPRINTS, type BlueprintKind } from "@/lib/blueprints";
import { formatLocalizedNumber, pickLang, type AppLanguage } from "@/lib/i18n";
import { IDEA_DRAFT_KEY, IDEA_DRAFT_PRODUCT_KEY, type ProductTypeChoice } from "@/lib/idea-draft";
import {
  composeIdeaWithCapabilities,
  getCapabilityChipsForProduct,
  pickLuckyIdea,
  type CapabilityChipId,
} from "@/lib/studio-prompt";
import { appendVoiceTranscript } from "@/lib/voice-input";
import { Icon } from "./ui/Icon";
import { VoiceInputButton } from "./ui/VoiceInputButton";

const QUICK_BLUEPRINT_I18N: Record<string, Record<Exclude<AppLanguage, "fa">, { title: string; idea: string }>> = {
  shop: {
    ar: {
      title: "متجر إلكتروني وطلب سريع",
      idea: "موقع متجر إلكتروني عصري وسريع لعرض المنتجات بالتصنيفات والبحث الفوري، وبطاقات منتجات بالأسعار وحالة التوفر، وسلة تسوّق جانبية، ونموذج تسجيل الطلب ولوحة متابعة حالة الطلبات.",
    },
    en: {
      title: "Online Store & Quick Checkout",
      idea: "A modern, fast online storefront with product categories, instant search, pricing and stock badges, slide-out shopping cart, customer checkout form, and an order status tracking panel.",
    },
  },
  booking: {
    ar: {
      title: "نظام حجز مواعيد إلكتروني",
      idea: "نظام حجز مواعيد إلكتروني احترافي لعيادة أو صالون أو مركز استشارات يتضمن قائمة الخدمات والأسعار واختيار اليوم والوقت ونموذج بيانات العميل ولوحة إدارة وتأكيد الحجوزات.",
    },
    en: {
      title: "Online Booking & Appointments",
      idea: "A professional online appointment booking portal for a clinic, salon, or consultancy featuring services and pricing, date and time-slot selection, client contact details, and a booking management dashboard.",
    },
  },
  "field-report": {
    ar: {
      title: "تطبيق تقارير وتفتيش ميداني",
      idea: "تطبيق أندرويد لتسجيل تقارير التفتيش الميداني اليومي مع إمكانية إنشاء قوائم فحص وتحديد الأولوية وحالة الإنجاز وملاحظات فنية لكل بند وملخص نسبة التقدم اليومي على الهاتف.",
    },
    en: {
      title: "Field Inspection & Report App",
      idea: "An offline-capable Android app for daily field inspection and reporting with customizable checklists, priority levels, completion toggles, technical notes per item, and daily shift progress summaries.",
    },
  },
  maintenance: {
    ar: {
      title: "تطبيق متابعة الصيانة والخدمات الفنية",
      idea: "تطبيق لمتابعة طلبات الصيانة والخدمات الفنية (CMMS خفيف) لتسجيل المعدّة أو الموقع ووصف العطل ومستوى الأولوية وتحديث الحالة (جديد، قيد التنفيذ، مكتمل) والتكلفة التقديرية وسجل الصيانة.",
    },
    en: {
      title: "Maintenance & Service Tracker App",
      idea: "A lightweight CMMS maintenance and repair tracking app to log equipment or location, fault description, urgency level, status workflow (new, in progress, completed), estimated cost, and full repair history.",
    },
  },
};

export function IdeaStarter({ focusLogin = false }: { focusLogin?: boolean }) {
  const { lang } = useLanguage();
  const [idea, setIdea] = useState("");
  const [productType, setProductType] = useState<ProductTypeChoice>("website");
  const [selectedChips, setSelectedChips] = useState<CapabilityChipId[]>([]);
  const [error, setError] = useState("");
  const [storageUnavailable, setStorageUnavailable] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const arrowForward = lang === "en" ? "arrow-right" : "arrow-left";
  const capabilityChips = getCapabilityChipsForProduct(productType);

  function toggleChip(id: CapabilityChipId) {
    setSelectedChips((cur) => (cur.includes(id) ? cur.filter((item) => item !== id) : [...cur, id]));
  }

  function handleFeelingLucky() {
    const lucky = pickLuckyIdea(productType, lang, idea);
    const nextIdea = lucky.idea[lang];
    setIdea(nextIdea);
    setSelectedChips(lucky.suggestedChips);
    setError("");
    saveDraft(composeIdeaWithCapabilities(nextIdea, lucky.suggestedChips, lang), productType);
    field.current?.focus();
  }

  useEffect(() => {
    if (!focusLogin) return;
    document.getElementById("login")?.scrollIntoView({ behavior: "instant", block: "start" });
    document.querySelector<HTMLElement>("#login a, #login input")?.focus({ preventScroll: true });
  }, [focusLogin]);

  function saveDraft(value: string, type: ProductTypeChoice = productType) {
    try {
      sessionStorage.setItem(IDEA_DRAFT_KEY, value);
      sessionStorage.setItem(IDEA_DRAFT_PRODUCT_KEY, type);
      setStorageUnavailable(false);
    } catch {
      setStorageUnavailable(true);
    }
  }

  useEffect(() => {
    const onSelect = (event: Event) => {
      const detail = (event as CustomEvent<{ idea: string; kind: BlueprintKind; needsCloud?: boolean }>).detail;
      if (!detail?.idea) return;
      const nextType: ProductTypeChoice =
        detail.kind === "app" ? "app" : detail.needsCloud ? "webapp" : "website";
      setProductType(nextType);
      setIdea(detail.idea);
      setError("");
      saveDraft(detail.idea, nextType);
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      field.current?.scrollIntoView({ behavior: reduced ? "instant" : "smooth", block: "center" });
      setTimeout(() => field.current?.focus({ preventScroll: true }), 180);
    };
    window.addEventListener(BLUEPRINT_SELECT_EVENT, onSelect);
    return () => window.removeEventListener(BLUEPRINT_SELECT_EVENT, onSelect);
  }, []);

  function start(event: React.FormEvent) {
    event.preventDefault();
    const clean = idea.trim();
    if (clean.length < 15) {
      setError(
        pickLang(
          lang,
          "ایده‌ات را کمی بیشتر توضیح بده؛ حداقل ۱۵ کاراکتر.",
          "اشرح فكرتك بمزيد من التفاصيل؛ ١٥ حرفاً على الأقل.",
          "Describe your idea a bit more — at least 15 characters.",
        ),
      );
      field.current?.focus();
      return;
    }
    const enriched = composeIdeaWithCapabilities(clean, selectedChips, lang);
    const prefixed =
      productType === "app" && !/اپلیکیشن|\bاپ\b|اندروید|موبایل|تطبيق|أندرويد|android|mobile|\bapp\b/i.test(enriched)
        ? pickLang(
            lang,
            `اپلیکیشن موبایل اندروید: ${enriched}`,
            `تطبيق موبايل أندرويد: ${enriched}`,
            `Android mobile app: ${enriched}`,
          )
        : productType === "webapp" && !/وب‌اپلیکیشن|سامانه|پنل|تطبيق ويب|نظام|لوحة|web ?app|portal|dashboard/i.test(enriched)
          ? pickLang(
              lang,
              `وب‌اپلیکیشن و سامانه آنلاین: ${enriched}`,
              `تطبيق ويب ونظام إلكتروني: ${enriched}`,
              `Web application & portal: ${enriched}`,
            )
          : enriched;
    saveDraft(prefixed, productType);
    setError("");
    document
      .getElementById("login")
      ?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
        block: "start",
      });
    document.querySelector<HTMLElement>("#login a, #login input")?.focus({ preventScroll: true });
  }

  return (
    <div className="idea-starter">
      <form onSubmit={start} className="idea-composer beam-surface">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
          <div
            className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-surface-2 p-1"
            role="group"
            aria-label={pickLang(lang, "نوع خروجی", "نوع المخرجات", "Output type")}
          >
            <button
              type="button"
              aria-pressed={productType === "website"}
              onClick={() => setProductType("website")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                productType === "website"
                  ? "bg-primary text-primary-fg shadow-xs"
                  : "text-muted hover:text-fg"
              }`}
            >
              <Icon name="globe" size={14} />
              {pickLang(lang, "وب‌سایت", "موقع ويب", "Website")}
            </button>
            <button
              type="button"
              aria-pressed={productType === "webapp"}
              onClick={() => setProductType("webapp")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                productType === "webapp"
                  ? "bg-primary text-primary-fg shadow-xs"
                  : "text-muted hover:text-fg"
              }`}
            >
              <Icon name="layers" size={14} />
              {pickLang(lang, "وب‌اپلیکیشن", "تطبيق ويب", "Web App")}
            </button>
            <button
              type="button"
              aria-pressed={productType === "app"}
              onClick={() => setProductType("app")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                productType === "app"
                  ? "bg-primary text-primary-fg shadow-xs"
                  : "text-muted hover:text-fg"
              }`}
            >
              <Icon name="smartphone" size={14} />
              {pickLang(lang, "اپ اندروید (APK)", "تطبيق أندرويد (APK)", "Android App (APK)")}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleFeelingLucky}
              className="inline-flex items-center gap-1.5 rounded-full border border-primary-line/70 bg-primary-soft/60 px-2.5 py-1 text-[11px] font-bold text-primary-soft-fg transition hover:bg-primary-soft"
            >
              <Icon name="sparkles" size={13} />
              {pickLang(lang, "پیشنهاد شانسی ایده", "فكرة عشوائية ملهمة", "I'm Feeling Lucky")}
            </button>
            <VoiceInputButton
              onTranscript={(chunk) => {
                setIdea((prev) => {
                  const next = appendVoiceTranscript(prev, chunk, 5000);
                  saveDraft(next, productType);
                  return next;
                });
                setError("");
                field.current?.focus();
              }}
            />
            <span className="text-[11px] font-medium text-muted">
              {idea.trim().length > 0
                ? pickLang(
                    lang,
                    `${formatLocalizedNumber(idea.trim().length, lang)} کاراکتر آمادهٔ تحلیل`,
                    `${formatLocalizedNumber(idea.trim().length, lang)} حرفاً جاهزاً للتحليل`,
                    `${formatLocalizedNumber(idea.trim().length, lang)} characters ready`,
                  )
                : pickLang(
                    lang,
                    "تبدیل ایده به محصول واقعی بدون کدنویسی",
                    "حوّل فكرتك إلى منتج حقيقي بدون برمجة",
                    "Turn your idea into a real product with no code",
                  )}
            </span>
          </div>
        </div>

        <label htmlFor="starting-idea" className="sr-only">
          {pickLang(lang, "چه چیزی می‌خواهی بسازی؟", "ماذا تريد أن تبني؟", "What do you want to build?")}
        </label>
        <textarea
          id="starting-idea"
          ref={field}
          value={idea}
          maxLength={5000}
          rows={3}
          onChange={(e) => {
            setIdea(e.target.value);
            setError("");
          }}
          onBlur={() => {
            if (idea.trim()) saveDraft(idea.trim(), productType);
          }}
          placeholder={
            productType === "website"
              ? pickLang(
                  lang,
                  "مثلاً: یک فروشگاه آنلاین برای فروش قهوه تخصصی با دسته‌بندی، سبد خرید، قیمت تومانی و پیگیری سفارش…",
                  "مثلاً: متجر إلكتروني لبيع القهوة المختصة مع تصنيفات وسلة تسوّق وتتبع الطلبات…",
                  "e.g. A specialty coffee online store with categories, slide-out cart, and order tracking…",
                )
              : productType === "webapp"
                ? pickLang(
                    lang,
                    "مثلاً: یک وب‌اپلیکیشن مدیریت مشتریان و نوبت‌دهی کلینیک با پنل مدیریت، تقویم شمسی، فیلتر و گزارش فروش…",
                    "مثلاً: تطبيق ويب لإدارة العملاء وحجز مواعيد العيادة مع لوحة تحكم وتقويم وتقارير المبيعات…",
                    "e.g. A clinic booking & CRM web app with admin dashboard, calendar slots, filters, and revenue reports…",
                  )
                : pickLang(
                    lang,
                    "مثلاً: یک اپلیکیشن اندروید برای ثبت بازدیدهای روزانه و چک‌لیست تعمیرات با کارکرد آفلاین و گزارش پیشرفت…",
                    "مثلاً: تطبيق أندرويد لتسجيل الزيارات الميدانية اليومية وقوائم الصيانة مع العمل دون إنترنت وتقارير التقدم…",
                    "e.g. An offline Android app for daily site inspections and repair checklists with shift progress tracking…",
                  )
          }
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "starting-idea-error" : "starting-idea-hint"}
        />
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-line/70 pt-2.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted">
            <Icon name="zap" size={12} className="text-primary" />
            {pickLang(lang, "تقویت ایده:", "تعزيز الفكرة:", "Supercharge:")}
          </span>
          {capabilityChips.map((chip) => {
            const active = selectedChips.includes(chip.id);
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active}
                onClick={() => toggleChip(chip.id)}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  active
                    ? "border-primary bg-primary-soft font-bold text-primary-soft-fg"
                    : "border-line bg-surface-2 text-fg-2 hover:border-primary-line hover:text-fg"
                }`}
              >
                <Icon name={active ? "check" : chip.icon} size={12} />
                {chip.label[lang]}
              </button>
            );
          })}
        </div>

        <div className="composer-footer">
          <span id="starting-idea-hint" className="composer-hint">
            <Icon name="sparkles" size={15} className="text-primary" />{" "}
            {pickLang(
              lang,
              "تیم ۶ ایجنت، معماری تا کد را می‌سازد",
              "فريق من ٦ وكلاء يبني من المعمارية حتى الشيفرة",
              "6 AI agents take you from architecture to working code",
            )}
          </span>
          <button type="submit" className="btn-primary btn-magic">
            <span>{pickLang(lang, "ساخت نسخهٔ اول", "ابنِ النسخة الأولى", "Build First Version")}</span>
            <Icon name={arrowForward} size={17} />
          </button>
        </div>
      </form>
      {error && (
        <p id="starting-idea-error" role="alert" className="mt-3 text-sm text-danger-fg">
          {error}
        </p>
      )}
      <div
        className="idea-suggestions"
        aria-label={pickLang(lang, "الگوهای آماده پول‌ساز", "قوالب جاهزة مُربحة", "Ready-made blueprints")}
      >
        <span>{pickLang(lang, "الگوهای آماده:", "قوالب جاهزة:", "Try a blueprint:")}</span>
        {COMMERCIAL_BLUEPRINTS.slice(0, 4).map((example) => {
          const localized = lang === "fa" ? null : QUICK_BLUEPRINT_I18N[example.id]?.[lang];
          const displayTitle = localized?.title ?? example.title;
          const displayIdea = localized?.idea ?? example.idea;
          return (
            <button
              key={example.id}
              type="button"
              onClick={() => {
                const nextType: ProductTypeChoice =
                  example.kind === "app" ? "app" : example.needsCloud ? "webapp" : "website";
                setProductType(nextType);
                setIdea(displayIdea);
                saveDraft(displayIdea, nextType);
                setError("");
                field.current?.focus();
              }}
            >
              <Icon name={example.icon} size={14} />
              {displayTitle}
              <Icon name="plus" size={12} />
            </button>
          );
        })}
      </div>
      <p className="starter-note">
        <Icon name="lock" size={12} />
        {storageUnavailable
          ? pickLang(
              lang,
              "ذخیره در مرورگر در دسترس نیست؛ ایده‌ات را کپی کن و پس از ورود ادامه بده.",
              "التخزين في المتصفح غير متاح؛ انسخ فكرتك وأكمل بعد تسجيل الدخول.",
              "Browser storage is unavailable; copy your idea and continue after signing in.",
            )
          : pickLang(
              lang,
              "بدون نیاز به کارت بانکی برای شروع؛ ایده‌ات در مرورگر ذخیره می‌شود و مستقیم وارد استودیو می‌شوی.",
              "لا حاجة لبطاقة بنكية للبدء؛ تُحفظ فكرتك في المتصفح وتنتقل مباشرة إلى الاستوديو.",
              "No credit card needed to start — your idea is saved in your browser and opens straight into the studio.",
            )}
      </p>
    </div>
  );
}
