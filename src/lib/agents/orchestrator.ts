import { approvedDesignJourneys } from "../design-flow";
import { z } from "zod";
import { generateStructured } from "../ai";
import { CompletionTruncatedError } from "../ai/errors";
import { salvageCompletedFilesFromTruncatedJson } from "../ai/json";
import { hasCapacityConstraint, isAdaptiveModelRoutingEnabled, isPremiumAdaptiveModelsEnabled } from "../ai/adaptive-routing";
import { SPEC_SYSTEM, specPrompt, codeOutputSchema, codeSystemPrompt } from "../ai/prompts";
import { imagesOf, textFilesOf } from "../attachments";
import { buildBusinessModulesBlueprint, businessModuleFiles } from "../business-modules";
import type { schema } from "../db";
import { HttpError } from "../http";
import { resolveDesignTokens } from "../design-presets";
import { buildTargetElementContract } from "../edit-target";
import { buildSitemapGraph } from "../sitemap";
import { appSpecSchema, type AppSpec } from "../spec";
import { getStarterKit, type StarterKitId } from "../starter-kits";
import { templateLockedPaths } from "../templates";
import { ALLOWED_LIBRARIES } from "../templates/libraries";
import type { GeneratedFile } from "../templates/types";
import type { TaskStore } from "../workflows/queue";
import { WorkflowYield } from "../workflows/yield";
import {
  architectureSchema,
  mergeOwnedFiles,
  ownsAgentPath,
  parseRunOverrides,
  roleProvider,
  type AgentRole,
  type AgentTaskInput,
  type CapacityProbe,
  type Verification,
} from "./contracts";
import {
  BACKEND_LOGIC_MAX_OUTPUT_TOKENS,
  BACKEND_SCHEMA_MAX_OUTPUT_TOKENS,
  ensureDeclaredTablesInSchema,
  validateArchitectureContract,
  validateBackendIntegrationStep,
  validateBackendLogicStep,
  validateBackendSchemaStep,
} from "./backend-stages";
import { isResilientRecoveryEnabled, isUserLimitOrHardStopError } from "../workflows/error-policy";
import { buildDeterministicFrontendFoundation } from "./frontend-foundation";
import { ROLE_PROMPTS } from "./prompts";
import {
  buildProjectSymbolManifest,
  checkTypeScriptSyntax,
  repairMissingFrontendClosingBrace,
  routeMatches,
  extractErrorSnippets,
  healAndVerifyProject,
  verifyWebBundle,
  type StaticVerificationResult,
} from "./verifier";

const CAPACITY_CONTRACT = `
For this enrollment project also return capacityProbe: {readPath,remainingPath,writePath,setup,contenders}.
Paths are concrete same-origin /api/ paths with no query or parameters (use an existing sample class ID).
remainingPath is an array of JSON keys (e.g. ["0","remaining"] for the first class); it must point to an integer.
Use only fresh synthetic identities. Set setup to [] if the seeded class already has one place left, or include up to five registration bodies to leave exactly one place.
contenders is an array of exactly two different valid registration bodies for that same class. The same POST endpoint serves setup and contenders.
Require a guarded atomic capacity claim and a registration insert in one PostgreSQL transaction (including rollback) and a database invariant against exceeding capacity.
Contract: contenders competing for the last place must yield exactly one HTTP 201 and one HTTP 409, and the same GET must then show zero remaining.
`;

export interface AgentContext {
  runId: string;
  userId: string;
  project: schema.Project;
  input: AgentTaskInput;
  store: TaskStore;
  signal: AbortSignal;
  existing?: { aiFiles: GeneratedFile[]; libraries: string[] };
  failureLog?: string;
  verify: (
    files: GeneratedFile[],
    template: schema.AppTemplate,
    needsBackend: boolean,
    signal: AbortSignal,
    journeys: z.infer<typeof architectureSchema>["journeys"],
    capacityProbe?: CapacityProbe,
  ) => Promise<Verification>;
}

export interface AgentResult {
  spec?: AppSpec;
  code?: {
    aiFiles: GeneratedFile[];
    libraries: string[];
    files: GeneratedFile[];
    warnings: string[];
    notes: string;
    model: string;
  };
}

export const MAX_REPAIR_ROUNDS = 2;
const MAX_RESILIENT_REPAIR_ROUNDS = 4;
const MAX_STAGE_VALIDATION_REPAIRS = 2;

export const ARCHITECTURE_MAX_OUTPUT_TOKENS = 10000;
export const FRONTEND_FOUNDATION_MAX_OUTPUT_TOKENS = 10000;
export const FRONTEND_SCREENS_MAX_OUTPUT_TOKENS = 16000;
export const FRONTEND_SINGLE_PASS_MAX_OUTPUT_TOKENS = 18000;

/**
 * Splits large fresh frontend builds into two independently checkpointed, resumable steps
 * (`frontend-foundation` -> `frontend`) so each gateway call stays well below the 28k-token
 * ceiling and timeout window without dropping any approved screen, feature, or module.
 */
export function shouldSplitFrontendGeneration(
  kind: AgentTaskInput["kind"],
  spec: AppSpec,
  remixBase: RemixBaseContext | null,
): boolean {
  if (kind !== "code" || remixBase) return false;
  return (
    spec.screens.length >= 3 ||
    spec.features.length >= 6 ||
    (spec.businessModules?.length ?? 0) >= 2
  );
}

export interface RemixBaseContext {
  starterKitId: StarterKitId;
  starterKitTitle: string;
  aiFiles: GeneratedFile[];
  libraries: string[];
  seededFromKit: boolean;
}

/**
 * Resolves Remix Mode when a project originates from a verified Real Starter Kit.
 * If no existing files were provided (e.g. a fresh "code" run after editing Stage 1 spec),
 * seeds the kit's verified files as the base so the Frontend specialist only personalizes
 * and adapts the kit instead of regenerating boilerplate from scratch.
 */
export function resolveRemixBase(
  template: schema.AppTemplate,
  spec: AppSpec,
  existing?: { aiFiles: GeneratedFile[]; libraries: string[] },
): RemixBaseContext | null {
  if (!spec.starterKitId || template === "expo") return null;
  const kit = getStarterKit(spec.starterKitId);
  if (!kit) return null;

  const hasExisting = Boolean(existing?.aiFiles?.length);
  const aiFiles = hasExisting
    ? existing!.aiFiles
    : kit.files.map((file) => ({ path: file.path, content: file.content }));
  const libraries = [
    ...new Set([...(existing?.libraries ?? []), ...kit.libraries]),
  ].filter((name) => Object.hasOwn(ALLOWED_LIBRARIES[template], name));

  return {
    starterKitId: kit.id,
    starterKitTitle: kit.title,
    aiFiles,
    libraries,
    seededFromKit: !hasExisting,
  };
}

