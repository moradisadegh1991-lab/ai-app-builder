import { z } from "zod";
import { generateStructured } from "../ai";
import { SPEC_SYSTEM, specPrompt, codeOutputSchema, codeSystemPrompt, type CodeOutput } from "../ai/prompts";
import { imagesOf } from "../attachments";
import type { schema } from "../db";
import { appSpecSchema, type AppSpec } from "../spec";
import { renderProject, templateLockedPaths } from "../templates";
import { ALLOWED_LIBRARIES } from "../templates/libraries";
import type { GeneratedFile } from "../templates/types";
import type { TaskStore } from "../workflows/queue";
import { WorkflowYield } from "../workflows/yield";
import {
  architectureSchema,
  designSchema,
  reviewSchema,
  mergeOwnedFiles,
  ownsAgentPath,
  roleProvider,
  type AgentRole,
  type AgentTaskInput,
  type Verification,
} from "./contracts";
import { ROLE_PROMPTS } from "./prompts";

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
const MAX_VISUAL_REPAIR_ROUNDS = 1;
const VISUAL_REPAIR_RULES = `This is the final visual-only repair after all technical and browser checks passed. Fix the supplied blocking UX findings without rewriting working logic.
src/index.css and src/main.tsx are template-owned and cannot be edited. Put application styles and custom Tailwind v4 @theme tokens in a NEW AI-owned CSS file such as src/app-theme.css, and import it from the AI-owned src/App.tsx. A Tailwind theme stylesheet must import "tailwindcss" to generate its custom utilities. Preserve the existing template font and safe-area behavior. Never output package.json or other readOnlyPaths. Return only changed/new files and any additional library requests. The result will undergo fresh technical, browser and visual review; do not claim success without that evidence.`;

