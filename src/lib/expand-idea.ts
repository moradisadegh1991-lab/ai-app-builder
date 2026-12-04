import { z } from "zod";

const clamped = (max: number, fallback = "") =>
  z.preprocess(
    (v) => (typeof v === "string" ? v.trim().slice(0, max) : v == null ? fallback : String(v).slice(0, max)),
    z.string().max(max),
  );

export const expandedIdeaSchema = z.object({
  suggestedName: clamped(60, "پروژه جدید"),
  expandedIdea: z.preprocess(
    (v) => (typeof v === "string" ? v.trim().slice(0, 2800) : v),
    z.string().min(20).max(2800),
  ),
  targetPersona: clamped(300, ""),
  valueProposition: clamped(400, ""),
  userFlows: z
    .preprocess(
      (v) =>
        Array.isArray(v)
          ? v
              .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
              .map((x) => x.trim().slice(0, 260))
              .slice(0, 6)
          : [],
      z.array(z.string().max(260)).max(6),
    )
    .default([]),
  recommendedScreens: z
    .preprocess(
      (v) =>
        Array.isArray(v)
          ? v
              .filter((x): x is { name?: unknown; purpose?: unknown } => Boolean(x && typeof x === "object"))
              .map((x) => ({
                name: typeof x.name === "string" ? x.name.trim().slice(0, 80) : "",
                purpose: typeof x.purpose === "string" ? x.purpose.trim().slice(0, 220) : "",
              }))
              .filter((x) => x.name.length > 0)
              .slice(0, 8)
          : [],
      z.array(z.object({ name: z.string().min(1).max(80), purpose: z.string().max(220) })).max(8),
    )
    .default([]),
  suggestedColor: z
    .preprocess(
      (v) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? v.trim() : "#087a63"),
      z.string().regex(/^#[0-9a-fA-F]{6}$/),
    )
    .default("#087a63"),
  needsCloudHint: z
    .object({
      recommended: z.boolean().default(false),
      reason: clamped(260, ""),
    })
    .optional(),
  followUpQuestions: z
    .preprocess(
      (v) =>
        Array.isArray(v)
          ? v
              .filter(
                (x): x is { question?: unknown; hint?: unknown; options?: unknown } =>
                  Boolean(x && typeof x === "object"),
              )
              .map((x) => ({
                question: typeof x.question === "string" ? x.question.trim().slice(0, 250) : "",
                hint: typeof x.hint === "string" ? x.hint.trim().slice(0, 200) : "",
                options: Array.isArray(x.options)
                  ? x.options
                      .filter((o): o is string => typeof o === "string" && o.trim().length > 0)
                      .map((o) => o.trim().slice(0, 80))
                      .slice(0, 4)
                  : [],
              }))
              .filter((x) => x.question.length >= 5)
              .slice(0, 4)
          : [],
      z.array(
        z.object({
          question: z.string().min(5).max(250),
          hint: z.string().max(200),
          options: z.array(z.string().max(80)).max(4).default([]),
        }),
      ),
    )
    .default([]),
});
