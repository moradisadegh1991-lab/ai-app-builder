import { z } from "zod";
import {
  BUILD_QUALITY_PROFILES,
  type BuildQualityProfileId,
  type ComplexityLevel,
} from "../ai/build-advisor";
import type { AiProviderId } from "../ai/types";
import type { PreviewEditTarget } from "../edit-target";
import type { GeneratedFile } from "../templates/types";

export const AGENT_ROLES = ["architect", "designer", "frontend", "backend", "reviewer", "debugger"] as const;
export type AgentRole = (typeof AGENT_ROLES)[number];

export const AGENT_MODEL_ID_REGEX = /^[a-zA-Z0-9._/: -]{1,160}$/;

/**
 * Optional execution overrides scoped strictly to a single workflow run.
 * Stored on `workflow_runs.input.runOverrides` so global defaults and other projects
 * remain completely untouched.
 */
export const runOverridesSchema = z
  .object({
    roleModels: z
      .partialRecord(
        z.enum(AGENT_ROLES),
        z.string().trim().regex(AGENT_MODEL_ID_REGEX, "شناسه مدل نامعتبر است."),
      )
      .optional(),
    runHardCapToman: z.number().int().min(1).max(999_999_999_999).optional(),
    maxGatewayCalls: z.number().int().min(1).max(20).optional(),
    disableAutoRetry: z.boolean().optional(),
    disableAutoFallback: z.boolean().optional(),
  })
  .strict();

export type RunOverrides = z.infer<typeof runOverridesSchema>;

export function parseRunOverrides(value: unknown): RunOverrides | undefined {
  if (value === undefined || value === null) return undefined;
  return runOverridesSchema.parse(value);
}
export const AGENT_LABELS: Record<AgentRole | "verifier" | "publisher", string> = {
  architect: "معمار محصول",
  designer: "طراح UI/UX",
  frontend: "توسعه‌دهنده رابط کاربری",
  backend: "توسعه‌دهنده سرور",
  reviewer: "ارزیاب کیفیت",
  debugger: "متخصص رفع خطا",
  verifier: "آزمایش فنی و مرورگر",
  publisher: "ثبت نسخه در GitHub",
};
const clampedText = (max = 2000) =>
  z.preprocess(
    (v) => (typeof v === "string" ? v.trim().slice(0, max) : v),
    z.string().min(1).max(max),
  );
const optionalClampedText = (max = 2000, fallback = "") =>
  z.preprocess(
    (v) => (typeof v === "string" ? v.trim().slice(0, max) : v === undefined || v === null ? fallback : String(v).slice(0, max)),
    z.string().max(max),
  );
const MAX_API_CONTRACT_JSON_CHARS = 16_000;
const apiContractText = (fallback = "", maxPlain = 2000, maxJson = MAX_API_CONTRACT_JSON_CHARS) =>
  z.preprocess((v) => {
    if (v === undefined || v === null) return fallback;
    if (typeof v === "string") {
      const trimmed = v.trim();
      if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
        try {
          JSON.parse(trimmed);
          // Preserve complete, valid JSON strings without ever slicing mid-JSON.
          return trimmed;
        } catch {
          // Fall through to plain-text clamping for non-JSON strings.
        }
      }
      return trimmed.slice(0, maxPlain);
    }
    if (typeof v === "object") {
      // Preserve structured JSON contracts instead of coercing to "[object Object]" or slicing mid-JSON.
      return JSON.stringify(v);
    }
    if (typeof v === "number" || typeof v === "boolean") {
      return JSON.stringify(v);
    }
    return String(v).slice(0, maxPlain);
  }, z.string().max(maxJson));
const text = clampedText(2000);

export const journeySchema = z.object({
  name: clampedText(120),
  steps: z
    .array(
      z.discriminatedUnion("action", [
        z.object({
          action: z.literal("click"),
          role: z.enum(["button", "link", "tab", "checkbox"]),
          name: clampedText(150),
          exact: z.boolean().optional(),
        }),
        z.object({
          action: z.literal("fill"),
          label: clampedText(150),
          value: optionalClampedText(300, ""),
        }),
        z.object({
          action: z.literal("expectHeading"),
          name: clampedText(150),
        }),
        z.object({
          action: z.literal("expectText"),
          text: clampedText(300),
        }),
      ]),
    )
    .min(1)
    .max(12),
});

const apiMethodSchema = z.preprocess(
  (v) => (typeof v === "string" ? v.trim().toUpperCase() : v),
  z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
);

