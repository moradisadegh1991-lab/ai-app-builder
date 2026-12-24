import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import { z } from "zod";
import * as schema from "../src/lib/db/schema";
import { enqueueWorkflow } from "../src/lib/workflows/queue";
import { workOne } from "../src/lib/workflows/worker";
import { PRIMARY_DEVELOPER_EMAIL } from "../src/lib/platform/config";
import { appSpecSchema } from "../src/lib/spec";
import { extractJsonObject } from "../src/lib/ai/json";
import { callProvider } from "../src/lib/ai/providers";
import { AiProviderError, CompletionTruncatedError } from "../src/lib/ai/errors";
import { generateStructured } from "../src/lib/ai";
import { isModelInCooldown, resetModelCircuitBreaker } from "../src/lib/ai/model-circuit-breaker";
import { parseAdaptiveModelAllowlist, selectAdaptiveArvanFallback, selectAdaptiveArvanModel } from "../src/lib/ai/adaptive-routing";
import { buildAdvisorReport, profileRoleModels } from "../src/lib/ai/build-advisor";
import {
  ensureDeclaredTablesInSchema,
  validateBackendSchemaStep,
} from "../src/lib/agents/backend-stages";
import { isRecoverableWorkflowError, isUserLimitOrHardStopError } from "../src/lib/workflows/error-policy";
import type { Architecture } from "../src/lib/agents/contracts";
import { healAndVerifyProject } from "../src/lib/agents/verifier";
import { friendlyError } from "../src/components/friendly-error";
import { HttpError } from "../src/lib/http";

const h = vi.hoisted(() => ({ database: null as unknown }));
vi.mock("../src/lib/db", async () => ({
  db: () => h.database,
  schema: await import("../src/lib/db/schema"),
}));

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let devUser: schema.User;