/**
 * Builds a deterministic, zero-token design & engineering blueprint directly from
 * the user's approved Stage 1 specification (AppSpec) + text reference attachments.
 * Eliminates redundant LLM architect/designer calls and guarantees 100% fidelity to Stage 1.
 */
export function buildSpecBlueprint(project: schema.Project, spec: AppSpec) {
  const rtl = spec.language === "fa";
  const { preset, palette } = resolveDesignTokens(spec.designStyle, spec.primaryColor);
  const sitemap = buildSitemapGraph(spec, project.kind);
  const textAttachments = textFilesOf(project.attachments).map((file) => ({
    name: file.name,
    excerpt: file.text.slice(0, 3000),
  }));

  const businessModules = buildBusinessModulesBlueprint(
    spec.businessModules,
    project.template,
    spec.needsBackend,
  );

  return {
    productType: project.kind === "website" ? "responsive-website" : "android-app",
    template: project.template,
    brand: {
      name: spec.appName,
      primaryColor: palette.primary,
      language: spec.language,
      direction: rtl ? "rtl" : "ltr",
      font: rtl ? "Vazirmatn Variable (already bundled — do not fetch external fonts)" : "system-ui",
    },
    designSystem: {
      stylePreset: {
        id: preset.id,
        label: preset.enLabel,
        mode: preset.palette.mode,
        radius: preset.tokens.radius,
        shadow: preset.tokens.shadow,
        density: preset.tokens.density,
        buttonStyle: preset.tokens.buttonStyle,
        navigationStyle: preset.tokens.navigationStyle,
        guidance: preset.promptGuidance,
      },
      palette,
      layoutRules: [
        project.kind === "website"
          ? "Responsive website: sticky header navigation, clear hero/overview, clean card sections, responsive grid, mobile menu/tabs."
          : "Mobile-first Android app: touch-friendly 44px+ targets, clean top header, bottom tab bar or simple screen switcher, smooth forms.",
        preset.promptGuidance,
        "Every approved screen must be reachable and interactive with realistic starter data, empty/loading/error states, and zero dead buttons.",
        rtl
          ? "Full RTL layout with natural Persian copy, logical spacing (ms-/me-/ps-/pe-/text-start/text-end), and Jalali dates / Toman prices via src/lib/fa.ts."
          : "Clean LTR layout with crisp microcopy and accessible labels.",
      ],
      notes: spec.designNotes,
    },
    sitemap: {
      navigationPattern: sitemap.navigationPattern,
      entryNodeId: sitemap.entryNodeId,
      nodes: sitemap.nodes.map((node) => ({
        id: node.id,
        name: node.name,
        route: node.route,
        tier: node.tier,
      })),
      edges: sitemap.edges,
    },
    ...(spec.designFlow?.revision ? {
      approvedDesignFlow: spec.designFlow,
      designAcceptance: "Start at the first approved screen. Show each exact screen name as a visible semantic heading; each exact button label must navigate to the next listed screen as an accessible button.",
    } : {}),
    screens: spec.screens,
    features: spec.features,
    ...(spec.valueProposition ? { valueProposition: spec.valueProposition } : {}),
    ...(spec.userFlows?.length ? { userFlows: spec.userFlows } : {}),
    ...(spec.sampleContent?.length ? { sampleContent: spec.sampleContent } : {}),
    dataModel: spec.dataModel,
    needsBackend: spec.needsBackend,
    devicePermissions: spec.devicePermissions,
    ...(businessModules ? { businessModules } : {}),
    ...(textAttachments.length ? { referenceFiles: textAttachments } : {}),
  };
}

const ANTI_WIPEOUT_TRUNCATION_RE =
  /\/\/\s*\.\.\.\s*(?:rest of|existing|remaining|unchanged|other|more|previous|code omitted)|\/\*\s*\.\.\.\s*(?:rest of|existing|remaining|unchanged|code omitted)/i;

function buildTemplateExportsSummary(
  template: schema.AppTemplate,
  slug: string,
  spec: AppSpec,
): Record<string, string[]> {
  const base: Record<string, string[]> =
    template === "expo"
      ? {
          "src/lib/api.ts": ["API_AVAILABLE", "API_URL", "apiFetch"],
          "src/theme.ts": ["theme"],
        }
      : {
          "src/lib/fa.ts": [
            "JALALI_MONTHS",
            "WEEKDAYS_FA",
            "formatJalali",
            "formatNumber",
            "formatToman",
            "gregorianToJalali",
            "jalaliMonthLength",
            "jalaliToGregorian",
            "toEnDigits",
            "toFaDigits",
          ],
          "src/lib/storage.ts": ["loadJSON", "saveJSON"],
          "src/lib/api.ts": ["API_AVAILABLE", "API_URL", "apiFetch"],
        };
  if (spec.needsBackend) {
    base["server/base.ts"] = ["createApi"];
    base["server/db.ts"] = ["sql"];
  }
  const moduleManifest = buildProjectSymbolManifest(businessModuleFiles(template, slug, spec));
  return { ...base, ...moduleManifest };
}

function autoRetryDisabledForRun(runOverrides?: { disableAutoRetry?: boolean }): boolean {
  const envVal = (process.env.AI_DISABLE_AUTO_RETRY ?? "").trim().toLowerCase();
  return envVal === "1" || envVal === "true" || Boolean(runOverrides?.disableAutoRetry);
}

function summarizeVerification(result: StaticVerificationResult, notesFromModel: string): string {
  const passed = result.verification.checks.filter((c) => c.status === "passed").length;
  const total = result.verification.checks.filter((c) => c.status !== "skipped").length;
  const autoFixText =
    result.autoFixes.length > 0
      ? ` (${result.autoFixes.length.toLocaleString("fa-IR")} بهینه‌سازی خودکار اعمال شد)`
      : "";
  if (notesFromModel.trim()) {
    return `${notesFromModel.trim()} — ${passed.toLocaleString("fa-IR")} از ${total.toLocaleString("fa-IR")} بررسی فنی با موفقیت تأیید شد${autoFixText}.`;
  }
  return `کد پروژه بر اساس نقشهٔ تأییدشده ساخته شد و ${passed.toLocaleString("fa-IR")} از ${total.toLocaleString("fa-IR")} بررسی فنی (TypeScript، ایمپورت‌ها، بسته‌بندی و پکیج‌ها) با موفقیت تأیید شد${autoFixText}.`;
}

/**
 * Lean Spec-Driven Compiler-Verified Agent Engine:
 * - Stage 1 ("spec"): Generates structured AppSpec from idea + attachments.
 * - Stage 2 ("code" / "edit"):
 *     * Offline apps/websites (needsBackend=false): Deterministic Spec Blueprint -> 1 Frontend Builder call -> Auto-Heal & In-Process TS Compiler Verification -> Surgical Debugger only if compiler finds real errors.
 *     * Full-stack apps/websites (needsBackend=true): Compact API/DB Contract Architect -> Parallel Frontend + Backend Builders -> Auto-Heal & In-Process TS Compiler + API Alignment Verification -> Surgical Debugger only if compiler finds real errors.
 * - Repair ("fix"): Direct Surgical Debugger -> Auto-Heal & In-Process TS Compiler Verification.
 */
