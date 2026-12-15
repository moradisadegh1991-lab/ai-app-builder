import { beforeEach, describe, expect, it, vi } from "vitest";
import { appSpecSchema } from "../src/lib/spec";
import { codeOutputSchema } from "../src/lib/ai/prompts";
import { runAgents, type AgentContext } from "../src/lib/agents/orchestrator";
import { architectureSchema, mergeOwnedFiles, roleProvider, type Verification } from "../src/lib/agents/contracts";
import { validateArchitectureContract } from "../src/lib/agents/backend-stages";
import type { schema } from "../src/lib/db";

const { model } = vi.hoisted(() => ({ model: vi.fn() }));
vi.mock("../src/lib/ai", () => ({ generateStructured: model }));

const fullstackSpec = appSpecSchema.parse({
  appName: "فهرست کار",
  summary: "فهرست کارها",
  features: ["ثبت کار"],
  screens: [{ name: "خانه", purpose: "ثبت کار" }],
  needsBackend: true,
});

const offlineSpec = appSpecSchema.parse({
  appName: "یادداشت من",
  summary: "اپ یادداشت‌برداری آفلاین",
  features: ["ثبت یادداشت"],
  screens: [{ name: "یادداشت‌ها", purpose: "مدیریت یادداشت‌ها" }],
  needsBackend: false,
});

const architecture = {
  summary: "Todo app",
  modules: [{ name: "tasks", responsibility: "Store tasks" }],
  api: [{ method: "GET", path: "/api/tasks", request: "none", response: "Task[]" }],
  acceptance: ["Task can be saved"],
  journeys: [{ name: "home", steps: [{ action: "expectText", text: "کارها" }] }],
};

const frontend = {
  files: [
    {
      path: "src/App.tsx",
      content: `import { apiFetch } from "./lib/api";\nexport default function App(){ void apiFetch("/api/tasks"); return <main>کارها</main>; }`,
    },
  ],
  libraries: [],
  notes: "رابط کاربری ساخته شد",
};

const offlineFrontend = {
  files: [
    {
      path: "src/App.tsx",
      content: `export default function App(){ return <main>یادداشت‌ها</main>; }`,
    },
  ],
  libraries: [],
  notes: "نسخه آفلاین ساخته شد",
};

const backend = {
  files: [
    {
      path: "server/app.ts",
      content: `import { createApi } from "./base";\nexport const app = createApi();\napp.get("/tasks", (c) => c.json([]));`,
    },
    {
      path: "db/schema.sql",
      content: "CREATE TABLE IF NOT EXISTS tasks(id serial primary key);",
    },
  ],
  libraries: [],
  notes: "",
};

const passed: Verification = {
  status: "passed",
  checks: [{ name: "build", status: "passed", detail: "real tool evidence" }],
  log: "",
  screenshots: [],
};

function context(spec = fullstackSpec): AgentContext {
  const cache = new Map<string, unknown>();
  return {
    runId: "run",
    userId: "user",
    project: {
      id: "project",
      kind: "website",
      template: "web",
      slug: "tasks",
      spec,
      specApprovedAt: new Date(),
      attachments: null,
    } as schema.Project,
    input: { kind: "code", provider: "openai" },
    signal: new AbortController().signal,
    store: {
      step: async (key, _role, _input, action) => {
        if (cache.has(key)) return cache.get(key) as never;
        const result = await action();
        cache.set(key, result);
        return result;
      },
      evaluation: vi.fn(),
    },
    verify: vi.fn().mockResolvedValue(passed),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  model.mockImplementation(async (options) => {
    const outputs: Record<string, unknown> = {
      architect: architecture,
      frontend,
      backend,
      debugger: frontend,
    };
    return {
      data: options.schema.parse(outputs[options.role]),
      model: `model-${options.role}`,
    };
  });
});