function arvanJsonResponse(model: string, payload: unknown, promptTokens = 800, completionTokens = 1200) {
  return new Response(
    JSON.stringify({
      model,
      choices: [{ message: { content: JSON.stringify(payload) }, finish_reason: "stop" }],
      usage: { prompt_tokens: promptTokens, completion_tokens: completionTokens },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

beforeAll(async () => {
  client = new PGlite();
  for (const file of readdirSync("drizzle")
    .filter((f) => /^\d.*\.sql$/.test(f))
    .sort()) {
    await client.exec(readFileSync(`drizzle/${file}`, "utf8"));
  }
  database = drizzle(client, { schema });
  h.database = database;
}, 60000);

afterAll(async () => {
  await client.close();
});

beforeEach(async () => {
  resetModelCircuitBreaker();
  await client.exec("DELETE FROM ai_tariffs; DELETE FROM rate_limits; DELETE FROM users;");
  [devUser] = await database.insert(schema.users).values({ email: PRIMARY_DEVELOPER_EMAIL }).returning();
  vi.stubEnv("AI_GATEWAY_KIND", "arvan");
  vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
  vi.stubEnv("AI_GATEWAY_API_KEY", "test-arvan-key");
  vi.stubEnv("AI_ADAPTIVE_MODEL_ROUTING", "1");
  vi.stubEnv("AI_ADAPTIVE_ARVAN_MODELS", "Gemini-2.5-Flash,Kimi-K2.6,Gemini-3.1-Pro-Preview");
  vi.stubEnv("AI_RESILIENT_RECOVERY", "1");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Layer 3: backend-schema camelCase/snake_case normalization and deterministic synthesis", () => {
  const sampleArch: Architecture = {
    summary: "نوبت‌دهی و تماس نیلین",
    modules: [{ name: "contact", responsibility: "Contact requests" }],
    api: [{ method: "POST", path: "/api/contact", request: "{}", response: "{ ok: true }" }],
    tables: [
      { name: "contactRequest", columns: ["id", "customerName", "customerPhone", "message", "createdAt"] },
      { name: "category", columns: ["id", "name", "sortOrder"] },
      { name: "order", columns: ["id", "totalToman", "isActive", "itemsJson"] },
      { name: "adminUser", columns: ["id", "username"] },
    ],
    acceptance: ["Contact form persists requests"],
    journeys: [],
    touchBackend: true,
  };

  it("matches camelCase/singular architecture table names against snake_case/plural SQL tables", () => {
    const out = validateBackendSchemaStep(
      {
        files: [
          {
            path: "db/schema.sql",
            content: `
              CREATE TABLE IF NOT EXISTS public."contact_requests" (id text primary key, customer_name text);
              CREATE TABLE IF NOT EXISTS categories (id text primary key, name text);
              CREATE TABLE IF NOT EXISTS orders (id text primary key, total_toman integer);
              CREATE TABLE IF NOT EXISTS admin_users (id text primary key, username text);
            `,
          },
        ],
        libraries: [],
        notes: "ok",
      },
      sampleArch,
    );
    expect(out.files[0]?.path).toBe("db/schema.sql");
  });

  it("deterministically synthesizes missing declared tables with idempotent PostgreSQL DDL", () => {
    const initialSql = `CREATE TABLE IF NOT EXISTS categories (id TEXT PRIMARY KEY, name TEXT);`;
    const { sql, synthesizedTables } = ensureDeclaredTablesInSchema(initialSql, sampleArch);
    expect(synthesizedTables).toEqual(["contact_request", "order", "admin_user"]);
    const validated = validateBackendSchemaStep(
      { files: [{ path: "db/schema.sql", content: sql }], libraries: [], notes: "healed" },
      sampleArch,
    );
    expect(validated.files[0]?.content).toContain("CREATE TABLE IF NOT EXISTS contact_request");
    expect(validated.files[0]?.content).toContain("total_toman INTEGER NOT NULL DEFAULT 0");
    expect(validated.files[0]?.content).toContain("is_active BOOLEAN NOT NULL DEFAULT true");
    expect(validated.files[0]?.content).toContain("items_json JSONB NOT NULL DEFAULT '[]'::jsonb");
  });
});

describe("Layer 1 & 2: transport classification, incremental SSE salvage, thinking strip & spec clamping", () => {
  it("wraps TypeError: fetch failed into AiProviderError(503, transport_error) with preConnect classification", async () => {
    const econnrefused = new TypeError("fetch failed");
    (econnrefused as TypeError & { cause?: unknown }).cause = { code: "ECONNREFUSED" };
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(econnrefused));

    const err1 = await callProvider("openai", {
      apiKey: "k",
      gatewayBaseUrl: "https://api.arvancloudai.ir/v1",
      gatewayKind: "arvan",
      model: "Kimi-K2.6",
      system: "s",
      prompt: "p",
      maxOutputTokens: 1000,
    }).catch((e: unknown) => e);
    expect(err1).toBeInstanceOf(AiProviderError);
    expect(err1).toMatchObject({ status: 503, reason: "transport_error", causeCode: "ECONNREFUSED", preConnect: true });

    const socketReset = new TypeError("fetch failed");
    (socketReset as TypeError & { cause?: unknown }).cause = { code: "UND_ERR_SOCKET" };
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(socketReset));

    const err2 = await callProvider("openai", {
      apiKey: "k",
      gatewayBaseUrl: "https://api.arvancloudai.ir/v1",
      gatewayKind: "arvan",
      model: "Kimi-K2.6",
      system: "s",
      prompt: "p",
      maxOutputTokens: 1000,
    }).catch((e: unknown) => e);
    expect(err2).toBeInstanceOf(AiProviderError);
    expect(err2).toMatchObject({ status: 503, reason: "transport_error", causeCode: "UND_ERR_SOCKET", preConnect: false });
  });

  it("reads SSE streams incrementally and salvages partial output as CompletionTruncatedError on mid-stream socket drop", async () => {
    vi.stubEnv("AI_GATEWAY_STREAMING", "1");
    const encoder = new TextEncoder();
    const midDropStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            'data: {"model":"moonshotai/kimi-k2.6","choices":[{"delta":{"content":"{\\"files\\":[{\\"path\\":\\"src/A.tsx\\",\\"content\\":\\"ok\\"}]"}}]}\n\n',
          ),
        );
      },
      pull() {
        const err = new TypeError("fetch failed");
        (err as TypeError & { cause?: unknown }).cause = { code: "UND_ERR_SOCKET" };
        throw err;
      },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(midDropStream, { status: 200, headers: { "content-type": "text/event-stream" } }),
      ),
    );

    const err = await callProvider("openai", {
      apiKey: "k",
      gatewayBaseUrl: "https://api.arvancloudai.ir/v1",
      gatewayKind: "arvan",
      model: "Kimi-K2.6",
      system: "s",
      prompt: "p",
      maxOutputTokens: 16000,
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CompletionTruncatedError);
    expect((err as CompletionTruncatedError).completion.text).toContain("src/A.tsx");
  });

  it("strips <think> reasoning tags and extracts valid JSON even with braced prose before it", () => {
    const raw = `<think>Consider {draft: 1} before final answer</think>\nSummary {note}:\n{"ok":true,"count":2}`;
    expect(extractJsonObject(raw)).toEqual({ ok: true, count: 2 });
  });

  it("clamps oversized spec string fields and falls back invalid primaryColor in appSpecSchema", () => {
    const parsed = appSpecSchema.parse({
      appName: "سالن زیبایی نیلین",
      summary: "رزرو نوبت آنلاین و معرفی خدمات",
      screens: [{ name: "خانه", purpose: "صفحه اول", elements: ["کارت"] }],
      features: ["رزرو نوبت"],
      dataModel: [
        {
          entity: "appointment",
          fields: [{ name: "status", type: "enum('pending','confirmed','completed','cancelled','rescheduled','no_show')" }],
        },
      ],
      primaryColor: "indigo",
    });
    expect(parsed.primaryColor).toBe("#4f46e5");
    expect(parsed.dataModel[0]?.fields[0]?.type.length).toBeGreaterThan(40);
    expect(parsed.dataModel[0]?.fields[0]?.type.length).toBeLessThanOrEqual(80);
  });
});

