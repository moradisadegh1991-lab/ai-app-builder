import { z } from "zod";
import { designFlowSchema, validateDesignFlow } from "./design-flow";
import { BUSINESS_MODULE_IDS, normalizeBusinessModules } from "./business-modules/ids";
import { DEFAULT_DESIGN_STYLE, DESIGN_STYLE_IDS, isDesignStyleId } from "./design-presets";
import { isStarterKitId, STARTER_KIT_IDS } from "./starter-kits/ids";

// The structured requirements document the AI produces from a raw idea.
// The user reviews and approves it before any code is generated.
export const appSpecSchema = z.object({
  appName: z.string().min(1).max(60),
  summary: z.string().min(1).max(2000),
  language: z.enum(["fa", "en"]).default("fa"),
  targetUsers: z.string().max(500).default(""),
  screens: z
    .array(
      z.object({
        name: z.string().min(1).max(80),
        purpose: z.string().max(500),
        elements: z.array(z.string().max(200)).max(30).default([]),
      }),
    )
    .min(1)
    .max(15),
  features: z.array(z.string().max(300)).min(1).max(40),
  dataModel: z
    .array(
      z.object({
        entity: z.string().min(1).max(60),
        fields: z
          .array(z.object({ name: z.string().min(1).max(60), type: z.string().min(1).max(40) }))
          .max(40),
      }),
    )
    .max(20)
    .default([]),
  needsBackend: z.boolean().default(false),
  backendReason: z.string().max(500).default(""),
  devicePermissions: z.array(z.string().max(60)).max(10).default([]),
  designNotes: z.string().max(1000).default(""),
  designStyle: z
    .preprocess((v) => (isDesignStyleId(v) ? v : DEFAULT_DESIGN_STYLE), z.enum(DESIGN_STYLE_IDS))
    .default(DEFAULT_DESIGN_STYLE),
  designFlow: designFlowSchema.optional(),
  valueProposition: z.string().max(500).default(""),
  userFlows: z.array(z.string().max(300)).max(12).default([]),
  sampleContent: z.array(z.string().max(240)).max(10).default([]),
  primaryColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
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
