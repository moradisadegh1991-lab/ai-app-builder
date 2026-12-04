import { z } from "zod";

const clampedStr = (max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : ""),
    z.string().max(max),
  );

/**
 * Validated descriptor of a DOM element or Blueprint section clicked by the user
 * in the product preview for surgical Click-to-Edit instructions.
 */
export const previewEditTargetSchema = z.object({
  tag: z.preprocess(
    (v) => (typeof v === "string" ? v.trim().toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 24) : "element"),
    z.string().min(1).max(24),
  ),
  label: z.preprocess(
    (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 120) : ""),
    z.string().min(1).max(120),
  ),
  text: clampedStr(180).default(""),
  selector: clampedStr(180).default(""),
  sectionHint: clampedStr(120).default(""),
  classes: clampedStr(180).default(""),
});

export type PreviewEditTarget = z.infer<typeof previewEditTargetSchema>;

export function parsePreviewEditTarget(value: unknown): PreviewEditTarget | null {
  const parsed = previewEditTargetSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * Formats a selected UI element target into a concise, structured prompt context object
 * so the frontend agent locates and updates the exact component/section surgically.
 */
export function buildTargetElementContract(target: PreviewEditTarget) {
  return {
    selectedElement: {
      tag: target.tag,
      label: target.label,
      ...(target.text ? { visibleText: target.text } : {}),
      ...(target.sectionHint ? { sectionContext: target.sectionHint } : {}),
      ...(target.selector ? { domPath: target.selector } : {}),
      ...(target.classes ? { classTokens: target.classes } : {}),
    },
    guidance:
      "CLICK-TO-EDIT MODE: The user clicked this exact element in the live preview. Locate the matching JSX/component/data block (using visibleText, sectionContext, tag, and classTokens) and apply the user's instruction specifically to that element/section while leaving all unrelated screens and components untouched. Return ONLY the modified or newly added files.",
  };
}