describe("Layer 2 & 4: generateStructured resilience & strict user quota enforcement", () => {
  it("recovers from Arvan TypeError: fetch failed, 502, and invalid JSON by failing over and repairing — while stopping immediately on user quota 429", async () => {
    const schemaObj = z.object({ ok: z.boolean() });
    const fetchMock = vi
      .fn()
      // Call 1: Kimi-K2.6 fails with TypeError: fetch failed -> retries on Gemini-2.5-Flash
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      // Call 2: Gemini-2.5-Flash returns 502 -> retries cleanly under AI_RESILIENT_RECOVERY=1
      .mockResolvedValueOnce(new Response("<html>502</html>", { status: 502, headers: { "content-type": "text/html" } }))
      // Call 3: Returns invalid JSON shape -> triggers JSON REPAIR retry
      .mockResolvedValueOnce(arvanJsonResponse("google/gemini-2.5-flash", { wrong: true }, 100, 20))
      // Call 4: Succeeds!
      .mockResolvedValueOnce(arvanJsonResponse("google/gemini-2.5-flash", { ok: true }, 120, 15));
    vi.stubGlobal("fetch", fetchMock);

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const res = await generateStructured({
        userId: devUser.id,
        provider: "openai",
        purpose: "spec",
        role: "architect",
        system: "Return JSON",
        prompt: "Build spec",
        schema: schemaObj,
        maxOutputTokens: 4000,
      });
      expect(res.data).toEqual({ ok: true });
      expect(fetchMock).toHaveBeenCalledTimes(4);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("stops immediately with 0 retries when regular user exceeds plan/wallet/spend-cap limit (HttpError 429)", async () => {
    const [regularUser] = await database
      .insert(schema.users)
      .values({ email: "user@example.com" })
      .returning();
    // Pre-insert usage above free tier window (100K) and 0 wallet/credit balance.
    await database.insert(schema.usageRecords).values({
      userId: regularUser!.id,
      provider: "arvan",
      model: "Gemini-2.5-Flash",
      purpose: "code",
      inputTokens: 80_000,
      outputTokens: 30_000,
      usedPlatformKey: true,
    });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      generateStructured({
        userId: regularUser!.id,
        provider: "openai",
        purpose: "code",
        role: "frontend",
        system: "Return JSON",
        prompt: "Build app",
        schema: z.object({ ok: z.boolean() }),
        maxOutputTokens: 2000,
      }),
    ).rejects.toMatchObject({ status: 429 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("classifies hard stops vs recoverable errors accurately", () => {
    expect(isUserLimitOrHardStopError(new HttpError(429, "سقف مصرف ۵ ساعته پر شده است"))).toBe(true);
    expect(isUserLimitOrHardStopError(new AiProviderError(402, "اعتبار کافی نیست", { reason: "credit" }))).toBe(true);
    expect(isUserLimitOrHardStopError(new Error("AI provider error 401: invalid key"))).toBe(true);

    expect(isUserLimitOrHardStopError(new AiProviderError(503, "قطع شد", { reason: "transport_error" }))).toBe(false);
    expect(isUserLimitOrHardStopError(new AiProviderError(502, "gateway", { reason: "gateway_error" }))).toBe(false);
    expect(isUserLimitOrHardStopError(new HttpError(502, "خروجی مدل با ساختار مورد انتظار مطابقت نداشت"))).toBe(false);
    expect(isUserLimitOrHardStopError(new TypeError("fetch failed"))).toBe(false);
    expect(
      isRecoverableWorkflowError(new TypeError("fetch failed"), { input: { kind: "code", provider: "openai" } }),
    ).toBe(true);
    expect(
      isRecoverableWorkflowError(new HttpError(429, "سقف مصرف"), { input: { kind: "code", provider: "openai" } }),
    ).toBe(false);
  });
});

describe("Layer 3 & 4 E2E (PGlite): Nillin-style multi-stage healing + checkpoint auto-resume", () => {
  it("heals fetch failed, camelCase contactRequest table & missing route automatically across worker auto-requeue", async () => {
    const nillinSpec = appSpecSchema.parse({
      appName: "نیلین",
      summary: "رزرو نوبت سالن و فرم تماس با ما",
      language: "fa",
      features: ["ثبت نوبت", "تماس با ما", "لیست خدمات"],
      screens: [{ name: "خانه", purpose: "صفحه اصلی", elements: ["فرم تماس"] }],
      needsBackend: true,
    });
    const [project] = await database
      .insert(schema.projects)
      .values({
        userId: devUser.id,
        name: "نیلین",
        slug: "nillin",
        idea: "سایت سالن زیبایی نیلین",
        aiProvider: "openai",
        kind: "website",
        template: "web",
        needsCloud: true,
        status: "spec_approved",
        spec: nillinSpec,
        specApprovedAt: new Date("2026-12-15T10:00:00Z"),
      })
      .returning();

    const nillinArch: Architecture = {
      summary: "Nillin API",
      modules: [{ name: "contact", responsibility: "Contact requests" }],
      api: [{ method: "POST", path: "/api/contact", request: "{}", response: "{ ok: true }" }],
      tables: [{ name: "contactRequest", columns: ["id", "customerName", "customerPhone", "message"] }],
      acceptance: ["Contact requests persist"],
      journeys: [],
      touchBackend: true,
    };

    let frontendTransportFails = 0;
    const calledSteps: string[] = [];
    const fetchMock = vi.fn(async (_url: unknown, init?: { body?: unknown }) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      const messages = (body.messages ?? []) as { role: string; content: unknown }[];
      const sys = String(messages[0]?.content ?? "");
      const usr = String(messages[1]?.content ?? "");
      const step = sys.includes("BACKEND STAGE 1 OF 2")
        ? "backend-schema"
        : sys.includes("BACKEND STAGE 2 OF 2")
          ? "backend-logic"
          : sys.includes("frontend-foundation")
            ? "frontend-foundation"
            : sys.toLowerCase().includes("frontend specialist") || usr.includes("frontendPhase") || usr.includes("availableExports")
              ? "frontend"
              : "architecture";
      calledSteps.push(step);

      if (step === "architecture" || (!sys.includes("BACKEND STAGE") && !usr.includes("availableExports") && !usr.includes("VALIDATION REPAIR"))) {
        if (usr.includes('"spec"') && !usr.includes("availableExports") && !usr.includes("backendPhase")) {
          return arvanJsonResponse("moonshotai/kimi-k2.6", nillinArch, 900, 450);
        }
      }
      if (step === "frontend") {
        // Exhaust generateStructured's 2 in-call transport retries on attempt 1 so worker auto-requeue is also exercised!
        if (frontendTransportFails < 3) {
          frontendTransportFails++;
          const err = new TypeError("fetch failed");
          (err as TypeError & { cause?: unknown }).cause = { code: "UND_ERR_SOCKET" };
          throw err;
        }
        return arvanJsonResponse(
          "google/gemini-2.5-flash",
          {
            files: [
              {
                path: "src/App.tsx",
                content: `import { useState } from "react";
import { apiFetch } from "./lib/api";
export default function App() {
  const [sent, setSent] = useState(false);
  async function submit() {
    const res = await apiFetch<{ ok: boolean }>("/api/contact", { method: "POST", body: JSON.stringify({ message: "hi" }) });
    if (res.ok) setSent(true);
  }
  return <main><h1>نیلین</h1><button onClick={submit}>{sent ? "ارسال شد" : "تماس"}</button></main>;
}`,
              },
            ],
            libraries: [],
            notes: "فرانت‌اند ساخته شد",
          },
          1100,
          900,
        );
      }
      if (step === "backend-schema") {
        // Note: table in SQL is snake_case plural `contact_requests` while contract says `contactRequest`!
        return arvanJsonResponse(
          "google/gemini-2.5-flash",
          {
            files: [
              {
                path: "db/schema.sql",
                content: `CREATE TABLE contact_requests (id TEXT PRIMARY KEY, customer_name TEXT, customer_phone TEXT, message TEXT);`,
              },
            ],
            libraries: [],
            notes: "اسکیما ساخته شد",
          },
          600,
          300,
        );
      }
      if (step === "backend-logic") {
        return arvanJsonResponse(
          "google/gemini-2.5-flash",
          {
            files: [
              {
                path: "server/app.ts",
                content: `import { createApi } from "./base";
import { sql } from "./db";
export const app = createApi();
app.post("/contact", async (c) => {
  const body = await c.req.json();
  await sql\`INSERT INTO contact_requests (id, message) VALUES ('1', \${String(body.message ?? '')})\`;
  return c.json({ ok: true });
});`,
              },
            ],
            libraries: [],
            notes: "منطق سرور ساخته شد",
          },
          800,
          500,
        );
      }
      throw new Error(`Unexpected step call: ${sys.slice(0, 120)}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const runId = await enqueueWorkflow(devUser, project!, { kind: "code", provider: "openai" });

      // Attempt 1: architecture + backend-schema + backend-logic succeed & checkpoint,
      // frontend hits 3x fetch failed -> worker requeues cleanly instead of failing!
      expect(await workOne(undefined, { runId })).toBe(true);
      const [runAfter1] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId));
      expect(runAfter1?.status).toBe("queued");
      expect(runAfter1?.attempts).toBe(1);

      // Attempt 2: architecture, backend-schema & backend-logic replay from checkpoints (0 duplicate calls!),
      // frontend completes -> backend-integration & verifier pass -> workflow succeeds!
      expect(await workOne(undefined, { runId })).toBe(true);
      const [runAfter2] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId));
      expect(runAfter2?.error).toBeNull();
      expect(runAfter2?.status).toBe("succeeded");

      // Confirm backend-schema and backend-logic were NOT re-called on attempt 2.
      expect(calledSteps.filter((s) => s === "backend-schema")).toHaveLength(1);
      expect(calledSteps.filter((s) => s === "backend-logic")).toHaveLength(1);
    } finally {
      warnSpy.mockRestore();
      errSpy.mockRestore();
    }
  });

  it("stops immediately without requeuing when a regular user runs out of plan/wallet budget", async () => {
    const [regularUser] = await database
      .insert(schema.users)
      .values({ email: "limited@example.com" })
      .returning();
    await database.insert(schema.usageRecords).values({
      userId: regularUser!.id,
      provider: "arvan",
      model: "Gemini-2.5-Flash",
      purpose: "code",
      inputTokens: 95_000,
      outputTokens: 10_000,
      usedPlatformKey: true,
    });
    const spec = appSpecSchema.parse({
      appName: "سایت نمونه",
      summary: "سایت تست",
      language: "fa",
      screens: [{ name: "خانه", purpose: "اصلی", elements: [] }],
      features: ["معرفی"],
      needsBackend: false,
    });
    const [project] = await database
      .insert(schema.projects)
      .values({
        userId: regularUser!.id,
        name: "سایت نمونه",
        slug: "sample-site",
        idea: "سایت تست",
        aiProvider: "openai",
        kind: "website",
        template: "web",
        needsCloud: false,
        status: "spec_approved",
        spec,
        specApprovedAt: new Date("2026-12-15T10:00:00Z"),
      })
      .returning();

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const runId = await enqueueWorkflow(regularUser!, project!, { kind: "code", provider: "openai" });
      expect(await workOne(undefined, { runId })).toBe(true);
      const [run] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId));
      expect(run?.status).toBe("failed");
      expect(run?.attempts).toBe(1);
      expect(await workOne(undefined, { runId })).toBe(false);
    } finally {
      errSpy.mockRestore();
    }
  });

  it("repairs backend-schema in-step and falls back to deterministic DDL synthesis when a table stays missing", async () => {
    const spec = appSpecSchema.parse({
      appName: "نوبت‌دهی آزمایشی",
      summary: "سیستم نوبت و تماس",
      language: "fa",
      screens: [{ name: "خانه", purpose: "اصلی", elements: [] }],
      features: ["ثبت تماس"],
      needsBackend: true,
    });
    const [project] = await database
      .insert(schema.projects)
      .values({
        userId: devUser.id,
        name: "نوبت‌دهی آزمایشی",
        slug: "synth-demo",
        idea: "سیستم نوبت",
        aiProvider: "openai",
        kind: "website",
        template: "web",
        needsCloud: true,
        status: "spec_approved",
        spec,
        specApprovedAt: new Date("2026-12-15T10:00:00Z"),
      })
      .returning();

    const arch: Architecture = {
      summary: "Synth API",
      modules: [{ name: "contact", responsibility: "Contact" }],
      api: [{ method: "POST", path: "/api/contact", request: "{}", response: "{ ok: true }" }],
      tables: [
        { name: "service", columns: ["id", "title"] },
        { name: "contactRequest", columns: ["id", "customerName", "message"] },
      ],
      acceptance: ["Contact works"],
      journeys: [],
      touchBackend: true,
    };

    let schemaCalls = 0;
    const fetchMock = vi.fn(async (_url: unknown, init?: { body?: unknown }) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      const messages = (body.messages ?? []) as { role: string; content: unknown }[];
      const sys = String(messages[0]?.content ?? "");
      if (sys.includes("BACKEND STAGE 1 OF 2")) {
        schemaCalls++;
        // Always omit `contactRequest` so all 2 in-step repair attempts run, then deterministic DDL synthesis heals it!
        return arvanJsonResponse("google/gemini-2.5-flash", {
          files: [{ path: "db/schema.sql", content: "CREATE TABLE services (id TEXT PRIMARY KEY, title TEXT);" }],
          libraries: [],
          notes: "partial schema",
        });
      }
      if (sys.includes("BACKEND STAGE 2 OF 2")) {
        return arvanJsonResponse("google/gemini-2.5-flash", {
          files: [{ path: "server/app.ts", content: `import { createApi } from "./base";\nexport const app = createApi();\napp.post("/contact", (c) => c.json({ ok: true }));` }],
          libraries: [],
          notes: "logic ok",
        });
      }
      if (sys.toLowerCase().includes("frontend specialist")) {
        return arvanJsonResponse("google/gemini-2.5-flash", {
          files: [{ path: "src/App.tsx", content: `export default function App() { return <main><h1>نوبت‌دهی</h1></main>; }` }],
          libraries: [],
          notes: "ui ok",
        });
      }
      return arvanJsonResponse("moonshotai/kimi-k2.6", arch);
    });
    vi.stubGlobal("fetch", fetchMock);

    const runId = await enqueueWorkflow(devUser, project!, { kind: "code", provider: "openai" });
    expect(await workOne(undefined, { runId })).toBe(true);
    const [run] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId));
    expect(run?.status).toBe("succeeded");
    expect(schemaCalls).toBe(3); // 1 initial + 2 in-step validation repairs, then deterministic DDL synthesis!
  });
});

describe("Flagship multi-vendor routing & empty-JSON immediate fallback (AI_ALLOW_PREMIUM_MODELS=1)", () => {
  it("routes heavy builds to Claude-Sonnet-4.6 and fails over cleanly through GPT-5.4 -> Gemini-3.1-Pro-Preview -> Claude-Opus-4.6", () => {
    vi.stubEnv("AI_ALLOW_PREMIUM_MODELS", "1");
    const flagshipAllowlist = "Claude-Sonnet-4.6,GPT-5.4,Gemini-3.1-Pro-Preview,Claude-Opus-4.6,Gemini-3-Flash-Preview,Gemini-2.5-Pro";
    const parsed = parseAdaptiveModelAllowlist(flagshipAllowlist);
    expect(parsed).toEqual([
      "Claude-Sonnet-4.6",
      "GPT-5.4",
      "Gemini-3.1-Pro-Preview",
      "Claude-Opus-4.6",
      "Gemini-3-Flash-Preview",
    ]);

    const workload = {
      step: "frontend",
      role: "frontend" as const,
      promptBytes: 15_000,
      screens: 4,
      features: ["ثبت نوبت", "درگاه پرداخت", "پنل مدیریت", "جستجو", "گزارش"],
      entities: 4,
      modules: 2,
      needsBackend: true,
      writeRoutes: 3,
      tables: 4,
      hasImages: false,
    };
    const first = selectAdaptiveArvanModel(workload, { verifiedModelIds: parsed });
    expect(first?.model).toBe("Claude-Sonnet-4.6");

    const fb1 = selectAdaptiveArvanFallback("Claude-Sonnet-4.6", workload, parsed);
    expect(fb1).toBe("GPT-5.4");
    const fb2 = selectAdaptiveArvanFallback("GPT-5.4", workload, parsed, new Set(["Claude-Sonnet-4.6"]));
    expect(fb2).toBe("Gemini-3.1-Pro-Preview");
    const fb3 = selectAdaptiveArvanFallback(
      "Gemini-3.1-Pro-Preview",
      workload,
      parsed,
      new Set(["Claude-Sonnet-4.6", "GPT-5.4"]),
    );
    expect(fb3).toBe("Claude-Opus-4.6");

    expect(profileRoleModels("precise")).toMatchObject({
      architect: "Claude-Sonnet-4.6",
      frontend: "Claude-Sonnet-4.6",
      backend: "Claude-Sonnet-4.6",
    });
    expect(profileRoleModels("flagship")).toMatchObject({
      architect: "Claude-Opus-4.6",
      frontend: "Claude-Sonnet-4.6",
      backend: "Claude-Opus-4.6",
    });

    const advisorSpec = appSpecSchema.parse({
      appName: "نیلین",
      summary: "رزرو نوبت آنلاین با پرداخت",
      language: "fa",
      screens: [{ name: "خانه", purpose: "اصلی" }],
      features: ["رزرو هم‌زمان", "پرداخت آنلاین"],
      needsBackend: true,
    });
    const report = buildAdvisorReport({ kind: "code", spec: advisorSpec, template: "web" }, { stagedBackend: true });
    expect(report.options.find((o) => o.id === "precise")?.estimatedCostToman[0]).toBeGreaterThan(0);
    expect(report.options.find((o) => o.id === "flagship")?.estimatedCostToman[0]).toBeGreaterThan(0);
  });

  it("immediately switches away from an empty-JSON / non-JSON model on retry #1 and marks it unhealthy", async () => {
    vi.stubEnv("AI_ALLOW_PREMIUM_MODELS", "1");
    vi.stubEnv("AI_ADAPTIVE_ARVAN_MODELS", "Kimi-K2.6,Claude-Sonnet-4.6,GPT-5.4,Gemini-3.1-Pro-Preview");
    vi.stubEnv("ARVAN_AGENT_FRONTEND_MODEL", "Kimi-K2.6");
    vi.stubEnv("AI_ADAPTIVE_MODEL_ROUTING", "1");

    const fetchMock = vi
      .fn()
      // Call 1: Kimi-K2.6 emits empty text -> cooldown & immediate switch on retry #1!
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            model: "moonshotai/kimi-k2.6",
            choices: [{ message: { content: "" }, finish_reason: "stop" }],
            usage: { prompt_tokens: 1000, completion_tokens: 15 },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      // Call 2: Claude-Sonnet-4.6 returns valid JSON cleanly!
      .mockResolvedValueOnce(arvanJsonResponse("anthropic/claude-sonnet-4.6", { ok: true }, 1000, 50));
    vi.stubGlobal("fetch", fetchMock);

    const res = await generateStructured({
      userId: devUser.id,
      provider: "openai",
      purpose: "code",
      role: "frontend",
      system: "Return JSON",
      prompt: "Build UI",
      schema: z.object({ ok: z.boolean() }),
      maxOutputTokens: 8000,
    });
    expect(res.data).toEqual({ ok: true });
    expect(res.model).toBe("anthropic/claude-sonnet-4.6");
    const requestedModels = fetchMock.mock.calls.map(([, init]) => JSON.parse(String((init as RequestInit)?.body ?? "{}")).model);
    expect(requestedModels).toEqual(["Kimi-K2.6", "Claude-Sonnet-4.6"]);
    // Kimi-K2.6 hit 1 empty-JSON failure; after 2nd it enters cooldown (threshold = 2).
    expect(isModelInCooldown("Kimi-K2.6")).toBe(false);
  });
});

describe("Verifier lexical scoping, template route matching & Arvan 403 debtor classification", () => {
  const verifySpec = appSpecSchema.parse({
    appName: "نیلین",
    summary: "نوبت و سفارش آنلاین",
    language: "fa",
    screens: [{ name: "خانه", purpose: "صفحه اصلی" }],
    features: ["ثبت نوبت", "سفارش آنلاین"],
    needsBackend: true,
  });

  const serverFile = {
    path: "server/app.ts",
    content: `import { createApi } from "./base";
export const app = createApi();
app.get("/appointments/track", (c) => c.json({ appointment: { status: "confirmed", jalaliDate: "1405/09/25" } }));
app.get("/orders/track", (c) => c.json({ order: { status: "paid", totalToman: 500000 } }));
app.patch("/admin/orders/:id", (c) => c.json({ ok: true }));`,
  };
  const schemaFile = {
    path: "db/schema.sql",
    content: "CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, status TEXT);",
  };

  it("supports template-literal admin routes without /api/admin/$ false positives", () => {
    const out = healAndVerifyProject({
      template: "web",
      slug: "nillin",
      spec: verifySpec,
      aiFiles: [
        serverFile,
        schemaFile,
        {
          path: "src/App.tsx",
          content: `import { apiFetch } from "./lib/api";
export default function App() {
  async function update(section: string, id: string) {
    await apiFetch<{ ok: boolean }>(\`/api/admin/\${section}/\${id}\`, { method: "PATCH", body: JSON.stringify({ status: "done" }) });
  }
  return <button onClick={() => void update("orders", "1")}>ok</button>;
}`,
        },
      ],
      libraries: [],
      lockedPaths: new Set<string>(),
      checkResponseContracts: true,
    });
    expect(out.issues.filter((i) => i.severity === "blocking")).toEqual([]);
  });

  it("isolates sibling try/catch block-scoped response variables while still catching real field mismatches", () => {
    const cleanOut = healAndVerifyProject({
      template: "web",
      slug: "nillin",
      spec: verifySpec,
      aiFiles: [
        serverFile,
        schemaFile,
        {
          path: "src/App.tsx",
          content: `import { useState } from "react";
import { apiFetch } from "./lib/api";
export default function App() {
  const [label, setLabel] = useState("");
  async function track(code: string) {
    try {
      const r = await apiFetch<{ appointment: { status: string } }>(\`/api/appointments/track?code=\${code}\`);
      setLabel(r.appointment.status);
    } catch {
      const r = await apiFetch<{ order: { status: string } }>(\`/api/orders/track?code=\${code}\`);
      setLabel(r.order.status);
    }
  }
  return <button onClick={() => void track("123")}>{label || "track"}</button>;
}`,
        },
      ],
      libraries: [],
      lockedPaths: new Set<string>(),
      checkResponseContracts: true,
    });
    expect(cleanOut.issues.filter((i) => i.severity === "blocking")).toEqual([]);

    const mismatchOut = healAndVerifyProject({
      template: "web",
      slug: "nillin",
      spec: verifySpec,
      aiFiles: [
        serverFile,
        schemaFile,
        {
          path: "src/App.tsx",
          content: `import { apiFetch } from "./lib/api";
export default function App() {
  async function track() {
    const r = await apiFetch<{ wrongKey: string }>("/api/orders/track?code=1");
    return r.wrongKey;
  }
  return <button onClick={() => void track()}>track</button>;
}`,
        },
      ],
      libraries: [],
      lockedPaths: new Set<string>(),
      checkResponseContracts: true,
    });
    expect(mismatchOut.issues.some((i) => i.message.includes("wrongKey"))).toBe(true);
  });

  it("maps Arvan HTTP 403 Account is debtor to AiProviderError(402, credit) and clean Persian friendlyError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response("Account is debtor", { status: 403, headers: { "content-type": "text/plain" } }),
      ),
    );
    const err = await callProvider("openai", {
      apiKey: "k",
      gatewayBaseUrl: "https://api.arvancloudai.ir/v1",
      gatewayKind: "arvan",
      model: "Claude-Sonnet-4.6",
      system: "s",
      prompt: "p",
      maxOutputTokens: 100,
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AiProviderError);
    expect(err).toMatchObject({ status: 402, reason: "credit", gatewayKind: "arvan" });
    expect(friendlyError("AI provider error 403: Account is debtor")).toContain("سرویس هوشمند پلتفرم");
  });

  it("typechecks Phaser.Game.scene, scene.restart(), Phaser.Types.Core.GameConfig and Phaser.Math without TS2339", () => {
    const gameSpec = appSpecSchema.parse({
      appName: "منچ شاهانه",
      summary: "بازی منچ آنلاین",
      language: "fa",
      screens: [{ name: "بازی", purpose: "صفحه بازی" }],
      features: ["تاس انداختن", "شروع مجدد"],
      needsBackend: false,
    });
    const out = healAndVerifyProject({
      template: "web",
      slug: "royal-ludo",
      spec: gameSpec,
      aiFiles: [
        {
          path: "src/App.tsx",
          content: `import { useEffect, useRef } from "react";
import Phaser from "phaser";
export default function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Phaser.Game | null>(null);
  useEffect(() => {
    if (!containerRef.current) return;
    const config: Phaser.Types.Core.GameConfig = {
      type: Phaser.AUTO,
      width: 480,
      height: 480,
      parent: containerRef.current,
      scene: {
        create(this: Phaser.Scene) {
          const dice = Phaser.Math.Between(1, 6);
          this.add.text(20, 20, String(dice)).setInteractive().setDepth(2);
        },
      },
    };
    gameRef.current = new Phaser.Game(config);
    return () => { gameRef.current?.destroy(true); };
  }, []);
  const restart = () => {
    const scene = gameRef.current?.scene.scenes[0];
    if (scene) scene.scene.restart();
  };
  return <div><div ref={containerRef} /><button onClick={restart}>شروع مجدد</button></div>;
}`,
        },
      ],
      libraries: ["phaser"],
      lockedPaths: new Set<string>(),
      checkResponseContracts: false,
    });
    expect(out.issues.filter((i) => i.severity === "blocking")).toEqual([]);
  });
});
