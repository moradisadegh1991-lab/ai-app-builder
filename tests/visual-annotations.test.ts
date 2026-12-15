import { describe, expect, it } from "vitest";
import type { PreviewEditTarget } from "@/lib/edit-target";
import {
  addVisualAnnotation,
  canSubmitVisualAnnotations,
  composeMultiPinEditInstruction,
  MAX_VISUAL_ANNOTATIONS,
  removeVisualAnnotation,
  updateVisualAnnotationNote,
} from "@/lib/visual-annotations";

const btnTarget: PreviewEditTarget = {
  tag: "button",
  label: "دکمه «ثبت سفارش»",
  text: "ثبت سفارش",
  selector: "main > button.submit",
  sectionHint: "سبد خرید",
  classes: "btn-primary",
};

const headingTarget: PreviewEditTarget = {
  tag: "h1",
  label: "عنوان اصلی «فروشگاه قهوه»",
  text: "فروشگاه قهوه",
  selector: "header > h1",
  sectionHint: "هدر",
  classes: "text-2xl font-bold",
};

describe("P4-4 Visual Annotate & Multi-Pin Feedback", () => {
  it("adds, deduplicates, updates, removes, and caps pinned elements cleanly", () => {
    let list = addVisualAnnotation([], btnTarget, () => "pin-1");
    expect(list).toHaveLength(1);

    // Duplicate target should not be added twice
    list = addVisualAnnotation(list, btnTarget, () => "pin-dup");
    expect(list).toHaveLength(1);

    list = addVisualAnnotation(list, headingTarget, () => "pin-2");
    expect(list).toHaveLength(2);

    list = updateVisualAnnotationNote(list, "pin-1", "رنگش را سبز کن");
    expect(list[0]?.note).toBe("رنگش را سبز کن");

    list = removeVisualAnnotation(list, "pin-2");
    expect(list).toHaveLength(1);

    // Enforce MAX_VISUAL_ANNOTATIONS cap
    let capped = list;
    for (let i = 0; i < MAX_VISUAL_ANNOTATIONS + 5; i += 1) {
      capped = addVisualAnnotation(
        capped,
        { tag: "div", label: `بخش ${i}`, text: `متن ${i}`, selector: `div.s-${i}`, sectionHint: "", classes: "" },
        () => `pin-extra-${i}`,
      );
    }
    expect(capped).toHaveLength(MAX_VISUAL_ANNOTATIONS);
  });

  it("validates submission readiness for both per-pin notes and general prompt", () => {
    const emptyPins = addVisualAnnotation([], btnTarget, () => "pin-1");
    expect(canSubmitVisualAnnotations([], "کوتاه")).toBe(true);
    expect(canSubmitVisualAnnotations([], "کم")).toBe(false);
    expect(canSubmitVisualAnnotations(emptyPins, "")).toBe(false);

    const notedPins = updateVisualAnnotationNote(emptyPins, "pin-1", "سبز کن");
    expect(canSubmitVisualAnnotations(notedPins, "")).toBe(true);
    expect(canSubmitVisualAnnotations(emptyPins, "همه دکمه‌ها را گردتر کن")).toBe(true);
  });

  it("composes structured multi-pin instructions in Persian, Arabic, and English", () => {
    let list = addVisualAnnotation([], btnTarget, () => "pin-1");
    list = addVisualAnnotation(list, headingTarget, () => "pin-2");
    list = updateVisualAnnotationNote(list, "pin-1", "رنگ دکمه را سبز زمردی کن");
    list = updateVisualAnnotationNote(list, "pin-2", "فونت عنوان را بزرگ‌تر کن");

    const fa = composeMultiPinEditInstruction(list, "ظاهر کلی خلوت‌تر شود", "fa");
    expect(fa).toContain("بخش‌های نشانه‌گذاری‌شده");
    expect(fa).toContain("1. [دکمه «ثبت سفارش»] (در بخش سبد خرید): رنگ دکمه را سبز زمردی کن");
    expect(fa).toContain("2. [عنوان اصلی «فروشگاه قهوه»] (در بخش هدر): فونت عنوان را بزرگ‌تر کن");
    expect(fa).toContain("ظاهر کلی خلوت‌تر شود");

    const en = composeMultiPinEditInstruction(list, "", "en");
    expect(en).toContain("annotated elements in the preview");
    expect(en).toContain("(in سبد خرید)");

    const ar = composeMultiPinEditInstruction(list, "", "ar");
    expect(ar).toContain("العناصر المحدّدة في المعاينة");

    // Single pin without per-pin note keeps concise general prompt
    const single = addVisualAnnotation([], btnTarget, () => "pin-only");
    expect(composeMultiPinEditInstruction(single, "رنگش را آبی کن", "fa")).toBe("رنگش را آبی کن");
  });
});