describe("lean spec-driven compiler-verified orchestration", () => {
  it("passes the exact approved design journey from the build to the sandbox", async () => {
    const reviewed = appSpecSchema.parse({
      ...offlineSpec,
      screens: [...offlineSpec.screens, { name: "ثبت", purpose: "ثبت یادداشت" }],
      designFlow: {
        revision: "77c642e4-7a87-44b7-983b-fb07ca2a2057",
        screens: ["یادداشت‌ها", "ثبت"],
        buttons: ["یادداشت تازه"],
      },
    });
    const ctx = context(reviewed);
    model.mockImplementation(async options => ({
      data: options.schema.parse(offlineFrontend), model: "model-frontend",
    }));
    const result = await runAgents(ctx);
    expect(result.code).toBeDefined();
    expect(ctx.verify).toHaveBeenCalledOnce();
    expect(ctx.verify).toHaveBeenCalledWith(
      expect.any(Array), "web", false, ctx.signal,
      [{ name: "Approved design flow", steps: [
        { action: "expectHeading", name: "یادداشت‌ها" },
        { action: "click", role: "button", name: "یادداشت تازه", exact: true },
        { action: "expectHeading", name: "ثبت" },
      ] }],
    );
  });

  it("normalizes forgiving architecture & code schemas so minor model quirks never cause 502", () => {
    const parsedArch = architectureSchema.parse({
      summary: "Compact API",
      api: [{ method: "get", path: "orders", request: "", response: "Order[]" }],
    });
    expect(parsedArch.api[0]).toEqual({ method: "GET", path: "/api/orders", request: "", response: "Order[]" });
    expect(parsedArch.journeys).toEqual([]);

    const parsedCode = codeOutputSchema.parse({
      files: [{ path: "src/App.tsx", code: "export default function App() { return null; }" }],
      notes: "x".repeat(3000),
    });
    expect(parsedCode.files[0]?.content).toContain("export default function App");
    expect(parsedCode.notes.length).toBe(2000);
    expect(parsedCode.libraries).toEqual([]);
  });

  it("builds offline apps in 1 single frontend call directly from approved Stage 1 spec + deterministic blueprint", async () => {
    const ctx = context(offlineSpec);
    const original = model.getMockImplementation()!;
    model.mockImplementation(async (options) =>
      options.role === "frontend"
        ? { data: options.schema.parse(offlineFrontend), model: "model-frontend" }
        : original(options),
    );

    const result = await runAgents(ctx);
    expect(model.mock.calls.map(([o]) => o.role)).toEqual(["frontend"]);
    const prompt = JSON.parse(model.mock.calls[0]![0].prompt);
    expect(prompt.spec.appName).toBe("یادداشت من");
    expect(prompt.blueprint.brand.primaryColor).toBe(offlineSpec.primaryColor);
    expect(prompt.blueprint.screens).toHaveLength(1);
    expect(result.code?.files.some((f) => f.path === "src/App.tsx")).toBe(true);
    expect(ctx.store.evaluation).toHaveBeenCalledWith(
      0,
      expect.objectContaining({
        engine: "spec-driven-compiler-v2",
        verification: expect.objectContaining({ status: "passed" }),
      }),
      true,
    );
  });

  it("builds full-stack apps with compact API architect + parallel frontend/backend and verifies API alignment", async () => {
    const ctx = context(fullstackSpec);
    const result = await runAgents(ctx);
    expect(model.mock.calls.map(([o]) => o.role)).toEqual(["architect", "frontend", "backend"]);
    const input = JSON.parse(model.mock.calls.find(([o]) => o.role === "frontend")![0].prompt);
    expect(input.architecture.api[0].path).toBe("/api/tasks");
    expect(input.blueprint.brand.name).toBe("فهرست کار");
    const frontRules = model.mock.calls.find(([o]) => o.role === "frontend")![0].system;
    const backRules = model.mock.calls.find(([o]) => o.role === "backend")![0].system;
    expect(frontRules).toContain('apiFetch("/api/<route>")');
    expect(frontRules).not.toContain("Output db/schema.sql");
    expect(backRules).toContain("Output server/app.ts");
    expect(backRules).not.toContain("You MUST output src/App.tsx");
    expect(result.code?.files.some((f) => f.path === "server/app.ts")).toBe(true);
    expect(ctx.store.evaluation).toHaveBeenCalledWith(0, expect.anything(), true);
  });

  it("auto-heals @/ imports, missing allowed libraries, and un-imported rejected libraries without invoking debugger", async () => {
    const ctx = context(offlineSpec);
    const original = model.getMockImplementation()!;
    model.mockImplementation(async (options) =>
      options.role === "frontend"
        ? {
            data: {
              files: [
                {
                  path: "src/App.tsx",
                  content: `import { Home } from "lucide-react";\nimport { formatToman } from "@/lib/fa";\nexport default function App(){ return <div><Home />{formatToman(5000)}</div>; }`,
                },
              ],
              libraries: ["not-allowed"],
              notes: "",
            },
            model: "frontend",
          }
        : original(options),
    );
    const result = await runAgents(ctx);
    expect(model.mock.calls.filter(([o]) => o.role === "debugger")).toHaveLength(0);
    expect(result.code?.libraries).toEqual(["lucide-react"]);
    const pkg = JSON.parse(result.code!.files.find((f) => f.path === "package.json")!.content);
    expect(pkg.dependencies).toHaveProperty("lucide-react");
    expect(pkg.dependencies).not.toHaveProperty("not-allowed");
  });

  it("invokes surgical debugger when real TypeScript syntax or missing-import error occurs and succeeds after patch", async () => {
    const ctx = context(offlineSpec);
    const original = model.getMockImplementation()!;
    model.mockImplementation(async (options) => {
      if (options.role === "frontend") {
        return {
          data: {
            files: [{ path: "src/App.tsx", content: `import Missing from "./Missing";\nexport default function App() { return <Missing />; }` }],
            libraries: [],
            notes: "",
          },
          model: "frontend",
        };
      }
      if (options.role === "debugger") {
        return { data: offlineFrontend, model: "debugger" };
      }
      return original(options);
    });

    const result = await runAgents(ctx);
    expect(model.mock.calls.map(([o]) => o.role)).toEqual(["frontend", "debugger"]);
    const debugPrompt = JSON.parse(model.mock.calls.find(([o]) => o.role === "debugger")![0].prompt);
    expect(debugPrompt.issues.some((i: { message: string }) => i.message.includes("./Missing"))).toBe(true);
    expect(result.code?.files.some((f) => f.path === "src/App.tsx")).toBe(true);
  });

  it("stops cleanly after two surgical repair rounds if a fatal compiler error remains", async () => {
    const ctx = context(offlineSpec);
    const broken = {
      files: [{ path: "src/App.tsx", content: `export default function App() { return <div><span>unclosed</div>; }` }],
      libraries: [],
      notes: "",
    };
    model.mockImplementation(async (options) => ({
      data: options.schema.parse(broken),
      model: `model-${options.role}`,
    }));

    await expect(runAgents(ctx)).rejects.toThrow("پس از دو دور اصلاح خودکار");
    expect(model.mock.calls.filter(([o]) => o.role === "debugger")).toHaveLength(2);
  });

  it("retains an existing project's libraries during fix without re-running architect or designer", async () => {
    const ctx = context(fullstackSpec);
    ctx.input = { kind: "fix", provider: "openai" };
    ctx.existing = { aiFiles: [...frontend.files, ...backend.files], libraries: ["react-router-dom"] };
    const result = await runAgents(ctx);
    expect(result.code?.libraries).toEqual(["react-router-dom"]);
    expect(model.mock.calls.map(([o]) => o.role)).toEqual(["debugger"]);
    expect(JSON.parse(result.code!.files.find((f) => f.path === "package.json")!.content).dependencies).toHaveProperty(
      "react-router-dom",
    );
  });

  it("fences template-owned src/ files on round 0 without failing or wasting a repair round", async () => {
    const ctx = context(fullstackSpec);
    const original = model.getMockImplementation()!;
    model.mockImplementation(async (options) =>
      options.role === "frontend"
        ? {
            data: {
              ...frontend,
              files: [
                ...frontend.files,
                { path: "src/main.tsx", content: "unsafe entry override" },
                { path: "src/index.css", content: "unsafe style override" },
              ],
            },
            model: "frontend",
          }
        : original(options),
    );
    const result = await runAgents(ctx);
    expect(model.mock.calls.some(([o]) => o.role === "debugger")).toBe(false);
    expect(result.code?.files.find((f) => f.path === "src/main.tsx")?.content).not.toContain("unsafe entry override");
    expect(result.code?.warnings.join("\n")).toContain("frontend: تغییر غیرمجاز src/main.tsx اعمال نشد.");
  });

  it("passes existing structure on edit and skips backend specialist when touchBackend is false", async () => {
    const ctx = context(fullstackSpec);
    ctx.input = { kind: "edit", provider: "openai", instruction: "رنگ دکمه‌ها سبز شود" };
    ctx.existing = { aiFiles: [...frontend.files, ...backend.files], libraries: [] };
    const original = model.getMockImplementation()!;
    model.mockImplementation(async (options) =>
      options.role === "architect"
        ? { data: { ...architecture, touchBackend: false }, model: "architect" }
        : original(options),
    );
    const result = await runAgents(ctx);
    expect(model.mock.calls.map(([o]) => o.role)).toEqual(["architect", "frontend"]);
    const archPrompt = JSON.parse(model.mock.calls.find(([o]) => o.role === "architect")![0].prompt);
    expect(archPrompt.existingPaths).toContain("server/app.ts");
    expect(result.code?.files.find((f) => f.path === "server/app.ts")?.content).toBe(backend.files[0]!.content);
  });

  it("resumes completed specialist tasks from durable checkpoints", async () => {
    const ctx = context(fullstackSpec);
    await runAgents(ctx);
    const count = model.mock.calls.length;
    await runAgents(ctx);
    expect(model).toHaveBeenCalledTimes(count);
  });

  it("rejects a specialist that crosses its file ownership boundary", () => {
    expect(() => mergeOwnedFiles([], backend.files, "frontend")).toThrow("اجازه تغییر");
    expect(() => mergeOwnedFiles([], frontend.files, "backend")).toThrow("اجازه تغییر");
    expect(() => mergeOwnedFiles([], [{ path: "package.json", content: "{}" }], "debugger")).toThrow("اجازه تغییر");
  });

  it("discards foreign files from a specialist without applying them or losing its valid work", async () => {
    const original = model.getMockImplementation()!;
    model.mockImplementation(async (options) =>
      options.role === "frontend"
        ? {
            data: {
              ...frontend,
              files: [
                ...frontend.files,
                { path: "server/app.ts", content: "foreign backend" },
                { path: "package.json", content: "unsafe package" },
              ],
            },
            model: "frontend",
          }
        : original(options),
    );
    const result = await runAgents(context(fullstackSpec));
    expect(result.code?.files.find((f) => f.path === "server/app.ts")?.content).toBe(backend.files[0]!.content);
    expect(result.code?.files.find((f) => f.path === "package.json")?.content).not.toContain("unsafe package");
    expect(result.code?.warnings.join("\n")).toContain("frontend: تغییر غیرمجاز server/app.ts اعمال نشد.");
  });

  it("uses role-specific provider configuration without accepting unknown providers", () => {
    vi.stubEnv("AGENT_DESIGNER_PROVIDER", "gemini");
    expect(roleProvider("designer", "openai")).toBe("gemini");
    vi.stubEnv("AGENT_DESIGNER_PROVIDER", "unknown");
    expect(() => roleProvider("designer", "openai")).toThrow("Invalid provider");
  });

  it("preserves structured JSON API request/response contracts without coercing to [object Object] or slicing mid-JSON, while keeping plain string checkpoints compatible", () => {
    const largeContractResponse = {
      "201": {
        registration: { id: "uuid", courseId: "uuid", fullName: "string", phone: "string", createdAt: "iso-8601" },
        remainingCapacity: "number",
        notes: "x".repeat(2200),
      },
      "409": { code: "CLASS_FULL", error: "ظرفیت کارگاه تکمیل شده است." },
    };
    const structuredRaw = {
      summary: "Class registration contract",
      api: [
        {
          method: "GET",
          path: "/api/course",
          request: "",
          response: { id: "uuid", title: "string", capacity: "number", remainingCapacity: "number" },
        },
        {
          method: "POST",
          path: "/api/registrations",
          request: { fullName: "string", phone: "string" },
          response: largeContractResponse,
        },
      ],
    };

    const parsed = architectureSchema.parse(structuredRaw);
    expect(parsed.api[0]!.request).toBe("");
    expect(parsed.api[0]!.response).not.toContain("[object Object]");
    expect(JSON.parse(parsed.api[0]!.response)).toEqual(structuredRaw.api[0]!.response);
    expect(JSON.parse(parsed.api[1]!.request)).toEqual(structuredRaw.api[1]!.request);
    // Must stay valid complete JSON even when exceeding the old 2000-char plain-text clamp
    expect(parsed.api[1]!.response.length).toBeGreaterThan(2000);
    expect(JSON.parse(parsed.api[1]!.response)).toEqual(largeContractResponse);

    // Re-parsing a persisted checkpoint must remain strictly idempotent
    expect(architectureSchema.parse(parsed)).toEqual(parsed);

    // Legacy plain-string contracts and checkpoints remain untouched and compatible
    const legacyCheckpoint = {
      summary: "Legacy plain text",
      api: [
        { method: "GET", path: "/api/classes", request: "", response: "Class[]" },
        { method: "POST", path: "/api/classes/:id/enroll", request: "name and contact", response: "201 or 409" },
      ],
    };
    const legacyParsed = architectureSchema.parse(legacyCheckpoint);
    expect(legacyParsed.api[0]).toEqual({ method: "GET", path: "/api/classes", request: "", response: "Class[]" });
    expect(legacyParsed.api[1]).toEqual({
      method: "POST",
      path: "/api/classes/:id/enroll",
      request: "name and contact",
      response: "201 or 409",
    });
    expect(architectureSchema.parse(legacyParsed)).toEqual(legacyParsed);
  });

  it("accepts balanced TypeScript-style API contract shapes in validateArchitectureContract while rejecting truncated JSON", () => {
    const tsShapeArch = architectureSchema.parse({
      summary: "Shop categories API",
      tables: [{ name: "categories", columns: ["id", "name", "slug"] }],
      api: [
        {
          method: "GET",
          path: "/api/categories",
          request: "",
          response: "{ categories: [{ id: string, name: string, slug: string }] }",
        },
        {
          method: "POST",
          path: "/api/categories",
          request: "{ name: string, parentId?: number | null }",
          response: "[{ id: number, name: string }]",
        },
      ],
    });
    expect(validateArchitectureContract(tsShapeArch, true)).toEqual(tsShapeArch);

    const truncatedArch = architectureSchema.parse({
      summary: "Broken JSON contract",
      tables: [{ name: "categories", columns: ["id", "name"] }],
      api: [
        {
          method: "GET",
          path: "/api/categories",
          request: "",
          response: '{"categories":[{"id":1,"name":"فروش',
        },
      ],
    });
    expect(() => validateArchitectureContract(truncatedArch, true)).toThrow("JSON ناقص دارد");
  });

  it("delivers the exact same structured JSON API contract to both frontend and backend specialists", async () => {
    const structuredArch = {
      summary: "Class API contract",
      modules: [{ name: "registrations", responsibility: "Enroll students" }],
      api: [
        {
          method: "GET",
          path: "/api/course",
          request: "",
          response: { id: "uuid", title: "string", capacity: "number", remainingCapacity: "number" },
        },
        {
          method: "POST",
          path: "/api/registrations",
          request: { fullName: "string", phone: "string" },
          response: {
            "201": { registration: { id: "uuid", fullName: "string", phone: "string" }, remainingCapacity: "number" },
            "409": { code: "CLASS_FULL", error: "ظرفیت کارگاه تکمیل شده است." },
          },
        },
      ],
      tables: [{ name: "courses", columns: ["id uuid primary key", "capacity int not null"] }],
      acceptance: ["POST /api/registrations returns 201 or 409 CLASS_FULL"],
      journeys: [],
    };
    const original = model.getMockImplementation()!;
    model.mockImplementation(async (options) => {
      if (options.role === "architect") {
        // Simulate generateStructured parsing the model output through architectureSchema
        return { data: architectureSchema.parse(structuredArch), model: "openai/gpt-5.4" };
      }
      return original(options);
    });

    const ctx = context(fullstackSpec);
    await runAgents(ctx);

    const feCall = model.mock.calls.find(([o]) => o.role === "frontend")?.[0];
    const beCall = model.mock.calls.find(([o]) => o.role === "backend")?.[0];
    expect(feCall).toBeDefined();
    expect(beCall).toBeDefined();

    const feArch = JSON.parse(feCall!.prompt).architecture;
    const beArch = JSON.parse(beCall!.prompt).architecture;
    expect(feArch.api).toEqual(beArch.api);
    expect(JSON.stringify(feArch.api)).not.toContain("[object Object]");
    expect(JSON.parse(feArch.api[1].request)).toEqual({ fullName: "string", phone: "string" });
    expect(JSON.parse(feArch.api[1].response)).toEqual({
      "201": { registration: { id: "uuid", fullName: "string", phone: "string" }, remainingCapacity: "number" },
      "409": { code: "CLASS_FULL", error: "ظرفیت کارگاه تکمیل شده است." },
    });
  });
});
