import { approvedDesignJourneys } from "../design-flow";
import { z } from "zod";
import { generateStructured } from "../ai";
import { CompletionTruncatedError } from "../ai/errors";
import { salvageCompletedFilesFromTruncatedJson } from "../ai/json";
import { SPEC_SYSTEM, specPrompt, codeOutputSchema, codeSystemPrompt } from "../ai/prompts";
import { imagesOf, textFilesOf } from "../attachments";
import { buildBusinessModulesBlueprint, businessModuleFiles } from "../business-modules";
import type { schema } from "../db";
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
  type Verification,
} from "./contracts";
import { buildDeterministicFrontendFoundation } from "./frontend-foundation";
import { ROLE_PROMPTS } from "./prompts";
import {
  buildProjectSymbolManifest,
  extractErrorSnippets,
  healAndVerifyProject,
  verifyWebBundle,
  type StaticVerificationResult,
} from "./verifier";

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
export async function runAgents(ctx: AgentContext): Promise<AgentResult> {
  const { project, input, store } = ctx;
  const runOverrides = parseRunOverrides(input.runOverrides);

  async function call<T>(
    key: string,
    role: AgentRole,
    output: z.ZodType<T>,
    prompt: string,
    maxOutputTokens: number,
    system?: string,
    images?: { mime: string; data: string }[],
  ) {
    const provider = roleProvider(role, input.provider);
    const result = await store.step(key, role, { provider, prompt, system, images, schemaVersion: 2 }, () =>
      generateStructured({
        userId: ctx.userId,
        projectId: project.id,
        runId: ctx.runId,
        role,
        provider,
        purpose: input.kind,
        system: system ?? ROLE_PROMPTS[role],
        prompt,
        schema: output,
        maxOutputTokens,
        images,
        signal: ctx.signal,
        runOverrides,
      }),
    );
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
  const blueprint = buildSpecBlueprint(project, spec);
  const designJourneys = approvedDesignJourneys(spec);
  const codingRules = codeSystemPrompt(project.template, spec.needsBackend);

  const remixBase = resolveRemixBase(project.template, spec, ctx.existing);
  let aiFiles = remixBase ? remixBase.aiFiles : (ctx.existing?.aiFiles ?? []);
  let libraries = (remixBase ? remixBase.libraries : (ctx.existing?.libraries ?? [])).filter((name) =>
    Object.hasOwn(ALLOWED_LIBRARIES[project.template], name),
  );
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

  let architectureData: z.infer<typeof architectureSchema> | null = null;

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
      const architecture = await call("architecture", "architect", architectureSchema, archContext, 3500);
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
      const splitFrontend = shouldSplitFrontendGeneration(input.kind, spec, remixBase);
      const entryFilePath = project.template === "expo" ? "App.tsx" : "src/App.tsx";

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
              return {
                files: validSalvaged,
                libraries: salvaged.libraries,
                notes: "فایل‌های کامل‌شده پس از محدودیت طول خروجی بازیابی شدند.",
                model: error.completion.model,
              };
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
              FRONTEND_SCREENS_MAX_OUTPUT_TOKENS,
              `${frontendBaseSystem}\nCONTINUATION PASS: Already-completed files are saved and listed in completedPaths + availableExports. Output ONLY the remaining unfinished files and ${entryFilePath}.`,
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

        const foundation =
          project.template !== "expo"
            ? await store.step(
                "frontend-foundation",
                "frontend",
                {
                  mode: "deterministic-foundation-v1",
                  template: project.template,
                  kind: project.kind,
                  slug: project.slug,
                  spec,
                },
                async () => ({
                  model: "deterministic-foundation",
                  data: buildDeterministicFrontendFoundation(project, spec),
                }),
              )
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
              );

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
          FRONTEND_SCREENS_MAX_OUTPUT_TOKENS,
          `${frontendBaseSystem}\nPHASE 2 OF 2 (SCREENS & ENTRY): Reuse the pre-built foundation files in existingFiles (types, seed data, storage helpers, Layout, StatCard, EmptyState) without repeating unchanged files. Implement 100% of approved screens, features, and business modules concisely so the complete JSON fits comfortably under ${FRONTEND_SCREENS_MAX_OUTPUT_TOKENS} tokens.`,
        );

        return {
          fileBatches: [foundation.data.files, screens.files],
          libraries: [...foundation.data.libraries, ...screens.libraries],
          notes: screens.notes || foundation.data.notes,
          model: screens.model,
        };
      };

      // Run frontend and (when needed) backend specialists in parallel with strict path ownership.
      // Promise.allSettled ensures both settle cleanly before propagating any error.
      const results = await Promise.allSettled([
        runFrontend(),
        runBackend
          ? call(
              "backend",
              "backend",
              codeOutputSchema,
              JSON.stringify({
                ...sharedContract,
                existingFiles: aiFiles.filter((f) => f.path.startsWith("server/") || f.path.startsWith("db/")),
              }),
              16000,
              `${codeSystemPrompt(project.template, spec.needsBackend, "backend")}\n${ROLE_PROMPTS.backend}`,
            ).then((res) => ({
              fileBatches: [res.data.files],
              libraries: res.data.libraries,
              notes: res.data.notes,
              model: res.model,
            }))
          : Promise.resolve(null),
      ]);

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
    }
  }

  // ---------------------------------------------------------------- Stage 3: Deterministic Auto-Heal + TS Compiler Verification + Surgical Self-Healing
  const shared = {
    spec,
    blueprint,
    ...(architectureData ? { architecture: architectureData } : {}),
    instruction: input.instruction,
  };

  for (let round = 0; round <= MAX_REPAIR_ROUNDS; round++) {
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

    const passed = checkResult.verification.status === "passed" && Boolean(checkResult.rendered);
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

    if (round >= MAX_REPAIR_ROUNDS) {
      const topErrors = checkResult.issues
        .filter((i) => i.severity === "blocking")
        .slice(0, 3)
        .map((i) => `${i.file}: ${i.message}`)
        .join(" | ");
      throw new Error(
        `پس از دو دور اصلاح خودکار، هنوز خطای فنی در کد باقی مانده است (${topErrors || "خطای ساختار فایل‌ها"}).`,
      );
    }

    // Surgical Debugger pass driven by exact deterministic compiler, semantic type, export & bundle diagnostics
    const diagnosticFiles = checkResult.rendered?.files ?? aiFiles;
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
      `${codingRules}\n${ROLE_PROMPTS.debugger}`,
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