// Planning walks the same prompts/checkpoint keys as execution. If a parent
// misses, descendants with unknown inputs cannot be credited as reusable.
class MissingBaseCall extends Error {
  constructor(readonly remaining = 1) { super("Base call not replayable"); }
}
class BasePlanComplete extends Error {}

export async function runAgents(ctx: AgentContext): Promise<AgentResult> {
  const maxCalls = parseRunOverrides(ctx.input.runOverrides)?.maxGatewayCalls;
  if (isAdaptiveModelRoutingEnabled() && maxCalls !== undefined) {
    if (!ctx.store.replay || !ctx.store.usedGatewayCalls) {
      throw new Error("پیش‌بررسی سقف تماس برای این اجرا در دسترس نیست.");
    }
    let required = 0;
    try {
      await executeAgents(ctx, true);
    } catch (error) {
      if (error instanceof MissingBaseCall) required = error.remaining;
      else if (!(error instanceof BasePlanComplete)) throw error;
    }
    const used = await ctx.store.usedGatewayCalls();
    if (!Number.isSafeInteger(used) || used < 0) throw new Error("تعداد تماس‌های قبلی قابل تأیید نیست.");
    const remaining = Math.max(0, maxCalls - used);
    if (required > remaining) {
      throw new HttpError(429, `برای ادامهٔ این اجرا ${required.toLocaleString("fa-IR")} تماس پایه لازم است؛ ${remaining.toLocaleString("fa-IR")} تماس از سقف باقی مانده است.`);
    }
  }
  return executeAgents(ctx, false);
}

