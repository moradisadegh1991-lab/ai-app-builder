"use client";

import { useEffect, useRef, type RefObject } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import type { PreviewEditTarget } from "@/lib/edit-target";
import { formatLocalizedDateTime, formatLocalizedNumber, pickLang, type AppLanguage } from "@/lib/i18n";
import type { ProjectView } from "@/lib/projects";
import { buildStudioCheckpoints } from "@/lib/studio-prompt";
import { canSubmitVisualAnnotations, type VisualAnnotation } from "@/lib/visual-annotations";
import { appendVoiceTranscript } from "@/lib/voice-input";
import { Icon } from "../ui/Icon";
import { VoiceInputButton } from "../ui/VoiceInputButton";

function generationKindLabel(kind: string, lang: AppLanguage): string {
  switch (kind) {
    case "code":
      return pickLang(lang, "ساخت اولیه", "بناء أولي", "Initial build");
    case "edit":
      return pickLang(lang, "ویرایش هوشمند", "تعديل ذكي", "AI edit");
    case "fix":
      return pickLang(lang, "اصلاح خطا", "إصلاح خطأ", "Error fix");
    default:
      return kind;
  }
}

function formatShortTime(iso: string, lang: AppLanguage): string {
  try {
    return formatLocalizedDateTime(iso, lang);
  } catch {
    return iso;
  }
}

