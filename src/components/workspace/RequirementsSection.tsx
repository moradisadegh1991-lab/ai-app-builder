"use client";

import { useEffect, useState } from "react";
import { DESIGN_STYLE_PRESETS, resolveDesignPreset, type DesignStyleId } from "@/lib/design-presets";
import type { AppSpec } from "@/lib/spec";
import { Icon } from "../ui/Icon";
import { BrandAssetsCard } from "./BrandAssetsCard";
import { BusinessModulesPicker } from "./BusinessModulesPicker";
import { Section } from "./parts";
import { SitemapPreview } from "./SitemapPreview";

const COLOR_SWATCHES = [
  { hex: "#087a63", label: "سبز زمردی" },
  { hex: "#2563eb", label: "آبی کلاسیک" },
  { hex: "#4f46e5", label: "نیلی مدرن" },
  { hex: "#7c3aed", label: "بنفش خلاق" },
  { hex: "#e11d48", label: "سرخ یاقوتی" },
  { hex: "#d4a017", label: "طلایی لوکس" },
  { hex: "#c2410c", label: "تراکوتا گرم" },
  { hex: "#1e293b", label: "سرمه‌ای رسمی" },
];

const QUICK_FEEDBACK_CHIPS = [
  "طراحی بسیار ساده، خلوت و مینیمال باشد",
  "امکان جست‌وجو و دسته‌بندی به صفحه اصلی اضافه شود",
  "داده‌های نمونه واقعی به زبان فارسی در شروع برنامه وجود داشته باشد",
  "یک بخش خلاصه آمار و گزارش هم اضافه شود",
];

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
      setRawJson(JSON.stringify(next, null, 2));
      setJsonError(null);
      return next;
    });
  }

  if (!spec || !draft) {
    return (
      <Section
        icon="list"
        title="نقشهٔ محصول و امکانات"
        description="تیم هوشمند ابتدا ایدهٔ شما را به فهرست روشنی از صفحات و قابلیت‌ها تبدیل می‌کند."
      >
        <div className="empty-state">
          <span className="empty-state-icon">
            <Icon name="sparkles" />
          </span>
          <p className="font-semibold text-fg">آمادهٔ تبدیل ایده به نقشهٔ ساخت</p>
          <p className="max-w-md text-sm leading-7">
            روی دکمهٔ زیر بزنید تا معمار محصول ایده و پیوست‌های شما را بخواند و صفحات، امکانات و رنگ‌بندی پیشنهادی را به زبان ساده آماده کند. قبل از ساخت کد همه‌چیز را بررسی و تأیید می‌کنید.
          </p>
          <button className="btn-primary mt-2" disabled={disabled} onClick={() => onGenerate()}>
            <Icon name="sparkles" size={16} />
            تحلیل ایده و ساخت نقشهٔ اولیه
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
    const purpose = newScreenPurpose.trim() || "نمایش و مدیریت اطلاعات این بخش";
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

  function approve() {
    let edited: AppSpec | undefined;
    if (rawJson && rawJson !== originalJson) {
      try {
        edited = JSON.parse(rawJson) as AppSpec;
      } catch {
        setJsonError("ساختار JSON معتبر نیست؛ لطفاً خطای متنی را اصلاح کنید یا از ویرایش دیداری استفاده کنید.");
        return;
      }
    }
    setJsonError(null);
    onApprove(edited);
  }

  return (
    <Section
      icon="list"
      title="نقشهٔ محصول و امکانات"
      description={
        approved && !hasChanges
          ? "نقشه تأیید شده است؛ تیم برنامه‌نویسی دقیقاً بر اساس همین موارد محصول را می‌سازد."
          : "صفحات، امکانات و رنگ برند را بررسی کنید؛ در صورت تمایل تغییر دهید و در پایان دکمهٔ تأیید را بزنید."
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
            {editingVisual ? "بستن ویرایش آسان" : "ویرایش آسان نام، رنگ و امکانات"}
          </button>
          <span className={approved && !hasChanges ? "badge badge-success badge-dot" : "badge badge-warning badge-dot"}>
            {approved && !hasChanges ? "تأیید شده" : hasChanges ? "تغییر ذخیره نشده" : "منتظر تأیید شما"}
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
              title="برای تغییر رنگ اصلی کلیک کنید"
            >
              <input
                type="color"
                aria-label="رنگ اصلی برند"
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
                      نام برنامه یا وب‌سایت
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
                      توضیح کوتاه عملکرد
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
                      ارزش اصلی: {draft.valueProposition}
                    </p>
                  )}
                  {draft.targetUsers && (
                    <p className="mt-1 text-xs text-muted">
                      مخاطبان اصلی: <span className="text-fg-2">{draft.targetUsers}</span>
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
                  انتخاب سبک بصری و حال‌وهوای طراحی
                </h4>
                <p className="mt-0.5 text-[11px] text-muted">
                  با انتخاب هر سبک، پالت رنگ، پس‌زمینه، انحنای کارت‌ها و حس‌وحال کد تولیدی به‌طور مستقیم تنظیم می‌شود.
                </p>
              </div>
              <span className="badge">
                سبک فعال: {activePreset.label} ({activePreset.palette.mode === "dark" ? "تیره" : "روشن"})
              </span>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              {DESIGN_STYLE_PRESETS.map((preset) => {
                const selected = activePreset.id === preset.id;
                const previewPrimary = selected ? draft.primaryColor : preset.recommendedPrimary;
                const isDark = preset.palette.mode === "dark";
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
                      <span className="text-xs font-bold text-fg">{preset.label}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                          selected
                            ? "bg-primary text-white"
                            : isDark
                              ? "bg-fg/10 text-fg-2"
                              : "bg-surface-2 text-muted"
                        }`}
                      >
                        {selected ? "انتخاب‌شده" : isDark ? "تیره" : "روشن"}
                      </span>
                    </div>
                    <p className="line-clamp-2 text-[11px] leading-5 text-muted">{preset.tagline}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Brand Color Swatches — always one click away for non-technical users */}
          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
            <span className="text-xs font-semibold text-muted">رنگ اصلی برند (قابل شخصی‌سازی روی هر سبک):</span>
            {COLOR_SWATCHES.map((swatch) => {
              const selected = draft.primaryColor.toLowerCase() === swatch.hex.toLowerCase();
              return (
                <button
                  key={swatch.hex}
                  type="button"
                  disabled={disabled}
                  title={swatch.label}
                  aria-label={`رنگ ${swatch.label}`}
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

        <div className="grid gap-5 lg:grid-cols-2">
          {/* Screens */}
          <div>
            <h4 className="mb-2 flex items-center gap-2 text-sm font-bold text-fg">
              صفحات و بخش‌های برنامه
              <span className="badge">{draft.screens.length.toLocaleString("fa-IR")}</span>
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
                        aria-label={`حذف صفحه ${screen.name}`}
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
                <span className="text-xs font-bold text-fg">افزودن صفحهٔ جدید</span>
                <input
                  className="input text-xs"
                  placeholder="نام صفحه (مثلاً: تماس با ما یا سبد خرید)"
                  maxLength={80}
                  disabled={disabled}
                  value={newScreenName}
                  onChange={(e) => setNewScreenName(e.target.value)}
                />
                <div className="flex gap-2">
                  <input
                    className="input text-xs"
                    placeholder="کاربرد این صفحه به زبان ساده"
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
                    افزودن
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Features & Data Summary */}
          <div className="flex flex-col gap-5">
            <div>
              <h4 className="mb-2 flex items-center gap-2 text-sm font-bold text-fg">
                امکانات و قابلیت‌ها
                <span className="badge">{draft.features.length.toLocaleString("fa-IR")}</span>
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
                        aria-label={`حذف قابلیت ${feature}`}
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
                    placeholder="قابلیت جدید (مثلاً: امکان چاپ فاکتور یا حالت شب)"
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
                    افزودن
                  </button>
                </div>
              )}
            </div>

            {draft.dataModel.length > 0 && (
              <div>
                <h4 className="mb-2 text-sm font-bold text-fg">اطلاعاتی که در برنامه ذخیره می‌شوند</h4>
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
                    ? "ذخیره‌سازی ابری و آنلاین دارد"
                    : "بدون نیاز به سرور؛ همهٔ داده‌ها روی دستگاه ذخیره می‌شوند"}
                </div>
                {draft.backendReason && <div className="text-xs leading-6 opacity-90">{draft.backendReason}</div>}
              </div>
            </div>

            {draft.designNotes && (
              <div>
                <h4 className="mb-1 text-sm font-bold text-fg">سبک طراحی ظاهری</h4>
                <p className="text-sm leading-7 text-fg-2">{draft.designNotes}</p>
              </div>
            )}

            {draft.userFlows && draft.userFlows.length > 0 && (
              <div>
                <h4 className="mb-2 text-sm font-bold text-fg">جریان‌های کلیدی حرکت کاربر</h4>
                <ol className="space-y-1.5 text-xs leading-6 text-fg-2">
                  {draft.userFlows.map((flow, idx) => (
                    <li key={`${flow}-${idx}`} className="flex items-start gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2">
                      <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-primary-soft text-[10px] font-bold text-primary-soft-fg">
                        {(idx + 1).toLocaleString("fa-IR")}
                      </span>
                      <span>{flow}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {draft.sampleContent && draft.sampleContent.length > 0 && (
              <div>
                <h4 className="mb-2 text-sm font-bold text-fg">نمونه محتوای واقعی اولیه</h4>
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
                ? "تغییرات شما آمادهٔ ذخیره است"
                : approved
                  ? "این نقشه تأیید شده و آمادهٔ ساخت کد است"
                  : "اگر این نقشه موردپسند شماست، تأیید کنید تا تیم ساخت کد را شروع کند"}
            </p>
            <p className="mt-0.5 text-xs text-muted">
              ویرایش‌های بالا بدون هزینهٔ هوش مصنوعی و فوری ذخیره می‌شوند.
            </p>
          </div>
          <button className="btn-primary shrink-0" disabled={disabled} onClick={approve}>
            <Icon name="check" size={16} />
            {hasChanges ? "ذخیره تغییرات و تأیید نقشه" : approved ? "تأیید مجدد و رفتن به ساخت کد" : "تأیید نقشه و ادامه"}
          </button>
        </div>

        <div className="divider" />

        {/* AI Revision with quick chips */}
        <div>
          <label className="label" htmlFor="spec-feedback">
            می‌خواهید هوش مصنوعی کل نقشه را بازنویسی کند؟ (اختیاری)
          </label>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {QUICK_FEEDBACK_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={disabled}
                onClick={() =>
                  setFeedback((cur) => (cur.includes(chip) ? cur : cur.trim() ? `${cur.trim()}؛ ${chip}` : chip))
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
            placeholder="به زبان ساده بنویسید چه چیزی کم یا زیاد شود؛ مثلاً «صفحه گزارش سالانه هم اضافه شود و نیازی به ثبت‌نام کاربر نباشد»."
            value={feedback}
            onChange={(event) => setFeedback(event.target.value)}
          />
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button className="btn-secondary" disabled={disabled} onClick={() => onGenerate(feedback || undefined)}>
              <Icon name="refresh" size={16} />
              {feedback ? "بازنویسی هوشمند نقشه با این توضیحات" : "تحلیل دوباره از اول"}
            </button>
          </div>
        </div>

        <details className="group">
          <summary className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-fg">
            <Icon name="chevron-left" size={14} className="transition group-open:-rotate-90" />
            ویرایش فنی ساختار خام (JSON — مخصوص برنامه‌نویسان)
          </summary>
          <textarea
            dir="ltr"
            aria-label="نیازمندی‌ها به‌صورت JSON"
            className="input mt-2 min-h-72 font-mono text-xs leading-6"
            value={rawJson}
            spellCheck={false}
            onChange={(event) => {
              const nextRaw = event.target.value;
              setRawJson(nextRaw);
              try {
                const parsed = JSON.parse(nextRaw) as Partial<AppSpec>;
                if (parsed && typeof parsed === "object" && Array.isArray(parsed.screens) && Array.isArray(parsed.features)) {
                  setDraft(parsed as AppSpec);
                }
                setJsonError(null);
              } catch {
                // Keep raw text editable while user types; validate on save.
              }
            }}
            aria-invalid={jsonError ? true : undefined}
          />
          {jsonError && <p className="mt-1.5 text-sm text-danger-fg">{jsonError}</p>}
        </details>
      </div>
    </Section>
  );
}