async function executeAgents(ctx: AgentContext, planning: boolean): Promise<AgentResult> {
  const { project, input, store } = ctx;
  const runOverrides = parseRunOverrides(input.runOverrides);
  const stagedBackend = isAdaptiveModelRoutingEnabled();
  let architectureData: z.infer<typeof architectureSchema> | null = null;

  async function call<T>(
    key: string,
    role: AgentRole,
    output: z.ZodType<T>,
    prompt: string,
    maxOutputTokens: number,
    system?: string,
    images?: { mime: string; data: string }[],
    validate?: (res: { data: T; model: string }) => { data: T; model: string },
    canReplay?: (res: { data: unknown; model: string }) => boolean,
    onValidationFallback?: (generated: { data: T; model: string }, error: Error) => { data: T; model: string } | null,
  ) {
    const provider = roleProvider(role, input.provider);
    const stepInput = { provider, prompt, system, images, schemaVersion: 2 };
    if (planning) {
      const checkpoint = await store.replay!<{ data: unknown; model: string }>(key, stepInput, canReplay);
      if (!checkpoint.hit) throw new MissingBaseCall();
      return { ...checkpoint.output, data: output.parse(checkpoint.output.data) };
    }
    const runStructured = (stepPrompt: string) =>
      generateStructured({
        userId: ctx.userId,
        projectId: project.id,
        runId: ctx.runId,
        role,
        provider,
        purpose: input.kind,
        system: system ?? ROLE_PROMPTS[role],
        prompt: stepPrompt,
        schema: output,
        maxOutputTokens,
        images,
        signal: ctx.signal,
        qualityProfile: input.qualityProfile,
        runOverrides,
        workload: {
          step: key,
          role,
          promptBytes: Buffer.byteLength(stepPrompt),
          screens: project.spec?.screens.length ?? 0,
          features: project.spec?.features ?? [],
          entities: project.spec?.dataModel?.length ?? 0,
          modules: project.spec?.businessModules?.length ?? 0,
          needsBackend: Boolean(project.spec?.needsBackend),
          writeRoutes: architectureData?.api.filter(({ method }) => method !== "GET").length ?? 0,
          tables: architectureData?.tables?.length ?? 0,
          hasImages: Boolean(images?.length),
        },
      });
    const allowValidationRepair =
      isResilientRecoveryEnabled() &&
      !autoRetryDisabledForRun(runOverrides) &&
      runOverrides?.maxGatewayCalls === undefined;
    const result = await store.step(key, role, stepInput, async () => {
      let generated = await runStructured(prompt);
      if (!validate) return generated;
      let repairAttempt = 0;
      for (;;) {
        try {
          return validate(generated);
        } catch (error) {
          if (ctx.signal.aborted || isUserLimitOrHardStopError(error) || !allowValidationRepair) {
            throw error;
          }
          const err = error instanceof Error ? error : new Error(String(error));
          if (repairAttempt < MAX_STAGE_VALIDATION_REPAIRS) {
            repairAttempt++;
            const repairPrompt = `${prompt}\n\nVALIDATION REPAIR REQUIRED (attempt ${repairAttempt}): Your previous output failed stage validation with:\n${err.message}\nFix this exact issue while keeping all other requirements intact and return the complete valid JSON output.`;
            generated = await runStructured(repairPrompt);
            continue;
          }
          if (onValidationFallback) {
            const rescued = onValidationFallback(generated, err);
            if (rescued) return rescued;
          }
          throw error;
        }
      }
    }, canReplay);
    // Normalize replayed PostgreSQL jsonb outputs back through the Zod schema so
    // downstream JSON.stringify prompts keep identical key order and input_hash on Resume.
    return { ...result, data: output.parse(result.data) };
  }

  // ---------------------------------------------------------------- Stage 1: Requirements
  if (input.kind === "spec") {
    const result = await call(
      "requirements",
      "architect",
      appSpecSchema,
      specPrompt(
        project.idea,
        {
          kind: project.kind,
          backend: project.kind === "app" ? project.needsCloud : null,
        },
        input.feedback,
        project.spec ?? undefined,
        project.attachments,
      ),
      8000,
      `${ROLE_PROMPTS.architect}\nFor this requirements task use the following output schema instead:\n${SPEC_SYSTEM}`,
      imagesOf(project.attachments),
    );
    if (project.kind === "app") result.data.needsBackend = project.needsCloud;
    // Only the user's approval endpoint can create an approved flow.
    delete result.data.designFlow;
    return { spec: result.data };
  }

  // ---------------------------------------------------------------- Stage 2: Code / Edit / Fix
  if (!project.spec || !project.specApprovedAt) {
    throw new Error("نیازمندی‌های تأییدشده پیدا نشد.");
  }

  const spec = project.spec;
  const requireCapacityProbe = stagedBackend && input.kind === "code" && project.template === "web" && spec.needsBackend &&
    /^(1|true)$/i.test(process.env.AI_CAPACITY_ACCEPTANCE?.trim() ?? "") &&
    hasCapacityConstraint([spec.appName, spec.summary, ...spec.features]);
  const blueprint = buildSpecBlueprint(project, spec);
  const designJourneys = approvedDesignJourneys(spec);
  const codingRules = codeSystemPrompt(project.template, spec.needsBackend);

  const remixBase = resolveRemixBase(project.template, spec, ctx.existing);
  let aiFiles = remixBase ? remixBase.aiFiles : (ctx.existing?.aiFiles ?? []);
  let libraries = (remixBase ? remixBase.libraries : (ctx.existing?.libraries ?? [])).filter((name) =>
    Object.hasOwn(ALLOWED_LIBRARIES[project.template], name),
  );
  const splitFrontend = shouldSplitFrontendGeneration(input.kind, spec, remixBase);
  const usesModelFoundation = splitFrontend && project.template === "expo";
  let model = "";
  let modelNotes = "";
  const ignoredChanges = new Set<string>();
  let readOnlyPaths = templateLockedPaths(project.template, project.slug, spec, libraries);

  function filterOwnedFiles(
    files: GeneratedFile[],
    role: "frontend" | "backend" | "debugger",
    recordIgnored: boolean,
  ): GeneratedFile[] {
    const accepted = files.filter((rawFile) => {
      const normalizedPath = rawFile.path.trim().replace(/^\.\/+/, "");
      // Allow rescuing misplaced root App.tsx -> src/App.tsx on web/capacitor
      const targetPath =
        role !== "backend" &&
        project.template !== "expo" &&
        normalizedPath === "App.tsx" &&
        !files.some((f) => f.path.trim().replace(/^\.\/+/, "") === "src/App.tsx")
          ? "src/App.tsx"
          : normalizedPath;
      if (ownsAgentPath(role, targetPath) && !readOnlyPaths.includes(targetPath)) {
        return true;
      }
      if (recordIgnored) {
        ignoredChanges.add(`${role}: تغییر غیرمجاز ${rawFile.path} اعمال نشد.`);
      }
      return false;
    });
    return accepted.map((file) => {
      const normalizedPath = file.path.trim().replace(/^\.\/+/, "");
      const targetPath =
        role !== "backend" &&
        project.template !== "expo" &&
        normalizedPath === "App.tsx" &&
        !accepted.some((f) => f.path.trim().replace(/^\.\/+/, "") === "src/App.tsx")
          ? "src/App.tsx"
          : normalizedPath;
      return { path: targetPath, content: file.content };
    });
  }

  function applyChanges(files: GeneratedFile[], role: "frontend" | "backend" | "debugger") {
    const prevByPath = new Map(aiFiles.map((f) => [f.path, f]));
    const normalizedAccepted = filterOwnedFiles(files, role, true).filter((file) => {
      // Anti-wipeout guard: never let an edit or repair silently replace a large working file with a truncated stub.
      const prev = prevByPath.get(file.path);
      if (
        prev &&
        (input.kind === "edit" || role === "debugger") &&
        prev.content.split("\n").length >= 60 &&
        file.content.split("\n").length < 15 &&
        ANTI_WIPEOUT_TRUNCATION_RE.test(file.content)
      ) {
        ignoredChanges.add(`${role}: بازنویسی ناقص و خلاصه‌شده برای ${file.path} نادیده گرفته شد تا کد سالم حفظ شود.`);
        return false;
      }
      return true;
    });
    aiFiles = mergeOwnedFiles(aiFiles, normalizedAccepted, role);
  }

  if (input.kind === "fix" && aiFiles.length > 0) {
    // Direct surgical repair without re-architecting
    const result = await call(
      "initial-fix",
      "debugger",
      codeOutputSchema,
      JSON.stringify({
        spec,
        blueprint,
        template: project.template,
        instruction: input.instruction,
        readOnlyPaths,
        files: aiFiles,
        failureLog: ctx.failureLog,
      }),
      24000,
      `${codingRules}\n${ROLE_PROMPTS.debugger}`,
    );
    applyChanges(result.data.files, "debugger");
    libraries = [...new Set([...libraries, ...result.data.libraries])].filter((name) =>
      Object.hasOwn(ALLOWED_LIBRARIES[project.template], name),
    );
    model = result.model;
    modelNotes = result.data.notes;
  } else {
    const existingSummary = aiFiles.length
      ? {
          existingPaths: aiFiles.map((file) => file.path),
          existingBackend: aiFiles
            .filter((file) => file.path.startsWith("server/") || file.path === "db/schema.sql")
            .map((file) => ({ path: file.path, content: file.content.slice(0, 12000) })),
        }
      : undefined;

    // Only invoke the compact API/DB Contract Architect when the project actually needs a backend.
    // Offline apps/websites already have a complete, user-approved AppSpec + deterministic blueprint!
    if (spec.needsBackend) {
      const archContext = JSON.stringify({
        spec,
        template: project.template,
        instruction: input.instruction,
        ...(existingSummary ?? {}),
      });
      const architecture = await call(
        "architecture",
        "architect",
        architectureSchema,
        archContext,
        ARCHITECTURE_MAX_OUTPUT_TOKENS,
        requireCapacityProbe ? ROLE_PROMPTS.architect + CAPACITY_CONTRACT : undefined,
        undefined,
        stagedBackend
          ? (res) => ({ ...res, data: validateArchitectureContract(res.data, spec.needsBackend) })
          : undefined,
      ).catch((error: unknown) => {
        if (error instanceof MissingBaseCall) {
          // No exact descendant input until the architecture exists. In an
          // edit the new architecture may choose to keep the backend, but an
          // unconfirmed skip must not authorize calls we cannot finish.
          throw new MissingBaseCall(input.kind === "fix" ? 2 : 4 + Number(usesModelFoundation));
        }
        throw error;
      });
      architectureData = architecture.data;
    }

    const sharedContract = {
      spec,
      blueprint,
      ...(architectureData ? { architecture: architectureData } : {}),
      ...(remixBase
        ? {
            remix: {
              starterKitId: remixBase.starterKitId,
              starterKitTitle: remixBase.starterKitTitle,
              strategy:
                "REMIX MODE: A verified, compiling starter kit is provided in existingFiles. Personalize branding, copy, sample data, designStyle tokens, primaryColor, screens, and requested features directly on top of these files instead of rewriting from scratch. Return ONLY the modified or newly added files with their full updated content.",
            },
          }
        : {}),
      ...(input.editTarget ? { targetElement: buildTargetElementContract(input.editTarget) } : {}),
      instruction: input.instruction,
      readOnlyPaths,
    };

    if (input.kind === "fix") {
      const result = await call(
        "initial-fix",
        "debugger",
        codeOutputSchema,
        JSON.stringify({ ...sharedContract, files: aiFiles, failureLog: ctx.failureLog }),
        24000,
        `${codingRules}\n${ROLE_PROMPTS.debugger}`,
      );
      applyChanges(result.data.files, "debugger");
      libraries = [...new Set([...libraries, ...result.data.libraries])].filter((name) =>
        Object.hasOwn(ALLOWED_LIBRARIES[project.template], name),
      );
      model = result.model;
      modelNotes = result.data.notes;
    } else {
      const hasExistingBackend =
        aiFiles.some((file) => file.path === "server/app.ts") &&
        aiFiles.some((file) => file.path === "db/schema.sql");
      const runBackend =
        spec.needsBackend &&
        !(input.kind === "edit" && hasExistingBackend && architectureData?.touchBackend === false);

      const existingFrontendFiles = aiFiles.filter(
        (f) => !f.path.startsWith("server/") && !f.path.startsWith("db/"),
      );
      const frontendBaseSystem = `${codeSystemPrompt(project.template, spec.needsBackend, "frontend")}\n${ROLE_PROMPTS.frontend}`;
      const entryFilePath = project.template === "expo" ? "App.tsx" : "src/App.tsx";

      type FrontendOutput = { data: z.infer<typeof codeOutputSchema>; model: string };
      const frontendSyntaxIssues = (data: FrontendOutput["data"]) =>
        filterOwnedFiles(data.files, "frontend", false)
          .filter(({ path }) => /\.[cm]?[jt]sx?$/i.test(path))
          .flatMap(({ path, content }) => checkTypeScriptSyntax(path, content, true));
      const validateFrontend = stagedBackend ? (result: FrontendOutput) => {
        if (frontendSyntaxIssues(result.data).length === 0) return result;
        const data = { ...result.data, files: result.data.files.map(repairMissingFrontendClosingBrace) };
        const first = frontendSyntaxIssues(data)[0];
        if (first) throw new Error(`اعتبارسنجی فرانت‌اند ناموفق بود: ${first.file}:${first.line ?? 1} — ${first.message}`);
        return { ...result, data };
      } : undefined;
      // Under resilient recovery, defer unresolved frontend syntax issues to Stage 3 Surgical Debugger
      // instead of discarding the entire generated frontend batch.
      const fallbackFrontendValidation = stagedBackend
        ? (generated: FrontendOutput) => {
            const repairedFiles = generated.data.files.map(repairMissingFrontendClosingBrace);
            return {
              ...generated,
              data: {
                ...generated.data,
                files: repairedFiles,
                notes: `${generated.data.notes ? `${generated.data.notes} — ` : ""}ارجاع خطای نحوی باقی‌مانده به مرحلهٔ اصلاح خودکار.`,
              },
            };
          }
        : undefined;
      // Preserve valid old checkpoints and use the same test for planning and execution.
      const canReplayFrontend = stagedBackend ? (result: { data: unknown; model: string }) => {
        const parsed = codeOutputSchema.safeParse(result?.data);
        return parsed.success && frontendSyntaxIssues(parsed.data).length === 0;
      } : undefined;

      const frontendScreensMaxTokens =
        isPremiumAdaptiveModelsEnabled() && runOverrides?.runHardCapToman === undefined
          ? 24000
          : FRONTEND_SCREENS_MAX_OUTPUT_TOKENS;
      const runFrontend = async () => {
        const templateExports = buildTemplateExportsSummary(project.template, project.slug, spec);

        const callFrontendWithTruncationSalvage = async (
          baseFiles: GeneratedFile[],
          promptPayload: Record<string, unknown>,
          maxTokens: number,
          systemPrompt: string,
        ) => {
          try {
            const out = await call(
              "frontend",
              "frontend",
              codeOutputSchema,
              JSON.stringify(promptPayload),
              maxTokens,
              systemPrompt,
              undefined,
              validateFrontend,
              canReplayFrontend,
              fallbackFrontendValidation,
            );
            return {
              files: out.data.files,
              libraries: out.data.libraries,
              notes: out.data.notes,
              model: out.model,
            };
          } catch (error) {
            if (!(error instanceof CompletionTruncatedError) || autoRetryDisabledForRun(runOverrides)) {
              throw error;
            }
            const salvaged = salvageCompletedFilesFromTruncatedJson(error.completion.text);
            const validSalvaged = filterOwnedFiles(salvaged.files, "frontend", false);
            if (validSalvaged.length === 0) throw error;

            const mergedSoFar = mergeOwnedFiles(baseFiles, validSalvaged, "frontend");
            const hasEntry = mergedSoFar.some((f) => f.path === entryFilePath);
            if (hasEntry && !salvaged.truncatedPath) {
              const result = {
                data: {
                  files: validSalvaged,
                  libraries: salvaged.libraries,
                  notes: "فایل‌های کامل‌شده پس از محدودیت طول خروجی بازیابی شدند.",
                },
                model: error.completion.model,
              };
              const checked = validateFrontend ? validateFrontend(result) : result;
              return { ...checked.data, model: checked.model };
            }

            const continued = await call(
              "frontend-continue",
              "frontend",
              codeOutputSchema,
              JSON.stringify({
                ...sharedContract,
                availableExports: { ...templateExports, ...buildProjectSymbolManifest(mergedSoFar) },
                continuation: {
                  completedPaths: validSalvaged.map((f) => f.path),
                  truncatedPath: salvaged.truncatedPath ?? entryFilePath,
                  goal: `The previous response reached its output limit after completing [${validSalvaged.map((f) => f.path).join(", ")}]. Do NOT repeat those completed files. Output ONLY the remaining unfinished files (starting with ${salvaged.truncatedPath ?? entryFilePath}) and ensure ${entryFilePath} with export default is included and imports strictly from availableExports.`,
                },
              }),
              frontendScreensMaxTokens,
              `${frontendBaseSystem}\nCONTINUATION PASS: Already-completed files are saved and listed in completedPaths + availableExports. Output ONLY the remaining unfinished files and ${entryFilePath}.`,
              undefined,
              validateFrontend,
              canReplayFrontend,
              fallbackFrontendValidation,
            );

            return {
              files: [...validSalvaged, ...continued.data.files],
              libraries: [...salvaged.libraries, ...continued.data.libraries],
              notes: continued.data.notes || "بخش‌های باقی‌ماندهٔ رابط کاربری تکمیل شد.",
              model: continued.model,
            };
          }
        };

        if (!splitFrontend) {
          const single = await callFrontendWithTruncationSalvage(
            existingFrontendFiles,
            {
              ...sharedContract,
              availableExports: { ...templateExports, ...buildProjectSymbolManifest(existingFrontendFiles) },
              existingFiles: existingFrontendFiles,
            },
            FRONTEND_SINGLE_PASS_MAX_OUTPUT_TOKENS,
            frontendBaseSystem,
          );
          return {
            fileBatches: [single.files],
            libraries: single.libraries,
            notes: single.notes,
            model: single.model,
          };
        }

        const foundationInput = {
          mode: "deterministic-foundation-v1",
          template: project.template,
          kind: project.kind,
          slug: project.slug,
          spec,
        };
        const buildFoundation = async () => ({
          model: "deterministic-foundation",
          data: buildDeterministicFrontendFoundation(project, spec),
        });
        async function previewFoundation() {
          const saved = await store.replay!<Awaited<ReturnType<typeof buildFoundation>>>("frontend-foundation", foundationInput);
          return saved.hit ? saved.output : buildFoundation();
        }
        const foundation =
          project.template !== "expo"
            ? await (planning
                ? previewFoundation()
                : store.step("frontend-foundation", "frontend", foundationInput, buildFoundation))
            : await call(
                "frontend-foundation",
                "frontend",
                codeOutputSchema,
                JSON.stringify({
                  ...sharedContract,
                  availableExports: { ...templateExports, ...buildProjectSymbolManifest(existingFrontendFiles) },
                  frontendPhase: {
                    phase: "foundation",
                    goal: "Build ONLY the compact shared foundation under src/: types (src/types.ts), concise domain-authentic starter seed & state/storage/API helpers (src/data/seed.ts with 3-4 items per entity), and responsive navigation shell/shared UI primitives (src/components/Layout.tsx). Do NOT write full screen bodies or the final entry App file yet.",
                  },
                  existingFiles: existingFrontendFiles,
                }),
                FRONTEND_FOUNDATION_MAX_OUTPUT_TOKENS,
                `${frontendBaseSystem}\nPHASE 1 OF 2 (FOUNDATION ONLY): Ignore the ${entryFilePath} entry-file requirement for this step only — Phase 2 will output ${entryFilePath} and every approved screen. Keep exports clean, strictly typed, and compact (well under ${FRONTEND_FOUNDATION_MAX_OUTPUT_TOKENS} tokens).`,
                undefined,
                validateFrontend,
                canReplayFrontend,
              ).catch((error: unknown) => {
                if (error instanceof MissingBaseCall) throw new MissingBaseCall(2);
                throw error;
              });

        const acceptedFoundation = filterOwnedFiles(foundation.data.files, "frontend", false);
        const foundationFiles = mergeOwnedFiles(existingFrontendFiles, acceptedFoundation, "frontend");

        const screens = await callFrontendWithTruncationSalvage(
          foundationFiles,
          {
            ...sharedContract,
            availableExports: { ...templateExports, ...buildProjectSymbolManifest(foundationFiles) },
            frontendPhase: {
              phase: "screens-and-entry",
              foundationSource: project.template !== "expo" ? "deterministic-template" : "model",
              foundationPaths: foundationFiles.map((f) => f.path),
              goal: `The shared foundation (${foundationFiles.map((f) => f.path).join(", ")}) is already pre-generated and strictly typed in existingFiles. Implement ONLY the domain screens, interactive components, pre-installed business module wiring (preinstalledClientModules), and the complete entry file (${entryFilePath} with export default), importing directly from existingFiles and availableExports. Do NOT repeat unchanged foundation files.`,
            },
            existingFiles: foundationFiles,
          },
          frontendScreensMaxTokens,
          `${frontendBaseSystem}\nPHASE 2 OF 2 (SCREENS & ENTRY): Reuse the pre-built foundation files in existingFiles (types, seed data, storage helpers, Layout, StatCard, EmptyState) without repeating unchanged files. Implement 100% of approved screens, features, and business modules concisely so the complete JSON fits comfortably under ${frontendScreensMaxTokens} tokens.`,
        );

        return {
          fileBatches: [foundation.data.files, screens.files],
          libraries: [...foundation.data.libraries, ...screens.libraries],
          notes: screens.notes || foundation.data.notes,
          model: screens.model,
        };
      };

      const backendBaseSystem = `${codeSystemPrompt(project.template, spec.needsBackend, "backend")}\n${ROLE_PROMPTS.backend}`;
      const existingBackendFiles = aiFiles.filter((f) => f.path.startsWith("server/") || f.path.startsWith("db/"));

      const runBackendSteps = async () => {
        if (!runBackend) return null;

        if (!stagedBackend) {
          const res = await call(
            "backend",
            "backend",
            codeOutputSchema,
            JSON.stringify({
              ...sharedContract,
              existingFiles: existingBackendFiles,
            }),
            16000,
            backendBaseSystem,
          );
          return {
            fileBatches: [res.data.files],
            libraries: res.data.libraries,
            notes: res.data.notes,
            model: res.model,
          };
        }

        // Dependent, validated, checkpointed backend sub-steps behind AI_ADAPTIVE_MODEL_ROUTING=1:
        // 1) architecture (already checkpointed above) -> 2) backend-schema -> 3) backend-logic -> 4) backend-integration
        const existingSchemaFiles = existingBackendFiles.filter((f) => f.path === "db/schema.sql");
        const schemaStep = await call(
          "backend-schema",
          "backend",
          codeOutputSchema,
          JSON.stringify({
            ...sharedContract,
            backendPhase: {
              phase: "schema",
              goal: "Generate ONLY db/schema.sql with idempotent PostgreSQL DDL (CREATE TABLE IF NOT EXISTS, constraints, indexes, and minimal seed data) implementing every table in architecture.tables (use snake_case or the exact table names from architecture.tables). Do NOT output server/*.ts or frontend files.",
            },
            existingFiles: existingSchemaFiles,
          }),
          BACKEND_SCHEMA_MAX_OUTPUT_TOKENS,
          `${backendBaseSystem}\nBACKEND STAGE 1 OF 2 (DATA & SCHEMA ONLY): Output ONLY db/schema.sql with valid, idempotent PostgreSQL DDL implementing every table in architecture.tables. Do NOT output server/app.ts or frontend files yet.`,
          undefined,
          (res) => ({ ...res, data: validateBackendSchemaStep(res.data, architectureData) }),
          undefined,
          (generated) => {
            const schemaFile = generated.data.files.find((f) => f.path.trim().replace(/^\.\/+/, "") === "db/schema.sql");
            if (!schemaFile) return null;
            const { sql: synthesizedSql, synthesizedTables } = ensureDeclaredTablesInSchema(
              schemaFile.content,
              architectureData,
            );
            if (synthesizedTables.length === 0) return null;
            const updatedData = {
              ...generated.data,
              files: generated.data.files.map((f) =>
                f.path.trim().replace(/^\.\/+/, "") === "db/schema.sql"
                  ? { path: "db/schema.sql", content: synthesizedSql }
                  : f,
              ),
              notes: `${generated.data.notes ? `${generated.data.notes} — ` : ""}جدول‌های تکمیلی (${synthesizedTables.join(", ")}) به‌صورت خودکار افزوده شدند.`,
            };
            return { ...generated, data: validateBackendSchemaStep(updatedData, architectureData) };
          },
        ).catch((error: unknown) => {
          if (error instanceof MissingBaseCall) throw new MissingBaseCall(2);
          throw error;
        });

        const validatedSchemaFile = schemaStep.data.files.find((f) => f.path === "db/schema.sql")!;
        const existingServerFiles = existingBackendFiles.filter((f) => f.path.startsWith("server/"));
        const logicStep = await call(
          "backend-logic",
          "backend",
          codeOutputSchema,
          JSON.stringify({
            ...sharedContract,
            backendPhase: {
              phase: "logic",
              validatedSchemaPath: validatedSchemaFile.path,
              validatedSchemaSql: validatedSchemaFile.content,
              goal: "db/schema.sql is already validated and checkpointed. Generate ONLY server/app.ts (exporting `export const app = createApi()`) and optional server/*.ts helpers implementing every route and exact JSON response shape in architecture.api against validatedSchemaSql. Do NOT repeat db/schema.sql.",
            },
            existingFiles: [...existingServerFiles, validatedSchemaFile],
          }),
          BACKEND_LOGIC_MAX_OUTPUT_TOKENS,
          `${backendBaseSystem}\nBACKEND STAGE 2 OF 2 (SERVER LOGIC ONLY): db/schema.sql is already validated in backendPhase.validatedSchemaSql. Output ONLY server/app.ts (with \`export const app = createApi()\`) and optional server/*.ts helpers implementing every route and exact JSON request/response shape from architecture.api. Do NOT repeat db/schema.sql.`,
          undefined,
          (res) => ({
            ...res,
            data: validateBackendLogicStep(res.data, {
              template: project.template,
              architecture: architectureData,
              readOnlyPaths,
            }),
          }),
        );

        return {
          fileBatches: [schemaStep.data.files, logicStep.data.files],
          libraries: [...schemaStep.data.libraries, ...logicStep.data.libraries],
          notes: logicStep.data.notes || schemaStep.data.notes,
          model: logicStep.model,
        };
      };

      // Run frontend and (when needed) backend specialists in parallel with strict path ownership.
      // Promise.allSettled ensures both settle cleanly before propagating any error.
      const results = await Promise.allSettled([runFrontend(), runBackendSteps()]);
      if (planning) {
        let missing = 0;
        for (const result of results) {
          if (result.status === "fulfilled") continue;
          if (!(result.reason instanceof MissingBaseCall)) throw result.reason;
          missing += result.reason.remaining;
        }
        if (missing > 0) throw new MissingBaseCall(missing);
        throw new BasePlanComplete();
      }

      for (let i = 0; i < results.length; i++) {
        const res = results[i]!;
        if (res.status === "rejected") throw res.reason;
        if (res.value) {
          const role = i === 0 ? "frontend" : "backend";
          for (const batch of res.value.fileBatches) {
            applyChanges(batch, role);
          }
          libraries = [...new Set([...libraries, ...res.value.libraries])].filter((name) =>
            Object.hasOwn(ALLOWED_LIBRARIES[project.template], name),
          );
          model = res.value.model;
          if (res.value.notes) modelNotes = res.value.notes;
        }
      }

      if (stagedBackend && runBackend && !isResilientRecoveryEnabled()) {
        const lockedSet = new Set(templateLockedPaths(project.template, project.slug, spec, libraries));
        await store.step(
          "backend-integration",
          "reviewer",
          {
            schemaVersion: 2,
            architecture: architectureData,
            libraries,
            files: aiFiles.map(({ path, content }) => ({ path, content })),
          },
          async () => {
            const { checkpoint } = validateBackendIntegrationStep({
              template: project.template,
              slug: project.slug,
              spec,
              architecture: architectureData,
              aiFiles,
              libraries,
              lockedPaths: lockedSet,
            });
            return checkpoint;
          },
        );
      }
    }
  }

  if (planning) throw new BasePlanComplete();

  // ---------------------------------------------------------------- Stage 3: Deterministic Auto-Heal + TS Compiler Verification + Surgical Self-Healing
  const shared = {
    spec,
    blueprint,
    ...(architectureData ? { architecture: architectureData } : {}),
    instruction: input.instruction,
  };
  const maxRepairRounds = isResilientRecoveryEnabled() ? MAX_RESILIENT_REPAIR_ROUNDS : MAX_REPAIR_ROUNDS;

  for (let round = 0; round <= maxRepairRounds; round++) {
    ctx.signal.throwIfAborted();
    let checkResult: StaticVerificationResult;
    try {
      const lockedSet = new Set(templateLockedPaths(project.template, project.slug, spec, libraries));
      checkResult = healAndVerifyProject({
        template: project.template,
        slug: project.slug,
        spec,
        aiFiles,
        libraries,
        lockedPaths: lockedSet,
        checkResponseContracts: stagedBackend,
      });
    } catch (error) {
      if (error instanceof WorkflowYield) throw error;
      const detail = error instanceof Error ? error.message : String(error);
      checkResult = {
        verification: {
          status: "failed",
          checks: [{ name: "render", status: "failed", detail }],
          log: detail,
          screenshots: [],
        },
        issues: [
          {
            severity: "blocking",
            category: "entry",
            file: project.template === "expo" ? "App.tsx" : "src/App.tsx",
            message: detail,
            fix: `Resolve project rendering error: ${detail}`,
          },
        ],
        autoFixes: [],
        aiFiles,
        libraries,
      };
    }

    aiFiles = checkResult.aiFiles;
    libraries = checkResult.libraries;
    if (checkResult.rendered) {
      const editable = new Set(aiFiles.map((file) => file.path));
      readOnlyPaths = checkResult.rendered.files.filter((file) => !editable.has(file.path)).map((file) => file.path);
    }

    // Real in-memory esbuild + Tailwind v4 bundle smoke check for Web & Capacitor projects
    // so every delivered generation is guaranteed to bundle cleanly in Live Preview & 1-Click Publish.
    if (checkResult.verification.status === "passed" && checkResult.rendered && project.template !== "expo") {
      const bundleResult = await verifyWebBundle({
        files: checkResult.rendered.files,
        spec,
        template: project.template,
        slug: project.slug,
      });
      checkResult.verification.checks.push(bundleResult.check);
      if (bundleResult.issues.length > 0) {
        checkResult.issues.push(...bundleResult.issues);
        checkResult.verification.status = "failed";
        checkResult.verification.log = [
          checkResult.verification.log,
          ...bundleResult.issues.map((i) => `[blocking] ${i.file}${i.line ? `:${i.line}` : ""} — ${i.message}`),
        ]
          .filter(Boolean)
          .join("\n");
      }
    }

    if (designJourneys.length && checkResult.verification.status === "passed" && checkResult.rendered) {
      const result = project.template === "expo" ? undefined : await ctx.verify(
        checkResult.rendered.files, project.template, spec.needsBackend, ctx.signal, designJourneys,
      );
      const status = result?.status === "passed" || result?.status === "failed" ? result.status : "skipped";
      const detail = status === "passed" ? "Approved navigation flow passed in the browser."
        : status === "failed" ? result!.checks.filter(check => check.status === "failed").map(check => check.detail).join("\n").slice(0, 1000)
        : "Browser verification unavailable. Walk through the approved design in the preview.";
      checkResult.verification.checks.push({ name: "approved-design-flow", status, detail });
      if (status === "failed") {
        checkResult.verification.status = "failed";
        checkResult.issues.push({
          severity: "blocking", category: "entry", file: "src/App.tsx",
          message: detail || "The approved design flow failed in the browser.",
          fix: "Implement the approved screen titles and button navigation exactly as specified.",
        });
      }
    }

    let passed = checkResult.verification.status === "passed" && Boolean(checkResult.rendered);
    if (
      passed &&
      isResilientRecoveryEnabled() &&
      stagedBackend &&
      spec.needsBackend &&
      input.kind !== "fix" &&
      aiFiles.some((file) => file.path === "server/app.ts")
    ) {
      try {
        const lockedSet = new Set(templateLockedPaths(project.template, project.slug, spec, libraries));
        await store.step(
          "backend-integration",
          "reviewer",
          {
            schemaVersion: 2,
            architecture: architectureData,
            libraries,
            files: aiFiles.map(({ path, content }) => ({ path, content })),
          },
          async () => {
            const { checkpoint } = validateBackendIntegrationStep({
              template: project.template,
              slug: project.slug,
              spec,
              architecture: architectureData,
              aiFiles,
              libraries,
              lockedPaths: lockedSet,
            });
            return checkpoint;
          },
        );
      } catch (integrationError) {
        const detail = integrationError instanceof Error ? integrationError.message : String(integrationError);
        passed = false;
        checkResult.verification.status = "failed";
        checkResult.issues.push({
          severity: "blocking",
          category: "entry",
          file: "server/app.ts",
          message: detail,
          fix: "Implement every route declared in architecture.api inside server/app.ts and keep frontend/backend response shapes aligned.",
        });
      }
    }
    const summary = passed
      ? summarizeVerification(checkResult, modelNotes)
      : `تعداد ${checkResult.issues.filter((i) => i.severity === "blocking").length.toLocaleString("fa-IR")} خطای فنی در بررسی خودکار شناسایی شد و برای اصلاح ارسال گردید.`;

    await store.evaluation(
      round,
      {
        engine: "spec-driven-compiler-v2",
        verifierVersion: 3,
        autoFixes: checkResult.autoFixes,
        ignoredChanges: [...ignoredChanges],
        verification: {
          ...checkResult.verification,
          screenshots: [],
        },
        review: {
          summary,
          issues: checkResult.issues.map((issue) => ({
            severity: issue.severity,
            category: issue.category === "security" ? "security" : "code",
            file: issue.file,
            evidence: issue.message,
            fix: issue.fix,
          })),
        },
      },
      passed,
    );

    if (passed && checkResult.rendered) {
      if (requireCapacityProbe) {
        const { files } = checkResult.rendered;
        await store.step("capacity-acceptance", "reviewer", {
          schemaVersion: 1,
          probe: architectureData?.capacityProbe,
          files,
        }, async () => {
          const probe = architectureData?.capacityProbe;
          if (!probe) throw new Error("آزمون ظرفیت اجرا نشد: قرارداد سناریوی آخرین صندلی ندارد.");
          const routes = architectureData?.api ?? [];
          for (const [method, path] of [["GET", probe.readPath], ["POST", probe.writePath]] as const) {
            if (!routeMatches(path, routes.filter((route) => route.method === method && route.path.split("/").length === path.split("/").length).map((route) => route.path))) {
              throw new Error(`آزمون ظرفیت اجرا نشد: مسیر ${method} در قرارداد API نیست.`);
            }
          }
          const result = await ctx.verify(files, project.template, true, ctx.signal, [], probe);
          const check = result.checks.find((entry) => entry.name === "last-seat-capacity");
          if (result.status !== "passed" || check?.status !== "passed") {
            throw new Error(`آزمون ظرفیت پاس نشد: ${(check?.detail || result.log || "آزمون روی محیط ایزوله اجرا نشد").slice(0, 1000)}`);
          }
          return { check };
        });
      }
      return {
        code: {
          aiFiles,
          libraries,
          files: checkResult.rendered.files,
          warnings: [
            ...checkResult.rendered.warnings,
            ...checkResult.autoFixes,
            ...ignoredChanges,
            ...(checkResult.verification.checks.some(check => check.name === "approved-design-flow" && check.status === "skipped")
              ? ["آزمون مرورگر برای مسیر طراحی اجرا نشد. مسیر تأییدشده را در پیش‌نمایش بررسی کنید."] : []),
          ],
          notes: summary,
          model,
        },
      };
    }

    if (round >= maxRepairRounds) {
      const topErrors = checkResult.issues
        .filter((i) => i.severity === "blocking")
        .slice(0, 3)
        .map((i) => `${i.file}: ${i.message}`)
        .join(" | ");
      throw new Error(
        maxRepairRounds === MAX_REPAIR_ROUNDS
          ? `پس از دو دور اصلاح خودکار، هنوز خطای فنی در کد باقی مانده است (${topErrors || "خطای ساختار فایل‌ها"}).`
          : `پس از ${maxRepairRounds.toLocaleString("fa-IR")} دور اصلاح خودکار، هنوز خطای فنی در کد باقی مانده است (${topErrors || "خطای ساختار فایل‌ها"}).`,
      );
    }

    // Surgical Debugger pass driven by exact deterministic compiler, semantic type, export & bundle diagnostics
    const diagnosticFiles = checkResult.rendered?.files ?? aiFiles;
    const escalationPrompt =
      round >= 2
        ? `${codingRules}\n${ROLE_PROMPTS.debugger}\nESCALATION MODE (round ${round + 1}): Previous partial edits did not resolve all issues. Cleanly rewrite each failing file in full using availableExports and blueprint so zero TypeScript, bundle, or route contract errors remain.`
        : `${codingRules}\n${ROLE_PROMPTS.debugger}`;
    const patch = await call(
      `repair-${round}`,
      "debugger",
      codeOutputSchema,
      JSON.stringify({
        ...shared,
        files: aiFiles,
        readOnlyPaths,
        availableExports: buildProjectSymbolManifest(diagnosticFiles),
        errorSnippets: extractErrorSnippets(diagnosticFiles, checkResult.issues),
        verification: checkResult.verification,
        issues: checkResult.issues,
      }),
      24000,
      escalationPrompt,
    );
    applyChanges(patch.data.files, "debugger");
    libraries = [...new Set([...libraries, ...patch.data.libraries])].filter((name) =>
      Object.hasOwn(ALLOWED_LIBRARIES[project.template], name),
    );
    model = patch.model;
    if (patch.data.notes) modelNotes = patch.data.notes;
  }

  throw new Error("Unreachable workflow state");
}
