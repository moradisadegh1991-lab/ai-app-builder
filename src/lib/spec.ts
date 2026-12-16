import { z } from "zod";
import { designFlowSchema, validateDesignFlow } from "./design-flow";
import { BUSINESS_MODULE_IDS, normalizeBusinessModules } from "./business-modules/ids";
import { DEFAULT_DESIGN_STYLE, DESIGN_STYLE_IDS, isDesignStyleId } from "./design-presets";
import { isStarterKitId, STARTER_KIT_IDS } from "./starter-kits/ids";

const clampedText = (max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" ? v.trim().slice(0, max) : v),
    z.string().min(1).max(max),
  );

const optionalClampedText = (max: number, fallback = "") =>
  z.preprocess(
    (v) =>
      typeof v === "string"
        ? v.trim().slice(0, max)
        : v === undefined || v === null
          ? fallback
          : String(v).trim().slice(0, max),
    z.string().max(max),
  );

const clampedArrayItem = (max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" ? v.trim().slice(0, max) : v),
    z.string().max(max),
  );

// The structured requirements document the AI produces from a raw idea.
// The user reviews and approves it before any code is generated.
export const appSpecSchema = z.object({
  appName: clampedText(60),
  summary: clampedText(2000),
  language: z.enum(["fa", "en"]).default("fa"),
  targetUsers: optionalClampedText(500, ""),
  screens: z
    .array(
      z.object({
        name: clampedText(80),
        purpose: optionalClampedText(500, ""),
        elements: z.array(clampedArrayItem(200)).max(30).default([]),
      }),
    )
    .min(1)
    .max(15),
  features: z.array(clampedArrayItem(300)).min(1).max(40),
  dataModel: z
    .array(
      z.object({
        entity: clampedText(80),
        fields: z
          .array(z.object({ name: clampedText(80), type: clampedText(80) }))
          .max(40),
      }),
    )
    .max(20)
    .default([]),
  needsBackend: z.boolean().default(false),
  backendReason: optionalClampedText(500, ""),
  devicePermissions: z.array(clampedArrayItem(80)).max(10).default([]),
  designNotes: optionalClampedText(1000, ""),
  designStyle: z
    .preprocess((v) => (isDesignStyleId(v) ? v : DEFAULT_DESIGN_STYLE), z.enum(DESIGN_STYLE_IDS))
    .default(DEFAULT_DESIGN_STYLE),
  designFlow: designFlowSchema.optional(),
  valueProposition: optionalClampedText(500, ""),
  userFlows: z.array(clampedArrayItem(300)).max(12).default([]),
  sampleContent: z.array(clampedArrayItem(240)).max(10).default([]),
  primaryColor: z
    .preprocess(
      (v) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? v.trim() : "#4f46e5"),
      z.string().regex(/^#[0-9a-fA-F]{6}$/),
    )
    .default("#4f46e5"),
  starterKitId: z
    .preprocess(
      (v) => (isStarterKitId(v) ? v : undefined),
      z.enum(STARTER_KIT_IDS).optional(),
    )
    .optional(),
  businessModules: z
    .preprocess(
      (v) => normalizeBusinessModules(v),
      z.array(z.enum(BUSINESS_MODULE_IDS)).max(BUSINESS_MODULE_IDS.length),
    )
    .default([]),
}).superRefine((spec, ctx) => {
  if (spec.designFlow && !validateDesignFlow(spec.designFlow, spec.screens)) {
    ctx.addIssue({ code: "custom", path: ["designFlow"], message: "The design flow must begin at the first screen and use distinct, existing screens with one button per transition." });
  }
});

export type AppSpec = z.infer<typeof appSpecSchema>;