const apiPathSchema = z.preprocess((v) => {
  if (typeof v !== "string") return v;
  const trimmed = v.trim();
  if (!trimmed) return "/api/items";
  if (trimmed.startsWith("/api/")) return trimmed;
  if (trimmed === "/api") return "/api/";
  if (trimmed.startsWith("api/")) return `/${trimmed}`;
  if (trimmed.startsWith("/")) return `/api${trimmed}`;
  return `/api/${trimmed}`;
}, z.string().regex(/^\/api\//));

const concreteApiPath = z.string().max(180).regex(/^\/api\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+$/);
const testBody = z.record(z.string().max(60), z.union([z.string().max(256), z.number().finite(), z.boolean(), z.null()]))
  .refine((body) => Object.keys(body).length > 0 && Object.keys(body).length <= 16);
export const capacityProbeSchema = z.object({
  readPath: concreteApiPath,
  remainingPath: z.array(z.string().regex(/^[A-Za-z0-9_-]{1,60}$/)).min(1).max(5),
  writePath: concreteApiPath,
  setup: z.array(testBody).max(5).default([]),
  contenders: z.tuple([testBody, testBody]),
}).refine(({ contenders: [a, b] }) =>
  JSON.stringify(Object.entries(a).sort()) !== JSON.stringify(Object.entries(b).sort()),
  "Use two distinct synthetic registrations");
export type CapacityProbe = z.infer<typeof capacityProbeSchema>;

export const architectureSchema = z.object({
  summary: optionalClampedText(2000, "معماری پروژه"),
  modules: z
    .array(z.object({ name: clampedText(200), responsibility: optionalClampedText(2000, "ماژول کاربردی") }))
    .max(20)
    .default([]),
  api: z
    .array(
      z.object({
        method: apiMethodSchema,
        path: apiPathSchema,
        // A bodyless GET/DELETE legitimately has an empty request description.
        request: apiContractText("", 2000),
        response: apiContractText("JSON", 2000),
      }),
    )
    .max(30)
    .default([]),
  tables: z
    .array(
      z.object({
        name: clampedText(100),
        columns: z.array(clampedText(200)).max(30).default([]),
      }),
    )
    .max(20)
    .optional(),
  acceptance: z.array(clampedText(2000)).max(20).default([]),
  journeys: z.preprocess((v) => {
    if (!Array.isArray(v)) return [];
    // Keep only structurally valid journeys so a minor step typo never crashes code generation.
    return v
      .slice(0, 5)
      .map((item) => journeySchema.safeParse(item))
      .filter((parsed) => parsed.success)
      .map((parsed) => parsed.data);
  }, z.array(journeySchema).max(5).default([])),
  capacityProbe: capacityProbeSchema.optional(),
  /** On edits, false skips re-running the backend specialist when existing server/db files need no change. */
  touchBackend: z.boolean().optional(),
});
export const designSchema = z.object({
  tokens: z.object({
    colors: z.record(z.string(), z.string().max(100)),
    typography: text,
    spacing: text,
  }),
  components: z
    .array(z.object({ name: text, behavior: text }))
    .min(1)
    .max(25),
  screens: z
    .array(
      z.object({
        name: text,
        layout: text,
        mobile: text,
        desktop: text,
        loading: text,
        empty: text,
        error: text,
        success: text,
      }),
    )
    .min(1)
    .max(15),
  accessibility: z.array(text).min(1).max(15),
});
export const issueSchema = z.object({
  severity: z.enum(["blocking", "warning"]),
  category: z.enum(["code", "ux", "security", "infrastructure"]),
  file: z.string().max(200),
  evidence: text,
  fix: text,
});
export const reviewSchema = z.object({
  summary: text,
  issues: z.array(issueSchema).max(25),
});
export type Architecture = z.infer<typeof architectureSchema>;
export type Design = z.infer<typeof designSchema>;
export type Review = z.infer<typeof reviewSchema>;

export interface Verification {
  status: "passed" | "failed" | "blocked" | "skipped";
  checks: {
    name: string;
    status: "passed" | "failed" | "skipped";
    detail: string;
  }[];
  log: string;
  screenshots: { name: string; mime: string; data: string }[];
}
export const buildQualityProfileSchema = z.enum(BUILD_QUALITY_PROFILES);

export interface WorkflowAdvisorMeta {
  modelRevision?: number;
  complexityScore: number;
  complexityLevel: ComplexityLevel;
  recommendedProfile: BuildQualityProfileId;
}

export interface AgentTaskInput {
  kind: "spec" | "code" | "edit" | "fix";
  provider: AiProviderId;
  /** Internal pin for the design revision approved before this run was queued. */
  approvedDesignRevision?: string;
  feedback?: string;
  instruction?: string;
  editTarget?: PreviewEditTarget;
  auto?: boolean;
  /** User-chosen budget/quality profile resolved authoritatively on the server. */
  qualityProfile?: BuildQualityProfileId;
  /** Server-stamped project complexity snapshot used for empirical advisor calibration. */
  advisorMeta?: WorkflowAdvisorMeta;
  /** Optional overrides scoped exclusively to this single workflow run. */
  runOverrides?: RunOverrides;
}
export function ownsAgentPath(role: "frontend" | "backend" | "debugger", path: string) {
  const backend = path.startsWith("server/") || path === "db/schema.sql";
  const frontend = path.startsWith("src/") || path.startsWith("public/") || path === "App.tsx";
  return role === "backend" ? backend : role === "frontend" ? frontend : backend || frontend;
}
export function mergeOwnedFiles(
  base: GeneratedFile[],
  next: GeneratedFile[],
  role: "frontend" | "backend" | "debugger",
) {
  const files = new Map(base.map((f) => [f.path, f]));
  for (const file of next) {
    if (!ownsAgentPath(role, file.path)) {
      throw new Error(`ایجنت ${role} اجازه تغییر ${file.path} را ندارد.`);
    }
    files.set(file.path, { path: file.path, content: file.content });
  }
  return [...files.values()];
}

/** Runtime-validated provider routing; model tier and key ownership remain enforced by the AI layer. */
export function roleProvider(role: AgentRole, fallback: AiProviderId): AiProviderId {
  const override = process.env[`AGENT_${role.toUpperCase()}_PROVIDER`];
  if (!override) return fallback;
  if (override !== "openai" && override !== "anthropic" && override !== "gemini")
    throw new Error(`Invalid provider for ${role}`);
  return override;
}
