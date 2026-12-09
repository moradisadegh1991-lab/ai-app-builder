"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { DESIGN_STYLE_PRESETS, resolveDesignPreset, type DesignStyleId, type DesignStylePreset } from "@/lib/design-presets";
import { formatLocalizedNumber, pickLang, type AppLanguage } from "@/lib/i18n";
import { appSpecSchema, type AppSpec } from "@/lib/spec";
import { validateDesignFlow } from "@/lib/design-flow";
import { Icon } from "../ui/Icon";
import { BrandAssetsCard } from "./BrandAssetsCard";
import { DesignFlowPreview } from "./DesignFlowPreview";
import { BusinessModulesPicker } from "./BusinessModulesPicker";
import { Section } from "./parts";
import { SitemapPreview } from "./SitemapPreview";

const COLOR_SWATCHES: { hex: string; fa: string; ar: string; en: string }[] = [
  { hex: "#087a63", fa: "سبز زمردی", ar: "أخضر زمردي", en: "Emerald Green" },
  { hex: "#2563eb", fa: "آبی کلاسیک", ar: "أزرق كلاسيكي", en: "Classic Blue" },
  { hex: "#4f46e5", fa: "نیلی مدرن", ar: "نيلي عصري", en: "Modern Indigo" },
  { hex: "#7c3aed", fa: "بنفش خلاق", ar: "بنفسجي إبداعي", en: "Creative Purple" },
  { hex: "#e11d48", fa: "سرخ یاقوتی", ar: "أحمر ياقوتي", en: "Ruby Red" },
  { hex: "#d4a017", fa: "طلایی لوکس", ar: "ذهبي فاخر", en: "Luxury Gold" },
  { hex: "#c2410c", fa: "تراکوتا گرم", ar: "تيراكوتا دافئ", en: "Warm Terracotta" },
  { hex: "#1e293b", fa: "سرمه‌ای رسمی", ar: "كحلي رسمي", en: "Formal Navy" },
];

const QUICK_FEEDBACK_CHIPS: Record<AppLanguage, string[]> = {
  fa: [
    "طراحی بسیار ساده، خلوت و مینیمال باشد",
    "امکان جست‌وجو و دسته‌بندی به صفحه اصلی اضافه شود",
    "داده‌های نمونه واقعی به زبان فارسی در شروع برنامه وجود داشته باشد",
    "یک بخش خلاصه آمار و گزارش هم اضافه شود",
  ],
  ar: [
    "اجعل التصميم بسيطاً وأنيقاً وبعيداً عن الازدحام",
    "أضف إمكانية البحث والتصنيف إلى الصفحة الرئيسية",
    "أضف بيانات تجريبية واقعية باللغة العربية عند بدء التطبيق",
    "أضف قسماً لملخص الإحصاءات والتقارير",
  ],
  en: [
    "Keep the design clean, uncluttered, and minimal",
    "Add search and category filtering to the home screen",
    "Include realistic sample starter data out of the box",
    "Add a summary analytics and reports section",
  ],
};

const PRESET_I18N: Record<DesignStyleId, { arLabel: string; arTagline: string; enTagline: string }> = {
  "minimal-clean": {
    arLabel: "بسيط وأنيق",
    arTagline: "هادئ وواضح مع تركيز على سهولة القراءة والراحة البصرية",
    enTagline: "Airy, crisp, and focused on clarity and visual calm",
  },
  "modern-vibrant": {
    arLabel: "عصري نابض",
    arTagline: "حيوي ومشرق بألوان زاهية وبطاقات بارزة",
    enTagline: "Dynamic and lively with bold colors and expressive cards",
  },
  "corporate-formal": {
    arLabel: "رسمي مؤسسي",
    arTagline: "منظّم وموثوق للشركات والمؤسسات والخدمات المهنية",
    enTagline: "Structured, disciplined, and trustworthy for businesses",
  },
  "luxury-dark-gold": {
    arLabel: "فاخر داكن وذهبي",
    arTagline: "ليلي وفخم بخلفية عميقة ولمسات ذهبية راقية",
    enTagline: "Refined obsidian dark canvas with warm metallic gold accents",
  },
  "warm-friendly": {
    arLabel: "دافئ وودود",
    arTagline: "مريح وإنساني بألوان كريمية وترابية دافئة",
    enTagline: "Inviting and human with cozy cream and earthy tones",
  },
};

function presetCopy(preset: DesignStylePreset, lang: AppLanguage): { label: string; tagline: string } {
  const extra = PRESET_I18N[preset.id];
  if (lang === "en") return { label: preset.enLabel, tagline: extra.enTagline };
  if (lang === "ar") return { label: extra.arLabel, tagline: extra.arTagline };
  return { label: preset.label, tagline: preset.tagline };
}