export function StudioBuilderRail({
  project,
  disabled,
  isBuildingCode,
  passedChecksCount,
  totalChecksCount,
  quickEdit,
  onQuickEditChange,
  quickEditInputRef,
  selectedTarget,
  onClearTarget,
  annotations = [],
  onUpdateAnnotationNote,
  onRemoveAnnotation,
  onClearAnnotations,
  chips,
  onSubmitEdit,
  onInspectDiff,
  onRestoreGeneration,
  restoringId,
  restoredBanner,
  onDismissRestoredBanner,
}: {
  project: ProjectView;
  disabled: boolean;
  isBuildingCode: boolean;
  passedChecksCount: number;
  totalChecksCount: number;
  quickEdit: string;
  onQuickEditChange: (value: string) => void;
  quickEditInputRef: RefObject<HTMLTextAreaElement | null>;
  selectedTarget: PreviewEditTarget | null;
  onClearTarget: () => void;
  annotations?: VisualAnnotation[];
  onUpdateAnnotationNote?: (id: string, note: string) => void;
  onRemoveAnnotation?: (id: string) => void;
  onClearAnnotations?: () => void;
  chips: string[];
  onSubmitEdit: () => Promise<void>;
  onInspectDiff: (generationId: string) => void;
  onRestoreGeneration?: (generationId: string, versionNumber: number) => Promise<void>;
  restoringId: string | null;
  restoredBanner: string | null;
  onDismissRestoredBanner: () => void;
}) {
  const { lang } = useLanguage();
  const checkpoints = buildStudioCheckpoints(project);
  const timelineEndRef = useRef<HTMLDivElement | null>(null);
  const chipSep = lang === "en" ? ", " : "، ";
  const canSubmit = !disabled && canSubmitVisualAnnotations(annotations, quickEdit);

  useEffect(() => {
    timelineEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [checkpoints.length, isBuildingCode]);

  return (
    <aside
      aria-label={pickLang(lang, "پنل مکالمه و ویرایش زنده استودیو", "لوحة المحادثة والتحرير المباشر", "Studio builder conversation rail")}
      className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-xs xl:sticky xl:top-20 xl:max-h-[calc(100dvh-7rem)]"
    >
      {/* Rail Header */}
      <div className="flex items-center justify-between gap-2 border-b border-line bg-surface-2/80 px-3.5 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary-soft-fg">
            <Icon name="sparkles" size={15} />
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-xs font-extrabold text-fg">
              {pickLang(lang, "دستیار ساخت زنده", "مساعد البناء المباشر", "Live Build Assistant")}
            </h3>
            <p className="truncate text-[10px] text-muted">
              {isBuildingCode
                ? pickLang(lang, "در حال اعمال تغییر و بازکامپایل…", "جارٍ تطبيق التعديل وإعادة التجميع…", "Applying edits & recompiling…")
                : pickLang(lang, "تغییر بنویسید یا روی پیش‌نمایش کلیک کنید", "اكتب تعديلاً أو انقر على عنصر في المعاينة", "Describe a change or click preview elements")}
            </p>
          </div>
        </div>
        {totalChecksCount > 0 && (
          <span
            className="shrink-0 rounded-full border border-success-line bg-success-soft px-2 py-0.5 text-[10px] font-bold text-success-fg"
            title={pickLang(lang, "آزمون‌های کامپایلر و امنیت", "فحوصات المُصرّف والأمان", "Compiler & security checks")}
          >
            ✓ {formatLocalizedNumber(passedChecksCount, lang)}/{formatLocalizedNumber(totalChecksCount, lang)}
          </span>
        )}
      </div>

      {/* Scrollable Conversation & Checkpoint Stream */}
      <div className="scroll-thin flex min-h-48 flex-1 flex-col gap-3 overflow-y-auto p-3.5 xl:min-h-72">
        {/* Initial Idea Prompt Bubble */}
        <div className="rounded-xl border border-primary-line/50 bg-primary-soft/35 p-3 text-xs">
          <div className="mb-1 flex items-center gap-1.5 text-[10px] font-bold text-primary-soft-fg">
            <Icon name="user" size={12} />
            {pickLang(lang, "ایدهٔ اولیهٔ شما", "فكرتك الأولية", "Your initial prompt")}
          </div>
          <p className="line-clamp-4 leading-6 text-fg-2 whitespace-pre-wrap">{project.idea}</p>
        </div>

        {restoredBanner && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 rounded-xl border border-success-line bg-success-soft px-3 py-2 text-[11px] font-semibold text-success-fg"
          >
            <span className="inline-flex items-center gap-1.5">
              <Icon name="check-circle" size={13} />
              {restoredBanner}
            </span>
            <button
              type="button"
              onClick={onDismissRestoredBanner}
              className="btn-ghost btn-sm !min-h-6 !px-1 !text-success-fg"
              aria-label={pickLang(lang, "بستن اعلان", "إغلاق الإشعار", "Dismiss notice")}
            >
              <Icon name="x" size={12} />
            </button>
          </div>
        )}

        {/* Checkpoint Cards */}
        {checkpoints.map((cp) => {
          const isRestoringThis = restoringId === cp.id;
          return (
            <div
              key={cp.id}
              className={`rounded-xl border p-3 text-xs transition ${
                cp.isCurrent
                  ? "border-primary-line bg-surface ring-1 ring-primary-line/40"
                  : "border-line bg-surface-2/60"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${
                      cp.isCurrent ? "bg-primary text-primary-fg" : "bg-surface-3 text-fg-2"
                    }`}
                  >
                    {pickLang(
                      lang,
                      `نسخه ${formatLocalizedNumber(cp.versionNumber, lang)}`,
                      `v${formatLocalizedNumber(cp.versionNumber, lang)}`,
                      `v${formatLocalizedNumber(cp.versionNumber, lang)}`,
                    )}
                  </span>
                  <span className="text-[10px] font-semibold text-muted">{generationKindLabel(cp.kind, lang)}</span>
                </div>
                {cp.isCurrent && (
                  <span className="badge badge-success !py-0 !text-[10px]">
                    {pickLang(lang, "فعال", "نشط", "Active")}
                  </span>
                )}
              </div>

              {cp.summary && <p className="mt-1.5 line-clamp-3 leading-5 text-fg-2">{cp.summary}</p>}

              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-2 text-[10px] text-muted">
                <span>
                  {formatLocalizedNumber(cp.fileCount, lang)} {pickLang(lang, "فایل", "ملفات", "files")} ·{" "}
                  {formatShortTime(cp.createdAt, lang)}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onInspectDiff(cp.id)}
                    className="inline-flex items-center gap-1 rounded-md border border-line bg-surface px-2 py-0.5 text-[10px] font-semibold text-fg-2 transition hover:border-primary-line hover:text-fg"
                  >
                    <Icon name="git-branch" size={11} />
                    {pickLang(lang, "تغییرات", "التغييرات", "Diff")}
                  </button>
                  {!cp.isCurrent && onRestoreGeneration && (
                    <button
                      type="button"
                      disabled={disabled || restoringId !== null}
                      onClick={() => void onRestoreGeneration(cp.id, cp.versionNumber)}
                      className="inline-flex items-center gap-1 rounded-md border border-line bg-surface px-2 py-0.5 text-[10px] font-semibold text-fg-2 transition hover:border-primary-line hover:text-fg disabled:opacity-50"
                    >
                      <Icon name="refresh" size={11} />
                      {isRestoringThis
                        ? pickLang(lang, "بازیابی…", "استعادة…", "Restoring…")
                        : pickLang(lang, "بازگشت", "استعادة", "Restore")}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {isBuildingCode && (
          <div role="status" className="flex items-center gap-2.5 rounded-xl border border-primary-line bg-primary-soft/50 p-3 text-xs text-primary-soft-fg">
            <span className="spinner !size-4 shrink-0" aria-hidden="true" />
            <span className="font-semibold">
              {pickLang(
                lang,
                "هوش مصنوعی در حال ویرایش و اعتبارسنجی کد است…",
                "يقوم الذكاء الاصطناعي بتعديل الكود والتحقّق منه…",
                "AI is editing and verifying your code…",
              )}
            </span>
          </div>
        )}

        <div ref={timelineEndRef} />
      </div>

      {/* Sticky Prompt Composer Footer */}
      <form
        className={`border-t p-3 transition ${
          annotations.length > 0 || selectedTarget ? "border-primary bg-primary-soft/25" : "border-line bg-surface-2/60"
        }`}
        onSubmit={(event) => {
          event.preventDefault();
          void onSubmitEdit();
        }}
      >
        {/* Multi-Pin Visual Annotations Notes Editor */}
        {annotations.length > 0 ? (
          <div className="mb-2.5 space-y-2 rounded-xl border border-primary-line bg-surface p-2.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-extrabold text-primary-soft-fg">
                <Icon name="pencil" size={12} className="text-primary" />
                {pickLang(
                  lang,
                  `حاشیه‌نویسی بصری (${formatLocalizedNumber(annotations.length, lang)} بخش)`,
                  `التعليق البصري (${formatLocalizedNumber(annotations.length, lang)} عناصر)`,
                  `Visual annotations (${formatLocalizedNumber(annotations.length, lang)})`,
                )}
              </span>
              {onClearAnnotations && (
                <button
                  type="button"
                  onClick={onClearAnnotations}
                  className="text-[10px] font-semibold text-muted hover:text-danger-fg"
                >
                  {pickLang(lang, "پاک کردن همه", "مسح الكل", "Clear all")}
                </button>
              )}
            </div>
            <div className="max-h-40 space-y-1.5 overflow-y-auto scroll-thin">
              {annotations.map((pin, idx) => (
                <div key={pin.id} className="rounded-lg border border-line bg-surface-2/80 p-2">
                  <div className="mb-1 flex items-center justify-between gap-1.5 text-[10px]">
                    <span className="flex min-w-0 items-center gap-1.5 font-bold text-fg">
                      <span className="grid size-4 shrink-0 place-items-center rounded-full bg-primary text-[9px] text-primary-fg">
                        {formatLocalizedNumber(idx + 1, lang)}
                      </span>
                      <span className="truncate">{pin.target.label}</span>
                    </span>
                    {onRemoveAnnotation && (
                      <button
                        type="button"
                        onClick={() => onRemoveAnnotation(pin.id)}
                        aria-label={pickLang(lang, "حذف نشانه", "حذف التحديد", "Remove pin")}
                        className="text-muted hover:text-danger-fg"
                      >
                        <Icon name="x" size={11} />
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    disabled={disabled}
                    maxLength={600}
                    value={pin.note}
                    onChange={(e) => onUpdateAnnotationNote?.(pin.id, e.target.value)}
                    placeholder={pickLang(
                      lang,
                      "یادداشت تغییر برای این بخش… (مثلاً: رنگش را سبز کن)",
                      "ملاحظة التعديل لهذا العنصر…",
                      "Note for this element… (e.g., make it emerald green)",
                    )}
                    className="input !min-h-7 !py-1 text-[11px]"
                  />
                </div>
              ))}
            </div>
          </div>
        ) : (
          selectedTarget && (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-primary-line bg-surface px-2.5 py-1.5 text-[11px]">
              <div className="flex min-w-0 items-center gap-1.5">
                <Icon name="pencil" size={12} className="shrink-0 text-primary" />
                <span className="truncate font-bold text-fg">{selectedTarget.label}</span>
              </div>
              <button
                type="button"
                onClick={onClearTarget}
                className="btn-ghost btn-sm !min-h-6 !px-1.5 text-[10px]"
                aria-label={pickLang(lang, "لغو انتخاب بخش", "إلغاء تحديد القسم", "Clear selected target")}
              >
                <Icon name="x" size={12} />
              </button>
            </div>
          )
        )}

        {/* Quick Edit Suggestion Chips */}
        <div className="mb-2 flex flex-wrap gap-1">
          {chips.slice(0, 3).map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={disabled}
              onClick={() =>
                onQuickEditChange(
                  quickEdit.includes(chip) ? quickEdit : quickEdit.trim() ? `${quickEdit.trim()}${chipSep}${chip}` : chip,
                )
              }
              className="rounded-full border border-line bg-surface px-2 py-0.5 text-[10px] text-fg-2 transition hover:border-primary-line hover:bg-primary-soft hover:text-primary-soft-fg"
            >
              + {chip}
            </button>
          ))}
        </div>

        <label htmlFor="studio-rail-composer" className="sr-only">
          {pickLang(lang, "درخواست تغییر در برنامه", "طلب تعديل على التطبيق", "Request a change to your app")}
        </label>
        <textarea
          ref={quickEditInputRef}
          id="studio-rail-composer"
          rows={3}
          maxLength={3000}
          disabled={disabled}
          value={quickEdit}
          onChange={(e) => onQuickEditChange(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && canSubmit) {
              e.preventDefault();
              void onSubmitEdit();
            }
          }}
          placeholder={
            selectedTarget
              ? pickLang(
                  lang,
                  `چه تغییری روی «${selectedTarget.label}» اعمال شود؟`,
                  `ما التعديل المطلوب على «${selectedTarget.label}»؟`,
                  `What should change on "${selectedTarget.label}"?`,
                )
              : pickLang(
                  lang,
                  "تغییر دلخواهت را بنویس… مثلاً: حالت تاریک اضافه کن، یا بخش تخفیف به سبد خرید اضافه کن",
                  "اكتب التعديل المطلوب… مثلاً: أضف الوضع الداكن أو قسماً للخصومات",
                  "Describe your change… e.g., add dark mode or a promo code box",
                )
          }
          className="input min-h-20 w-full resize-none text-xs leading-6"
        />

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <VoiceInputButton
              compact
              disabled={disabled}
              onTranscript={(chunk) => onQuickEditChange(appendVoiceTranscript(quickEdit, chunk, 3000))}
            />
            <span className="text-[10px] text-muted">
              {pickLang(lang, "Ctrl + Enter", "Ctrl + Enter", "Ctrl + Enter")}
            </span>
          </div>
          <button
            type="submit"
            className="btn-primary btn-sm shrink-0"
            disabled={!canSubmit}
          >
            <Icon name="sparkles" size={13} />
            {annotations.length > 1
              ? pickLang(
                  lang,
                  `اعمال روی ${formatLocalizedNumber(annotations.length, lang)} بخش`,
                  `تطبيق على ${formatLocalizedNumber(annotations.length, lang)} عناصر`,
                  `Apply to ${formatLocalizedNumber(annotations.length, lang)} pins`,
                )
              : annotations.length === 1 || selectedTarget
                ? pickLang(lang, "اعمال روی بخش", "تطبيق على القسم", "Edit element")
                : pickLang(lang, "اعمال تغییر", "تطبيق التعديل", "Apply edit")}
          </button>
        </div>
      </form>
    </aside>
  );
}