export async function runAgents(ctx: AgentContext): Promise<AgentResult> {
  const { project, input, store } = ctx;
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
    return store.step(key, role, { provider, prompt, system, images, schemaVersion: 1 }, () =>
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
      }),
    );
  }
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
    return { spec: result.data };
  }
  if (!project.spec || !project.specApprovedAt) throw new Error("نیازمندی‌های تأییدشده پیدا نشد.");
  const spec = project.spec;
  const codingRules = codeSystemPrompt(project.template, spec.needsBackend);
  let aiFiles = ctx.existing?.aiFiles ?? [];
  let libraries = ctx.existing?.libraries ?? [];
  let model = "";
  const ignoredChanges = new Set<string>();
  let readOnlyPaths = templateLockedPaths(project.template, project.slug, spec, libraries);
  function applyChanges(files: GeneratedFile[], role: "frontend" | "backend" | "debugger") {
    const accepted = files.filter((file) => {
      if (ownsAgentPath(role, file.path) && !readOnlyPaths.includes(file.path)) return true;
      ignoredChanges.add(`${role}: تغییر غیرمجاز ${file.path} اعمال نشد.`);
      return false;
    });
    aiFiles = mergeOwnedFiles(aiFiles, accepted, role);
  }
  function reviewableFiles(files: GeneratedFile[]): GeneratedFile[] {
    return files.filter(
      (file) =>
        !file.path.startsWith(".github/") &&
        !file.path.startsWith("scripts/") &&
        file.path !== "README.md" &&
        file.path !== ".gitignore" &&
        file.path !== "idea2app.json" &&
        file.path !== "src/lib/fa.ts",
    );
  }

  let architectureData: z.infer<typeof architectureSchema> | null = null;
  let designData: z.infer<typeof designSchema> | null = null;

  if (input.kind === "fix" && aiFiles.length > 0) {
    // Build/deployment fixes already have approved requirements and generated code.
    // Skipping fresh architecture/design calls avoids token waste and contract drift.
    const result = await call(
      "initial-fix",
      "debugger",
      codeOutputSchema,
      JSON.stringify({
        spec,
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
  } else {
    const existingSummary = aiFiles.length
      ? {
          existingPaths: aiFiles.map((file) => file.path),
          existingBackend: aiFiles
            .filter((file) => file.path.startsWith("server/") || file.path === "db/schema.sql")
            .map((file) => ({ path: file.path, content: file.content.slice(0, 12000) })),
        }
      : undefined;
    const context = JSON.stringify({
      spec,
      template: project.template,
      instruction: input.instruction,
      failureLog: ctx.failureLog,
      ...(existingSummary ?? {}),
    });
    const architecture = await call("architecture", "architect", architectureSchema, context, 4000);
    architectureData = architecture.data;
    const design = await call(
      "design",
      "designer",
      designSchema,
      JSON.stringify({
        spec,
        architecture: architecture.data,
        instruction: input.instruction,
        existingPaths: existingSummary?.existingPaths,
      }),
      6000,
      undefined,
      imagesOf(project.attachments),
    );
    designData = design.data;
    const sharedContract = {
      spec,
      architecture: architectureData,
      design: designData,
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
      libraries = [...new Set([...libraries, ...result.data.libraries])];
      model = result.model;
    } else {
      const hasExistingBackend =
        aiFiles.some((file) => file.path === "server/app.ts") &&
        aiFiles.some((file) => file.path === "db/schema.sql");
      const runBackend =
        spec.needsBackend &&
        !(input.kind === "edit" && hasExistingBackend && architectureData.touchBackend === false);
      // Promise.allSettled drains both calls on failure before a worker can release/retry the run.
      const results = await Promise.allSettled([
        call(
          "frontend",
          "frontend",
          codeOutputSchema,
          JSON.stringify({
            ...sharedContract,
            existingFiles: aiFiles.filter((f) => !f.path.startsWith("server/") && !f.path.startsWith("db/")),
          }),
          28000,
          `${codeSystemPrompt(project.template, spec.needsBackend, "frontend")}\n${ROLE_PROMPTS.frontend}`,
        ),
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
            )
          : Promise.resolve(null),
      ]);
      for (let i = 0; i < results.length; i++) {
        const result = results[i]!;
        if (result.status === "rejected") throw result.reason;
        if (result.value) {
          applyChanges(result.value.data.files, i === 0 ? "frontend" : "backend");
          libraries = [...new Set([...libraries, ...result.value.data.libraries])];
          model = result.value.model;
        }
      }
    }
  }
  const shared = {
    spec,
    architecture: architectureData,
    design: designData,
    instruction: input.instruction,
  };
  const journeys = architectureData?.journeys ?? [];
  for (let round = 0; round <= MAX_REPAIR_ROUNDS + MAX_VISUAL_REPAIR_ROUNDS; round++) {
    ctx.signal.throwIfAborted();
    let rendered: ReturnType<typeof renderProject> | undefined;
    let verification: Verification;
    try {
      rendered = renderProject({
        template: project.template,
        slug: project.slug,
        spec,
        aiFiles,
        requestedLibraries: libraries,
      });
      aiFiles = rendered.aiFiles;
      const editable = new Set(aiFiles.map((file) => file.path));
      readOnlyPaths = rendered.files.filter((file) => !editable.has(file.path)).map((file) => file.path);
      if (
        rendered.unresolvedImports.length ||
        rendered.warnings.some((w) => /نادیده گرفته شد|رد شد|مجاز نیست|بزرگ|خارج از فهرست/.test(w))
      ) {
        verification = {
          status: "failed",
          checks: [
            {
              name: "source-contract",
              status: "failed",
              detail: rendered.warnings.join("\n"),
            },
          ],
          log: JSON.stringify(rendered.unresolvedImports),
          screenshots: [],
        };
      } else {
        verification = await store.step(`verify-${round}`, "verifier", rendered.files, () =>
          ctx.verify(rendered!.files, project.template, spec.needsBackend, ctx.signal, journeys),
        );
      }
    } catch (error) {
      if (error instanceof WorkflowYield) throw error;
      verification = {
        status: "failed",
        checks: [{ name: "render", status: "failed", detail: String(error) }],
        log: String(error),
        screenshots: [],
      };
    }
    if (verification.status === "blocked") {
      await store.evaluation(
        round,
        {
          ignoredChanges: [...ignoredChanges],
          verification: {
            ...verification,
            screenshots: verification.screenshots.map((s) => ({
              name: s.name,
            })),
          },
        },
        false,
      );
      throw new Error(`ابزار ارزیابی در دسترس نیست: ${verification.log}`);
    }
    const inspectableFiles = rendered ? reviewableFiles(rendered.files) : aiFiles;
    const reviewed = await call(
      `review-${round}`,
      "reviewer",
      reviewSchema,
      JSON.stringify({
        ...shared,
        files: inspectableFiles,
        readOnlyPaths,
        ignoredChanges: [...ignoredChanges],
        evidence: {
          ...verification,
          screenshots: verification.screenshots.map((s) => s.name),
        },
      }),
      12000,
      undefined,
      verification.screenshots.map(({ mime, data }) => ({ mime, data })),
    );
    const passed = verification.status === "passed" && !reviewed.data.issues.some((i) => i.severity === "blocking");
    await store.evaluation(
      round,
      {
        ignoredChanges: [...ignoredChanges],
        verification: {
          ...verification,
          screenshots: verification.screenshots.map((s) => ({ name: s.name })),
        },
        review: reviewed.data,
      },
      passed,
    );
    if (passed && rendered)
      return {
        code: {
          aiFiles,
          libraries,
          files: rendered.files,
          warnings: [...rendered.warnings, ...ignoredChanges, ...reviewed.data.issues.map((i) => i.evidence)],
          notes: reviewed.data.summary,
          model,
        },
      };
    const blocking = reviewed.data.issues.filter((issue) => issue.severity === "blocking");
    // A compiled app can still miss its visual contract. Permit exactly one
    // focused styling correction, without extending the compiler/debugging loop.
    const visualRepair =
      round === MAX_REPAIR_ROUNDS &&
      project.template !== "expo" &&
      verification.status === "passed" &&
      blocking.length > 0 &&
      blocking.every((issue) => issue.category === "ux");
    if (round >= MAX_REPAIR_ROUNDS && !visualRepair)
      throw new Error(round === MAX_REPAIR_ROUNDS
        ? "پس از دو دور اصلاح، بررسی کیفیت هنوز موفق نیست؛ گزارش تیم را بررسی کنید."
        : "پس از اصلاح نهایی ظاهر، بررسی کیفیت هنوز موفق نیست؛ گزارش تیم را بررسی کنید.");
    // A reviewer's speculation about infrastructure must not stop repair of a
    // real failed check. Actual tool outages are already handled as blocked above.
    if (verification.status === "passed" && reviewed.data.issues.some((i) => i.severity === "blocking" && i.category === "infrastructure"))
      throw new Error(reviewed.data.summary);
    const patch = await call(
      `repair-${round}`,
      "debugger",
      codeOutputSchema,
      JSON.stringify({
        ...shared,
        files: inspectableFiles,
        readOnlyPaths,
        verification: { ...verification, screenshots: [] },
        review: reviewed.data,
      }),
      24000,
      `${codingRules}\n${ROLE_PROMPTS.debugger}${visualRepair ? `\n${VISUAL_REPAIR_RULES}` : ""}`,
    );
    applyChanges(patch.data.files, "debugger");
    // A rejected dependency must not poison every later repair round. Keep the
    // vetted dependencies and let real type/build checks verify patched imports.
    libraries = [...new Set([...libraries, ...patch.data.libraries])].filter((name) => Object.hasOwn(ALLOWED_LIBRARIES[project.template], name));
    model = patch.model;
  }
  throw new Error("Unreachable workflow state");
}