/** Requirements produced by the AI: review, customize visually without code, revise with AI feedback, or approve. */
export function RequirementsSection({
  spec,
  productKind = "website",
  approved,
  disabled,
  onGenerate,
  onApprove,
}: {
  spec: AppSpec | null;
  productKind?: "app" | "website";
  approved: boolean;
  disabled: boolean;
  onGenerate: (feedback?: string) => void;
  onApprove: (edited?: AppSpec) => void;
}) {
  const { lang } = useLanguage();
  const [draft, setDraft] = useState<AppSpec | null>(spec);
  const [editingVisual, setEditingVisual] = useState(false);
  const [newFeature, setNewFeature] = useState("");
  const [newScreenName, setNewScreenName] = useState("");
  const [newScreenPurpose, setNewScreenPurpose] = useState("");
  const [feedback, setFeedback] = useState("");
  const [rawJson, setRawJson] = useState("");
  const [jsonError, setJsonError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(spec);
    setRawJson(spec ? JSON.stringify(spec, null, 2) : "");
    setJsonError(null);
  }, [spec]);

  function updateDraft(updater: (current: AppSpec) => AppSpec) {
    setDraft((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      if (next.designFlow && !validateDesignFlow(next.designFlow, next.screens)) delete next.designFlow;
      setRawJson(JSON.stringify(next, null, 2));
      setJsonError(null);
      return next;
    });
  }

  if (!spec || !draft) {
    return (
      <Section
        icon="list"
        title={pickLang(lang, "نقشهٔ محصول و امکانات", "خريطة المنتج والمزايا", "Product blueprint & features")}
        description={pickLang(
          lang,
          "تیم هوشمند ابتدا ایدهٔ شما را به فهرست روشنی از صفحات و قابلیت‌ها تبدیل می‌کند.",
          "يقوم الفريق الذكي أولاً بتحويل فكرتك إلى قائمة واضحة من الصفحات والمزايا.",
          "Our AI team first turns your idea into a clear list of screens, features, and visual direction.",
        )}
      >
        <div className="empty-state">
          <span className="empty-state-icon">
            <Icon name="sparkles" />
          </span>
          <p className="font-semibold text-fg">
            {pickLang(lang, "آمادهٔ تبدیل ایده به نقشهٔ ساخت", "جاهز لتحويل فكرتك إلى خطة بناء", "Ready to turn your idea into a blueprint")}
          </p>
          <p className="max-w-md text-sm leading-7">
            {pickLang(
              lang,
              "روی دکمهٔ زیر بزنید تا معمار محصول ایده و پیوست‌های شما را بخواند و صفحات، امکانات و رنگ‌بندی پیشنهادی را به زبان ساده آماده کند. قبل از ساخت کد همه‌چیز را بررسی و تأیید می‌کنید.",
              "اضغط على الزر أدناه ليقرأ مهندس المنتج فكرتك ومرفقاتك ويُعدّ الصفحات والمزايا والألوان المقترحة بلغة بسيطة. ستراجع وتؤكد كل شيء قبل توليد الكود.",
              "Click below so the product architect reads your idea and attachments and prepares the proposed screens, features, and brand colors. You'll review and approve everything before code is generated.",
            )}
          </p>
          <button className="btn-primary mt-2" disabled={disabled} onClick={() => onGenerate()}>
            <Icon name="sparkles" size={16} />
            {pickLang(lang, "تحلیل ایده و ساخت نقشهٔ اولیه", "تحليل الفكرة وإعداد الخطة الأولية", "Analyze idea & build blueprint")}
          </button>
        </div>
      </Section>
    );
  }

  const originalJson = JSON.stringify(spec, null, 2);
  const hasChanges = rawJson !== originalJson;

  function addFeature() {
    const clean = newFeature.trim();
    if (!clean || draft!.features.length >= 40) return;
    updateDraft((cur) => ({ ...cur, features: [...cur.features, clean.slice(0, 300)] }));
    setNewFeature("");
  }

  function removeFeature(index: number) {
    if (draft!.features.length <= 1) return;
    updateDraft((cur) => ({ ...cur, features: cur.features.filter((_, i) => i !== index) }));
  }

  function addScreen() {
    const name = newScreenName.trim();
    if (!name || draft!.screens.length >= 15) return;
    const purpose =
      newScreenPurpose.trim() ||
      pickLang(lang, "نمایش و مدیریت اطلاعات این بخش", "عرض وإدارة معلومات هذا القسم", "View and manage information in this section");
    updateDraft((cur) => ({
      ...cur,
      screens: [...cur.screens, { name: name.slice(0, 80), purpose: purpose.slice(0, 500), elements: [] }],
    }));
    setNewScreenName("");
    setNewScreenPurpose("");
  }

  function removeScreen(index: number) {
    if (draft!.screens.length <= 1) return;
    updateDraft((cur) => ({ ...cur, screens: cur.screens.filter((_, i) => i !== index) }));
  }

  function makeScreenEntry(index: number) {
    if (index <= 0 || index >= draft!.screens.length) return;
    updateDraft((cur) => {
      const target = cur.screens[index]!;
      const rest = cur.screens.filter((_, i) => i !== index);
      return { ...cur, screens: [target, ...rest] };
    });
  }

  function selectDesignPreset(presetId: DesignStyleId) {
    const preset = resolveDesignPreset(presetId);
    updateDraft((cur) => ({
      ...cur,
      designStyle: preset.id,
      primaryColor: preset.recommendedPrimary,
    }));
  }

  const activePreset = resolveDesignPreset(draft.designStyle);
  const activePresetText = presetCopy(activePreset, lang);

  function approve() {
    let edited: AppSpec | undefined;
    if (rawJson && rawJson !== originalJson) {
      try {
        const parsed = appSpecSchema.safeParse(JSON.parse(rawJson));
        if (!parsed.success) {
          const designError = parsed.error.issues.some(issue => issue.path[0] === "designFlow");
          setJsonError(designError
            ? pickLang(lang, "مسیر طراحی یا متن دکمه‌ها را بررسی کنید.", "تحقق من مسار التصميم ونصوص الأزرار.", "Check the design flow and its button labels.")
            : pickLang(lang, "فیلدهای نیازمندی‌ها را بررسی کنید.", "تحقق من حقول المتطلبات.", "Check the requirements fields."));
          return;
        }
        edited = parsed.data;
      } catch {
        setJsonError(
          pickLang(
            lang,
            "ساختار JSON معتبر نیست؛ لطفاً خطای متنی را اصلاح کنید یا از ویرایش دیداری استفاده کنید.",
            "بنية JSON غير صالحة؛ يُرجى تصحيح الخطأ النصي أو استخدام المحرّر المرئي.",
            "Invalid JSON syntax; please fix the formatting error or use the visual editor above.",
          ),
        );
        return;
      }
    }
    setJsonError(null);
    onApprove(edited);
  }

  const chipSep = lang === "en" ? "; " : "؛ ";

  return (
    <Section
      icon="list"
      title={pickLang(lang, "نقشهٔ محصول و امکانات", "خريطة المنتج والمزايا", "Product blueprint & features")}
      description={
        approved && !hasChanges
          ? pickLang(
              lang,
              "نقشه تأیید شده است؛ تیم برنامه‌نویسی دقیقاً بر اساس همین موارد محصول را می‌سازد.",
              "تم اعتماد الخطة؛ سيبني فريق البرمجة المنتج وفق هذه المواصفات بالضبط.",
              "Blueprint approved — the engineering team builds your product directly from this spec.",
            )
          : pickLang(
              lang,
              "صفحات، امکانات و رنگ برند را بررسی کنید؛ در صورت تمایل تغییر دهید و در پایان دکمهٔ تأیید را بزنید.",
              "راجع الصفحات والمزايا وألوان العلامة التجارية؛ عدّل ما تشاء ثم اضغط زر التأكيد في الأسفل.",
              "Review the screens, features, and brand style; customize anything you like, then approve below.",
            )
      }
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn-secondary btn-sm"
            disabled={disabled}
            onClick={() => setEditingVisual((v) => !v)}
          >
            <Icon name="pencil" size={14} />
            {editingVisual
              ? pickLang(lang, "بستن ویرایش آسان", "إغلاق التحرير السريع", "Close quick editor")
              : pickLang(lang, "ویرایش آسان نام، رنگ و امکانات", "تحرير الاسم واللون والمزايا", "Quick-edit name, color & features")}
          </button>
          <span className={approved && !hasChanges ? "badge badge-success badge-dot" : "badge badge-warning badge-dot"}>
            {approved && !hasChanges
              ? pickLang(lang, "تأیید شده", "معتمد", "Approved")
              : hasChanges
                ? pickLang(lang, "تغییر ذخیره نشده", "تغييرات غير محفوظة", "Unsaved changes")
                : pickLang(lang, "منتظر تأیید شما", "بانتظار تأكيدك", "Awaiting approval")}
          </span>
        </div>
      }
    >
      <div className="flex flex-col gap-6">
        {/* Header & Visual Brand Editor */}
        <div className="flex flex-col gap-4 rounded-xl border border-line bg-surface-2 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
            <label
              className="group relative grid size-12 shrink-0 cursor-pointer place-items-center rounded-xl border border-line shadow-xs"
              style={{ background: draft.primaryColor }}
              title={pickLang(lang, "برای تغییر رنگ اصلی کلیک کنید", "انقر لتغيير اللون الأساسي", "Click to change primary color")}
            >
              <input
                type="color"
                aria-label={pickLang(lang, "رنگ اصلی برند", "اللون الأساسي للعلامة", "Primary brand color")}
                className="sr-only"
                disabled={disabled}
                value={draft.primaryColor}
                onChange={(e) => updateDraft((cur) => ({ ...cur, primaryColor: e.target.value }))}
              />
              <Icon name="pencil" size={14} className="text-white drop-shadow" />
            </label>
            <div className="min-w-0 flex-1">
              {editingVisual ? (
                <div className="grid gap-3">
                  <div>
                    <label className="label" htmlFor="spec-app-name">
                      {pickLang(lang, "نام برنامه یا وب‌سایت", "اسم التطبيق أو الموقع", "App or website name")}
                    </label>
                    <input
                      id="spec-app-name"
                      className="input font-bold"
                      maxLength={60}
                      disabled={disabled}
                      value={draft.appName}
                      onChange={(e) => updateDraft((cur) => ({ ...cur, appName: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="spec-summary">
                      {pickLang(lang, "توضیح کوتاه عملکرد", "وصف موجز للوظيفة", "Short summary")}
                    </label>
                    <textarea
                      id="spec-summary"
                      className="input min-h-20 resize-y text-sm leading-7"
                      maxLength={2000}
                      disabled={disabled}
                      value={draft.summary}
                      onChange={(e) => updateDraft((cur) => ({ ...cur, summary: e.target.value }))}
                    />
                  </div>
                </div>
              ) : (
                <>
                  <h3 className="text-lg font-bold text-fg">{draft.appName}</h3>
                  <p className="mt-1 text-sm leading-7 text-fg-2">{draft.summary}</p>
                  {draft.valueProposition && (
                    <p className="mt-1.5 text-xs leading-6 font-medium text-primary-soft-fg">
                      {pickLang(lang, "ارزش اصلی:", "القيمة الأساسية:", "Value proposition:")} {draft.valueProposition}
                    </p>
                  )}
                  {draft.targetUsers && (
                    <p className="mt-1 text-xs text-muted">
                      {pickLang(lang, "مخاطبان اصلی:", "الجمهور المستهدف:", "Target audience:")}{" "}
                      <span className="text-fg-2">{draft.targetUsers}</span>
                    </p>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Design Style Presets */}
          <div className="flex flex-col gap-3 border-t border-line pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="flex items-center gap-1.5 text-xs font-bold text-fg sm:text-sm">
                  <Icon name="sparkles" size={14} className="text-primary" />
                  {pickLang(lang, "انتخاب سبک بصری و حال‌وهوای طراحی", "اختيار النمط البصري وطابع التصميم", "Visual style & design aesthetic")}
                </h4>
                <p className="mt-0.5 text-[11px] text-muted">
                  {pickLang(
                    lang,
                    "با انتخاب هر سبک، پالت رنگ، پس‌زمینه، انحنای کارت‌ها و حس‌وحال کد تولیدی به‌طور مستقیم تنظیم می‌شود.",
                    "باختيار أي نمط، تُضبط لوحة الألوان والخلفية وانحناء البطاقات وطابع الكود المُنتَج تلقائياً.",
                    "Selecting a preset configures the color palette, surface theme, card geometry, and overall UI feel.",
                  )}
                </p>
              </div>
              <span className="badge">
                {pickLang(lang, "سبک فعال:", "النمط النشط:", "Active style:")} {activePresetText.label} (
                {activePreset.palette.mode === "dark"
                  ? pickLang(lang, "تیره", "داكن", "Dark")
                  : pickLang(lang, "روشن", "فاتح", "Light")}
                )
              </span>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              {DESIGN_STYLE_PRESETS.map((preset) => {
                const selected = activePreset.id === preset.id;
                const previewPrimary = selected ? draft.primaryColor : preset.recommendedPrimary;
                const isDark = preset.palette.mode === "dark";
                const copy = presetCopy(preset, lang);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={disabled}
                    aria-pressed={selected}
                    onClick={() => selectDesignPreset(preset.id)}
                    className={`flex flex-col gap-2 rounded-xl border p-2.5 text-start transition ${
                      selected
                        ? "border-primary bg-primary-soft/40 ring-2 ring-primary-line"
                        : "border-line bg-surface hover:border-line-strong"
                    }`}
                  >
                    {/* Mini live visual swatch card */}
                    <div
                      className="flex h-14 flex-col justify-between overflow-hidden border p-2"
                      style={{
                        backgroundColor: preset.palette.surface,
                        borderColor: preset.palette.border,
                        borderRadius: `${Math.min(preset.tokens.cardRadiusPx, 12)}px`,
                      }}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className="h-1.5 w-10 rounded-full"
                          style={{ backgroundColor: preset.palette.text, opacity: 0.8 }}
                        />
                        <span
                          className="size-2.5 rounded-full"
                          style={{ backgroundColor: previewPrimary }}
                        />
                      </div>
                      <div
                        className="flex items-center justify-between gap-1.5 border px-1.5 py-1"
                        style={{
                          backgroundColor: preset.palette.card,
                          borderColor: preset.palette.border,
                          borderRadius: `${Math.max(4, Math.min(preset.tokens.cardRadiusPx - 4, 8))}px`,
                        }}
                      >
                        <span
                          className="h-1.5 w-12 rounded-full"
                          style={{ backgroundColor: preset.palette.mutedText, opacity: 0.6 }}
                        />
                        <span
                          className="h-2.5 w-6 rounded-full"
                          style={{ backgroundColor: previewPrimary }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-fg">{copy.label}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                          selected
                            ? "bg-primary text-white"
                            : isDark
                              ? "bg-fg/10 text-fg-2"
                              : "bg-surface-2 text-muted"
                        }`}
                      >
                        {selected
                          ? pickLang(lang, "انتخاب‌شده", "محدّد", "Selected")
                          : isDark
                            ? pickLang(lang, "تیره", "داكن", "Dark")
                            : pickLang(lang, "روشن", "فاتح", "Light")}
                      </span>
                    </div>
                    <p className="line-clamp-2 text-[11px] leading-5 text-muted">{copy.tagline}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Brand Color Swatches — always one click away for non-technical users */}
          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
            <span className="text-xs font-semibold text-muted">
              {pickLang(
                lang,
                "رنگ اصلی برند (قابل شخصی‌سازی روی هر سبک):",
                "اللون الأساسي للعلامة (قابل للتخصيص مع أي نمط):",
                "Primary brand color (customizable with any style):",
              )}
            </span>
            {COLOR_SWATCHES.map((swatch) => {
              const selected = draft.primaryColor.toLowerCase() === swatch.hex.toLowerCase();
              const label = pickLang(lang, swatch.fa, swatch.ar, swatch.en);
              return (
                <button
                  key={swatch.hex}
                  type="button"
                  disabled={disabled}
                  title={label}
                  aria-label={pickLang(lang, `رنگ ${label}`, `لون ${label}`, `${label} color`)}
                  aria-pressed={selected}
                  onClick={() => updateDraft((cur) => ({ ...cur, primaryColor: swatch.hex }))}
                  className={`grid size-6 place-items-center rounded-full border transition ${
                    selected ? "scale-110 border-fg ring-2 ring-primary-line" : "border-line hover:scale-105"
                  }`}
                  style={{ background: swatch.hex }}
                >
                  {selected && <Icon name="check" size={12} strokeWidth={3} className="text-white" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Auto-Generated Brand & App Assets Preview */}
        <BrandAssetsCard spec={draft} productKind={productKind} />

        {/* Plug-and-Play Business Modules (Stage 1 pre-selection) */}
        <BusinessModulesPicker
          mode="spec"
          selected={draft.businessModules ?? []}
          disabled={disabled}
          onChange={(nextModules) => updateDraft((cur) => ({ ...cur, businessModules: nextModules }))}
        />

        {/* Visual Sitemap / Navigation Preview */}
        <SitemapPreview
          spec={draft}
          productKind={productKind}
          disabled={disabled}
          onMakeEntry={makeScreenEntry}
        />

        <DesignFlowPreview spec={draft} disabled={disabled}
          onChange={designFlow => updateDraft(current => ({ ...current, designFlow }))} />

        <div className="grid gap-5 lg:grid-cols-2">
          {/* Screens */}
          <div>
            <h4 className="mb-2 flex items-center gap-2 text-sm font-bold text-fg">
              {pickLang(lang, "صفحات و بخش‌های برنامه", "صفحات وأقسام التطبيق", "Screens & sections")}
              <span className="badge">{formatLocalizedNumber(draft.screens.length, lang)}</span>
            </h4>
            <ul className="flex flex-col gap-2">
              {draft.screens.map((screen, index) => (
                <li key={`${screen.name}-${index}`} className="panel-muted px-3 py-2.5 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-fg">{screen.name}</div>
                    {editingVisual && draft.screens.length > 1 && (
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => removeScreen(index)}
                        className="btn-ghost btn-sm !min-h-6 !px-1.5 text-xs !text-danger-fg"
                        aria-label={pickLang(lang, `حذف صفحه ${screen.name}`, `حذف صفحة ${screen.name}`, `Remove screen ${screen.name}`)}
                      >
                        <Icon name="trash" size={13} />
                      </button>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs leading-6 text-muted">{screen.purpose}</div>
                  {screen.elements.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {screen.elements.slice(0, 8).map((element) => (
                        <span
                          key={element}
                          className="rounded-md bg-surface px-1.5 py-0.5 text-[11px] text-fg-2 ring-1 ring-line"
                        >
                          {element}
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>

            {editingVisual && draft.screens.length < 15 && (
              <div className="mt-3 flex flex-col gap-2 rounded-xl border border-dashed border-line-strong bg-surface-2 p-3">
                <span className="text-xs font-bold text-fg">
                  {pickLang(lang, "افزودن صفحهٔ جدید", "إضافة صفحة جديدة", "Add new screen")}
                </span>
                <input
                  className="input text-xs"
                  placeholder={pickLang(
                    lang,
                    "نام صفحه (مثلاً: تماس با ما یا سبد خرید)",
                    "اسم الصفحة (مثلاً: تواصل معنا أو سلة التسوق)",
                    "Screen name (e.g. Contact Us or Cart)",
                  )}
                  maxLength={80}
                  disabled={disabled}
                  value={newScreenName}
                  onChange={(e) => setNewScreenName(e.target.value)}
                />
                <div className="flex gap-2">
                  <input
                    className="input text-xs"
                    placeholder={pickLang(lang, "کاربرد این صفحه به زبان ساده", "وظيفة هذه الصفحة بلغة بسيطة", "What this screen does in plain words")}
                    maxLength={500}
                    disabled={disabled}
                    value={newScreenPurpose}
                    onChange={(e) => setNewScreenPurpose(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addScreen();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn-secondary btn-sm shrink-0"
                    disabled={disabled || !newScreenName.trim()}
                    onClick={addScreen}
                  >
                    <Icon name="plus" size={14} />
                    {pickLang(lang, "افزودن", "إضافة", "Add")}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Features & Data Summary */}
          <div className="flex flex-col gap-5">
            <div>
              <h4 className="mb-2 flex items-center gap-2 text-sm font-bold text-fg">
                {pickLang(lang, "امکانات و قابلیت‌ها", "المزايا والقدرات", "Features & capabilities")}
                <span className="badge">{formatLocalizedNumber(draft.features.length, lang)}</span>
              </h4>
              <ul className="flex flex-col gap-1.5 text-sm">
                {draft.features.map((feature, index) => (
                  <li key={`${feature}-${index}`} className="flex items-start justify-between gap-2 leading-7 text-fg-2">
                    <span className="flex gap-2">
                      <Icon name="check" size={15} className="mt-1.5 text-success" />
                      <span>{feature}</span>
                    </span>
                    {editingVisual && draft.features.length > 1 && (
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => removeFeature(index)}
                        className="btn-ghost btn-sm !min-h-6 !px-1.5 text-xs !text-danger-fg"
                        aria-label={pickLang(lang, `حذف قابلیت ${feature}`, `حذف ميزة ${feature}`, `Remove feature ${feature}`)}
                      >
                        <Icon name="x" size={13} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>

              {editingVisual && draft.features.length < 40 && (
                <div className="mt-3 flex gap-2">
                  <input
                    className="input text-xs"
                    placeholder={pickLang(
                      lang,
                      "قابلیت جدید (مثلاً: امکان چاپ فاکتور یا حالت شب)",
                      "ميزة جديدة (مثلاً: طباعة الفاتورة أو الوضع الليلي)",
                      "New feature (e.g. invoice printing or dark mode)",
                    )}
                    maxLength={300}
                    disabled={disabled}
                    value={newFeature}
                    onChange={(e) => setNewFeature(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addFeature();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn-secondary btn-sm shrink-0"
                    disabled={disabled || !newFeature.trim()}
                    onClick={addFeature}
                  >
                    <Icon name="plus" size={14} />
                    {pickLang(lang, "افزودن", "إضافة", "Add")}
                  </button>
                </div>
              )}
            </div>

            {draft.dataModel.length > 0 && (
              <div>
                <h4 className="mb-2 text-sm font-bold text-fg">
                  {pickLang(lang, "اطلاعاتی که در برنامه ذخیره می‌شوند", "البيانات التي يحفظها التطبيق", "Data stored by the app")}
                </h4>
                <ul className="flex flex-col gap-2">
                  {draft.dataModel.map((entity) => (
                    <li key={entity.entity} className="panel-muted px-3 py-2">
                      <div className="text-sm font-semibold text-fg">{entity.entity}</div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {entity.fields.map((field) => (
                          <span
                            key={field.name}
                            dir="auto"
                            className="rounded bg-surface px-1.5 py-0.5 text-[11px] text-muted ring-1 ring-line"
                          >
                            {field.name}
                          </span>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className={draft.needsBackend ? "alert alert-info" : "alert"}>
              <Icon name={draft.needsBackend ? "cloud" : "smartphone"} className="mt-1" />
              <div>
                <div className="font-semibold">
                  {draft.needsBackend
                    ? pickLang(lang, "ذخیره‌سازی ابری و آنلاین دارد", "يتضمّن تخزيناً سحابياً متصلاً بالإنترنت", "Includes cloud backend & database")
                    : pickLang(lang, "بدون نیاز به سرور؛ همهٔ داده‌ها روی دستگاه ذخیره می‌شوند", "دون حاجة لخادم؛ تُحفظ جميع البيانات على الجهاز", "No server needed; all data stays on the device")}
                </div>
                {draft.backendReason && <div className="text-xs leading-6 opacity-90">{draft.backendReason}</div>}
              </div>
            </div>

            {draft.designNotes && (
              <div>
                <h4 className="mb-1 text-sm font-bold text-fg">
                  {pickLang(lang, "سبک طراحی ظاهری", "أسلوب التصميم البصري", "Visual design notes")}
                </h4>
                <p className="text-sm leading-7 text-fg-2">{draft.designNotes}</p>
              </div>
            )}

            {draft.userFlows && draft.userFlows.length > 0 && (
              <div>
                <h4 className="mb-2 text-sm font-bold text-fg">
                  {pickLang(lang, "جریان‌های کلیدی حرکت کاربر", "رحلات المستخدم الأساسية", "Key user flows")}
                </h4>
                <ol className="space-y-1.5 text-xs leading-6 text-fg-2">
                  {draft.userFlows.map((flow, idx) => (
                    <li key={`${flow}-${idx}`} className="flex items-start gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2">
                      <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-primary-soft text-[10px] font-bold text-primary-soft-fg">
                        {formatLocalizedNumber(idx + 1, lang)}
                      </span>
                      <span>{flow}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {draft.sampleContent && draft.sampleContent.length > 0 && (
              <div>
                <h4 className="mb-2 text-sm font-bold text-fg">
                  {pickLang(lang, "نمونه محتوای واقعی اولیه", "محتوى تجريبي واقعي أولي", "Initial realistic sample content")}
                </h4>
                <div className="flex flex-wrap gap-1.5">
                  {draft.sampleContent.map((sample, idx) => (
                    <span
                      key={`${sample}-${idx}`}
                      className="rounded-lg border border-line bg-surface-2 px-2.5 py-1 text-xs text-fg-2"
                    >
                      {sample}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Primary Approval CTA right where the user finishes reading */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary-line bg-primary-soft/50 p-4">
          <div className="min-w-0">
            <p className="text-sm font-bold text-fg">
              {hasChanges
                ? pickLang(lang, "تغییرات شما آمادهٔ ذخیره است", "تعديلاتك جاهزة للحفظ", "Your edits are ready to save")
                : approved
                  ? pickLang(lang, "این نقشه تأیید شده و آمادهٔ ساخت کد است", "هذه الخطة معتمدة وجاهزة لتوليد الكود", "This blueprint is approved and ready for code generation")
                  : pickLang(
                      lang,
                      "اگر این نقشه موردپسند شماست، تأیید کنید تا تیم ساخت کد را شروع کند",
                      "إذا أعجبتك هذه الخطة، اضغط تأكيد ليبدأ الفريق توليد الكود",
                      "Happy with this blueprint? Approve it to start code generation",
                    )}
            </p>
            <p className="mt-0.5 text-xs text-muted">
              {pickLang(
                lang,
                "ویرایش‌های بالا بدون هزینهٔ هوش مصنوعی و فوری ذخیره می‌شوند.",
                "التعديلات أعلاه تُحفظ فوراً دون استهلاك أي رموز ذكاء اصطناعي.",
                "Edits made above are saved immediately at zero AI token cost.",
              )}
            </p>
          </div>
          <button className="btn-primary shrink-0" disabled={disabled} onClick={approve}>
            <Icon name="check" size={16} />
            {hasChanges
              ? pickLang(lang, "ذخیره تغییرات و تأیید نقشه", "حفظ التغييرات وتأكيد الخطة", "Save changes & approve")
              : approved
                ? pickLang(lang, "تأیید مجدد و رفتن به ساخت کد", "إعادة التأكيد والانتقال لبناء الكود", "Re-approve & go to code")
                : pickLang(lang, "تأیید نقشه و ادامه", "تأكيد الخطة والمتابعة", "Approve blueprint & continue")}
          </button>
        </div>

        {jsonError && <p role="alert" className="mt-1.5 text-sm text-danger-fg">{jsonError}</p>}

        <div className="divider" />

        {/* AI Revision with quick chips */}
        <div>
          <label className="label" htmlFor="spec-feedback">
            {pickLang(
              lang,
              "می‌خواهید هوش مصنوعی کل نقشه را بازنویسی کند؟ (اختیاری)",
              "هل تريد من الذكاء الاصطناعي إعادة صياغة الخطة بالكامل؟ (اختياري)",
              "Want AI to revise the entire blueprint? (optional)",
            )}
          </label>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {QUICK_FEEDBACK_CHIPS[lang].map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={disabled}
                onClick={() =>
                  setFeedback((cur) => (cur.includes(chip) ? cur : cur.trim() ? `${cur.trim()}${chipSep}${chip}` : chip))
                }
                className="rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[11px] text-fg-2 transition hover:border-primary-line hover:bg-primary-soft hover:text-primary-soft-fg"
              >
                + {chip}
              </button>
            ))}
          </div>
          <textarea
            id="spec-feedback"
            className="input min-h-24 resize-y leading-7"
            placeholder={pickLang(
              lang,
              "به زبان ساده بنویسید چه چیزی کم یا زیاد شود؛ مثلاً «صفحه گزارش سالانه هم اضافه شود و نیازی به ثبت‌نام کاربر نباشد».",
              "اكتب بلغة بسيطة ما تريد إضافته أو إزالته؛ مثلاً «أضف صفحة تقارير سنوية ولا حاجة لتسجيل المستخدمين».",
              "Describe what to add or remove in plain words — e.g. \"Add an annual reports screen and skip user login.\"",
            )}
            value={feedback}
            onChange={(event) => setFeedback(event.target.value)}
          />
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button className="btn-secondary" disabled={disabled} onClick={() => onGenerate(feedback || undefined)}>
              <Icon name="refresh" size={16} />
              {feedback
                ? pickLang(lang, "بازنویسی هوشمند نقشه با این توضیحات", "إعادة صياغة الخطة بهذه الملاحظات", "Revise blueprint with feedback")
                : pickLang(lang, "تحلیل دوباره از اول", "إعادة التحليل من البداية", "Re-analyze from scratch")}
            </button>
          </div>
        </div>

        <details className="group">
          <summary className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-fg">
            <Icon
              name={lang === "en" ? "chevron-right" : "chevron-left"}
              size={14}
              className={lang === "en" ? "transition group-open:rotate-90" : "transition group-open:-rotate-90"}
            />
            {pickLang(
              lang,
              "ویرایش فنی ساختار خام (JSON — مخصوص برنامه‌نویسان)",
              "التحرير التقني للهيكل الخام (JSON — للمطوّرين)",
              "Edit raw technical spec (JSON — for developers)",
            )}
          </summary>
          <textarea
            dir="ltr"
            aria-label={pickLang(lang, "نیازمندی‌ها به‌صورت JSON", "المتطلبات بصيغة JSON", "Requirements as JSON")}
            className="input mt-2 min-h-72 font-mono text-xs leading-6"
            value={rawJson}
            spellCheck={false}
            onChange={(event) => {
              const nextRaw = event.target.value;
              setRawJson(nextRaw);
              try {
                const parsed = appSpecSchema.safeParse(JSON.parse(nextRaw));
                if (parsed.success) setDraft(parsed.data);
                setJsonError(null);
              } catch {
                // Keep raw text editable while user types; validate on save.
              }
            }}
            aria-invalid={jsonError ? true : undefined}
          />
        </details>
      </div>
    </Section>
  );
}
