import type { PreviewEditTarget } from "@/lib/edit-target";
import type { AppLanguage } from "@/lib/i18n";

export const MAX_VISUAL_ANNOTATIONS = 8;

export interface VisualAnnotation {
  id: string;
  target: PreviewEditTarget;
  note: string;
}

function targetKey(target: PreviewEditTarget): string {
  return `${target.tag}|${target.label}|${target.sectionHint ?? ""}`;
}

/**
 * Adds a pinned preview element to the annotation list (deduplicating identical targets
 * and capping at MAX_VISUAL_ANNOTATIONS).
 */
export function addVisualAnnotation(
  list: VisualAnnotation[],
  target: PreviewEditTarget,
  idFactory: () => string = () => `pin-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
): VisualAnnotation[] {
  const key = targetKey(target);
  if (list.some((item) => targetKey(item.target) === key)) {
    return list;
  }
  if (list.length >= MAX_VISUAL_ANNOTATIONS) {
    return list;
  }
  return [...list, { id: idFactory(), target, note: "" }];
}

export function updateVisualAnnotationNote(
  list: VisualAnnotation[],
  id: string,
  note: string,
): VisualAnnotation[] {
  const trimmed = note.slice(0, 600);
  return list.map((item) => (item.id === id ? { ...item, note: trimmed } : item));
}

export function removeVisualAnnotation(list: VisualAnnotation[], id: string): VisualAnnotation[] {
  return list.filter((item) => item.id !== id);
}

/**
 * Checks whether the current annotation list + general prompt has enough instruction content to submit.
 */
export function canSubmitVisualAnnotations(annotations: VisualAnnotation[], generalPrompt: string): boolean {
  const cleanGeneral = generalPrompt.trim();
  if (annotations.length === 0) return cleanGeneral.length >= 5;
  const hasAnyPinNote = annotations.some((item) => item.note.trim().length >= 3);
  return hasAnyPinNote || cleanGeneral.length >= 5;
}

/**
 * Composes a structured, numbered multi-pin edit instruction inspired by Google AI Studio's
 * Annotate mode, combining each pinned element's label, section context, and user note.
 */
export function composeMultiPinEditInstruction(
  annotations: VisualAnnotation[],
  generalPrompt: string,
  lang: AppLanguage,
): string {
  const cleanGeneral = generalPrompt.trim();
  if (annotations.length === 0) return cleanGeneral;

  // Single pin without per-pin note: preserve the clean direct instruction so surgical Click-to-Edit stays concise.
  if (annotations.length === 1 && !annotations[0]!.note.trim() && cleanGeneral) {
    return cleanGeneral;
  }

  const header =
    lang === "fa"
      ? "تغییرات زیر را به‌صورت دقیق و هماهنگ روی بخش‌های نشانه‌گذاری‌شده در پیش‌نمایش اعمال کن:"
      : lang === "ar"
        ? "طبّق التعديلات التالية بدقة وتناسق على العناصر المحدّدة في المعاينة:"
        : "Apply the following coordinated changes accurately to the annotated elements in the preview:";

  const lines = annotations.map((item, idx) => {
    const num = idx + 1;
    const section = item.target.sectionHint
      ? lang === "fa"
        ? ` (در بخش ${item.target.sectionHint})`
        : lang === "ar"
          ? ` (في قسم ${item.target.sectionHint})`
          : ` (in ${item.target.sectionHint})`
      : "";
    const note = item.note.trim();
    const fallbackNote =
      lang === "fa"
        ? "بر اساس توضیح کلی زیر بهبود بده"
        : lang === "ar"
          ? "حسّنه وفقاً للتعليمات العامة أدناه"
          : "update according to the general instruction below";
    return `${num}. [${item.target.label}]${section}: ${note || fallbackNote}`;
  });

  if (cleanGeneral) {
    const extraLabel =
      lang === "fa"
        ? "توضیح کلی تکمیلی:"
        : lang === "ar"
          ? "ملاحظة عامة إضافية:"
          : "Additional general instruction:";
    return `${header}\n${lines.join("\n")}\n\n${extraLabel}\n${cleanGeneral}`;
  }

  return `${header}\n${lines.join("\n")}`;
}
