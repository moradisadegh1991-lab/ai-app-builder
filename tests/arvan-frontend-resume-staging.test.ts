import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { and, eq } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { CLASS_API, CLASS_BACKEND, CLASS_SCHEMA, CLASS_UI } from "./fixtures/class-capacity-demo";
import { buildLivePreviewHtml } from "../src/lib/preview/bundle";
import * as schema from "../src/lib/db/schema";
import { enqueueWorkflow, resumeWorkflow } from "../src/lib/workflows/queue";
import { workOne } from "../src/lib/workflows/worker";
import { PRIMARY_DEVELOPER_EMAIL } from "../src/lib/platform/config";
import { appSpecSchema } from "../src/lib/spec";
import { COMMERCIAL_BLUEPRINTS } from "../src/lib/blueprints";
import { FRONTEND_SCREENS_MAX_OUTPUT_TOKENS } from "../src/lib/agents/orchestrator";

const h = vi.hoisted(() => ({ database: null as unknown }));
vi.mock("../src/lib/db", async () => ({
  db: () => h.database,
  schema: await import("../src/lib/db/schema"),
}));

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let devUser: schema.User;

function arvanJsonResponse(model: string, payload: unknown, promptTokens = 1200, completionTokens = 2400) {
  return new Response(
    JSON.stringify({
      model,
      choices: [{ message: { content: JSON.stringify(payload) }, finish_reason: "stop" }],
      usage: { prompt_tokens: promptTokens, completion_tokens: completionTokens },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

const fullstackRichSpec = appSpecSchema.parse({
  appName: "مدیریت کار تیمی",
  summary: "سامانه مدیریت پروژه‌ها و وظایف تیمی با گزارش پیشرفت",
  language: "fa",
  features: [
    "ثبت و ویرایش وظایف",
    "فیلتر بر اساس وضعیت",
    "تقویم سررسید شمسی",
    "گزارش عملکرد تیم",
    "جستجوی سریع کارها",
    "اعلان کارهای فوری",
  ],
  screens: [
    { name: "داشبورد", purpose: "نمای کلی آمار کارها", elements: ["کارت آمار", "لیست فوری"] },
    { name: "وظایف", purpose: "مدیریت لیست کارها", elements: ["فرم ثبت", "فیلتر وضعیت"] },
    { name: "تیم", purpose: "اعضای تیم و تخصیص", elements: ["لیست اعضا"] },
    { name: "گزارش", purpose: "خلاصه عملکرد", elements: ["خلاصه عددی"] },
  ],
  needsBackend: true,
});

const offlineRichSpec = appSpecSchema.parse({
  appName: "ایده‌یار",
  summary: "اپلیکیشن ثبت، اولویت‌بندی و پیگیری ایده‌ها و پروژه‌های شخصی",
  language: "fa",
  features: [
    "ثبت سریع ایده",
    "دسته‌بندی موضوعی",
    "امتیازدهی اولویت",
    "فیلتر وضعیت",
    "جستجوی فوری",
    "چک‌لیست مراحل اجرا",
    "یادآور شمسی",
    "خروجی خلاصه",
    "نشانه‌گذاری منتخب",
    "آمار پیشرفت",
  ],
  screens: [
    { name: "خانه", purpose: "خلاصه ایده‌ها و آمار", elements: ["کارت آمار", "دکمه ثبت"] },
    { name: "ایده‌ها", purpose: "فهرست و فیلتر ایده‌ها", elements: ["جستجو", "لیست ایده"] },
    { name: "جزئیات", purpose: "چک‌لیست و یادداشت ایده", elements: ["چک‌لیست", "ویرایش"] },
    { name: "تنظیمات", purpose: "تنظیمات و ماژول‌ها", elements: ["تنظیمات حساب"] },
  ],
  businessModules: ["telegram-bale-alerts", "payment-gateway", "seo-pack", "otp-admin"],
  needsBackend: false,
});

const archOutput = {
  summary: "Team task API",
  modules: [{ name: "tasks", responsibility: "Manage team tasks" }],
  api: [{ method: "GET", path: "/api/tasks", request: "", response: "Task[]" }],
  tables: [{ name: "tasks", columns: ["id serial primary key", "title text not null"] }],
  acceptance: ["Tasks load cleanly"],
  journeys: [],
};

const backendOutput = {
  files: [
    {
      path: "server/app.ts",
      content: `import { createApi } from "./base";\nexport const app = createApi();\napp.get("/tasks", (c) => c.json([]));`,
    },
    {
      path: "db/schema.sql",
      content: "CREATE TABLE IF NOT EXISTS tasks (id serial primary key, title text not null);",
    },
  ],
  libraries: [],
  notes: "بک‌اند آماده شد",
};

const foundationOutput = {
  files: [
    {
      path: "src/types.ts",
      content: `export interface Item { id: string; title: string; status: "open" | "done"; }`,
    },
    {
      path: "src/data/seed.ts",
      content: `import type { Item } from "../types";\nexport const INITIAL_ITEMS: Item[] = [{ id: "1", title: "ایده اول", status: "open" }];`,
    },
    {
      path: "src/components/Layout.tsx",
      content: `import type { ReactNode } from "react";\nexport function Layout({ title, children }: { title: string; children: ReactNode }) {\n  return <div dir="rtl"><header><h1>{title}</h1></header><main>{children}</main></div>;\n}`,
    },
  ],
  libraries: [],
  notes: "پایه رابط کاربری ساخته شد",
};

const fullstackScreensOutput = {
  files: [
    {
      path: "src/App.tsx",
      content: `import { useEffect, useState } from "react";\nimport { apiFetch } from "./lib/api";\nimport { Layout } from "./components/Layout";\nimport { INITIAL_APP_RECORDS } from "./data/seed";\nimport type { AppRecord } from "./types";\nexport default function App() {\n  const [items, setItems] = useState<AppRecord[]>(INITIAL_APP_RECORDS);\n  useEffect(() => { void apiFetch<AppRecord[]>("/api/tasks").then((rows) => { if (Array.isArray(rows) && rows.length) setItems(rows); }).catch(() => undefined); }, []);\n  return <Layout title="مدیریت کار تیمی"><ul>{items.map((item) => <li key={item.id}>{item.title}</li>)}</ul></Layout>;\n}`,
    },
  ],
  libraries: [],
  notes: "صفحات فرانت‌اند ساخته شد",
};

const offlineScreensOutput = {
  files: [
    {
      path: "src/App.tsx",
      content: `import { useState } from "react";\nimport { Layout } from "./components/Layout";\nimport { INITIAL_APP_RECORDS } from "./data/seed";\nimport type { AppRecord } from "./types";\nexport default function App() {\n  const [items] = useState<AppRecord[]>(INITIAL_APP_RECORDS);\n  return <Layout title="ایده‌یار"><ul>{items.map((item) => <li key={item.id}>{item.title}</li>)}</ul></Layout>;\n}`,
    },
  ],
  libraries: [],
  notes: "صفحات ایده‌یار ساخته شد",
};

function classifyCall(body: { model: string; max_tokens: number; messages: { role: string; content: string }[] }) {
  const sys = body.messages.find((m) => m.role === "system")?.content ?? "";
  if (sys.includes("API & Database Contract Architect")) return "architecture";
  if (sys.includes("BACKEND STAGE 1 OF 2 (DATA & SCHEMA ONLY)")) return "backend-schema";
  if (sys.includes("BACKEND STAGE 2 OF 2 (SERVER LOGIC ONLY)")) return "backend-logic";
  if (sys.includes("Lead Backend Engineer")) return "backend";
  if (sys.includes("PHASE 1 OF 2 (FOUNDATION ONLY)")) return "frontend-foundation";
  if (sys.includes("PHASE 2 OF 2 (SCREENS & ENTRY)")) return "frontend";
  if (sys.includes("Lead Frontend Engineer")) return "frontend";
  return "other";
}

function canonicalArvanId(model: string): string {
  if (model === "Gemini-3.1-Pro-Preview") return "google/gemini-3.1-pro-preview";
  if (model === "Gemini-2.5-Pro") return "google/gemini-2.5-pro";
  if (model === "Kimi-K2.6") return "moonshotai/kimi-k2.6";
  if (model === "Gemini-2.5-Flash") return "google/gemini-2.5-flash";
  return model;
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
  await client.exec("DELETE FROM ai_tariffs; DELETE FROM rate_limits; DELETE FROM users;");
  [devUser] = await database.insert(schema.users).values({ email: PRIMARY_DEVELOPER_EMAIL }).returning();
  vi.stubEnv("AI_GATEWAY_KIND", "arvan");
  vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
  vi.stubEnv("AI_GATEWAY_API_KEY", "test-arvan-secret-key");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Arvan staging: resumable split frontend + ambiguous timeout protection (fake gateway)", () => {
  it.each(["womens-salon-booking", "mens-barbershop-booking"])("registers %s as a cloud booking website preset", (id) => {
    const matches = COMMERCIAL_BLUEPRINTS.filter((blueprint) => blueprint.id === id);
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ kind: "website", needsCloud: true });
    expect(matches[0]!.idea).toContain("رزروهای هم‌پوشان");
    expect(matches[0]!.idea).toContain("پنل مدیر");
  });

  it.each([
    { domain: "salon", name: "نوبت‌دهی آزمایشی", features: ["رزرو هم‌زمان"] },
    { domain: "education", name: "ثبت‌نام کلاس", features: ["ثبت‌نام دوره", "ظرفیت محدود کلاس"] },
  ])("chooses non-GPT/non-Claude models per staged step for $domain and splits backend into validated checkpoints", async ({ domain, name, features }) => {
    vi.stubEnv("AI_ADAPTIVE_MODEL_ROUTING", "1");
    // Even if GPT/Claude appear in the allowlist, adaptive routing must exclude them.
    vi.stubEnv("AI_ADAPTIVE_ARVAN_MODELS", "Gemini-2.5-Flash,GPT-5.4,Claude-Sonnet-4.6,Kimi-K2.6,Gemini-2.5-Pro,Gemini-3.1-Pro-Preview");
    const [project] = await database.insert(schema.projects).values({
      userId: devUser!.id,
      name,
      slug: `adaptive-${domain}`,
      idea: features.join("، "),
      aiProvider: "openai",
      kind: "website",
      template: "web",
      needsCloud: true,
      status: "spec_approved",
      spec: { ...fullstackRichSpec, features },
      specApprovedAt: new Date("2026-12-05T10:00:00Z"),
    }).returning();
    const seen: Record<string, string> = {};
    vi.stubGlobal("fetch", vi.fn(async (_url: unknown, init?: { body?: unknown }) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      const step = classifyCall(body);
      if (seen[step]) throw new Error(`Unexpected repeated step: ${step}`);
      seen[step] = body.model;
      const canonical = canonicalArvanId(body.model);
      if (step === "architecture") return arvanJsonResponse(canonical, archOutput, 900, 450);
      if (step === "backend-schema") return arvanJsonResponse(canonical, {
        files: [{ path: "db/schema.sql", content: backendOutput.files[1]!.content }],
        libraries: [],
        notes: "اسکیما آماده شد",
      }, 800, 400);
      if (step === "backend-logic") return arvanJsonResponse(canonical, {
        files: [{ path: "server/app.ts", content: backendOutput.files[0]!.content }],
        libraries: [],
        notes: "منطق سرور آماده شد",
      }, 1200, 900);
      if (step === "frontend") return arvanJsonResponse(canonical, fullstackScreensOutput, 2500, 2200);
      throw new Error(`Unexpected gateway step: ${step}`);
    }));

    const runId = await enqueueWorkflow(devUser!, project!, { kind: "code", provider: "openai" });
    expect(await workOne(undefined, { runId })).toBe(true);
    expect(seen).toEqual({
      architecture: "Kimi-K2.6",
      frontend: "Gemini-2.5-Flash",
      "backend-schema": "Kimi-K2.6",
      "backend-logic": "Kimi-K2.6",
    });
    expect(Object.values(seen).every((m) => !/gpt|claude/i.test(m))).toBe(true);
    const [run] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId));
    expect(run?.status).toBe("succeeded");
    const tasks = await database.select().from(schema.agentTasks).where(eq(schema.agentTasks.runId, runId));
    expect(Object.fromEntries(tasks.map((t) => [t.key, t.status]))).toMatchObject({
      architecture: "succeeded",
      "backend-schema": "succeeded",
      "backend-logic": "succeeded",
      "backend-integration": "succeeded",
      frontend: "succeeded",
    });
  });

  it.each(["valid", "missing-final-brace", "bad-jsx-then-resume", "capacity-gate-pass", "capacity-gate-fail"] as const)("builds the class sample (%s) and admits only one claimant for the last seat", async (scenario) => {
    vi.stubEnv("AI_ADAPTIVE_MODEL_ROUTING", "1");
    vi.stubEnv("AI_ADAPTIVE_ARVAN_MODELS", "Gemini-2.5-Flash,Kimi-K2.6,Gemini-2.5-Pro,Gemini-3.1-Pro-Preview");
    const useCapacityGate = scenario.startsWith("capacity-gate-");
    if (useCapacityGate) vi.stubEnv("AI_CAPACITY_ACCEPTANCE", "1");
    const classSpec = appSpecSchema.parse({
      appName: "کلاس نمونه",
      summary: "معرفی مدرس و ثبت‌نام کارگاه",
      language: "fa",
      features: ["ثبت‌نام دوره", "ظرفیت محدود کلاس"],
      screens: [{ name: "ثبت‌نام کلاس", purpose: "معرفی کارگاه و ثبت‌نام", elements: ["نام مدرس", "فرم ثبت‌نام"] }],
      needsBackend: true,
    });
    const [project] = await database.insert(schema.projects).values({
      userId: devUser!.id,
      name: classSpec.appName,
      slug: "class-capacity-e2e",
      idea: "ثبت‌نام کلاس با ظرفیت محدود",
      aiProvider: "openai",
      kind: "website",
      template: "web",
      needsCloud: true,
      status: "spec_approved",
      spec: classSpec,
      specApprovedAt: new Date("2026-12-05T10:00:00Z"),
    }).returning();
    const probe = {
      readPath: "/api/classes",
      remainingPath: ["0", "remaining"],
      writePath: "/api/classes/1/enroll",
      setup: [],
      contenders: [{ name: "الف", contact: "09000000001" }, { name: "ب", contact: "09000000002" }],
    };
    const seen: Record<string, string> = {};
    let malformed = scenario === "bad-jsx-then-resume";
    const badComponent = { path: "src/components/RegistrationForm.tsx", content: "export default function Form() { return <span>ثبت‌نام</div>; }" };
    const screenWithoutBrace = {
      path: "src/screens/GameTableScreen.tsx",
      content: "export default function GameTableScreen() {\n  return <main>حکم</main>;",
    };
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: unknown, init?: { body?: unknown }) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      const step = classifyCall(body);
      if (seen[step] && !(scenario === "bad-jsx-then-resume" && step === "frontend" && !malformed)) throw new Error(`Unexpected repeated step: ${step}`);
      calls.push(step);
      seen[step] = body.model;
      const canonical = canonicalArvanId(body.model);
      if (step === "architecture") return arvanJsonResponse(canonical, {
        summary: "Class registration with capacity",
        modules: [{ name: "enrollment", responsibility: "Atomically claim available seats" }],
        api: [
          { method: "GET", path: "/api/classes", request: "", response: { id: "number", title: "string", remaining: "number" } },
          {
            method: "POST",
            path: "/api/classes/:id/enroll",
            request: { name: "string", contact: "string" },
            response: { "201": { code: "ENROLLED", id: "string" }, "409": { code: "CLASS_FULL" } },
          },
        ],
        tables: [
          { name: "classes", columns: ["id integer primary key", "capacity integer", "enrolled integer"] },
          { name: "registrations", columns: ["id bigint primary key", "class_id integer"] },
        ],
        acceptance: ["Exactly one last-seat claim succeeds"],
        journeys: [],
        ...(useCapacityGate ? { capacityProbe: probe } : {}),
      }, 900, 450);
      if (step === "backend-schema") return arvanJsonResponse(canonical, {
        files: [{ path: "db/schema.sql", content: CLASS_SCHEMA }], libraries: [], notes: "اسکیما آماده شد",
      }, 700, 500);
      if (step === "backend-logic") return arvanJsonResponse(canonical, {
        files: [{ path: "server/app.ts", content: CLASS_API }, { path: "server/enrollment.ts", content: CLASS_BACKEND }],
        libraries: [],
        notes: "ثبت‌نام آماده شد",
      }, 1200, 1000);
      if (step === "frontend") return arvanJsonResponse(canonical, {
        files: [
          { path: "src/App.tsx", content: CLASS_UI },
          ...(malformed ? [badComponent] : []),
          ...(scenario === "missing-final-brace" ? [screenWithoutBrace] : []),
        ], libraries: [], notes: "صفحهٔ کلاس آماده شد",
      }, 2500, 2200);
      throw new Error(`Unexpected gateway step: ${step}`);
    }));

    const runId = await enqueueWorkflow(devUser!, project!, {
      kind: "code", provider: "openai",
      runOverrides: { maxGatewayCalls: malformed ? 5 : 4, disableAutoRetry: true, disableAutoFallback: true },
    });
    const verify = vi.fn(async () => ({
      status: scenario === "capacity-gate-fail" ? "failed" as const : "passed" as const,
      checks: [{ name: "last-seat-capacity", status: scenario === "capacity-gate-fail" ? "failed" as const : "passed" as const, detail: "capacity fixture" }],
      log: "", screenshots: [],
    }));
    expect(await workOne(undefined, { runId, verify })).toBe(true);
    if (useCapacityGate) {
      expect(verify).toHaveBeenCalledOnce();
      expect(verify).toHaveBeenCalledWith(expect.any(Array), "web", true, expect.any(AbortSignal), [], probe);
    } else {
      expect(verify).not.toHaveBeenCalled();
    }
    if (scenario === "capacity-gate-fail") {
      const byKey = Object.fromEntries((await database.select().from(schema.agentTasks).where(eq(schema.agentTasks.runId, runId))).map((task) => [task.key, task]));
      expect(byKey["backend-integration"]?.status).toBe("succeeded");
      expect(byKey["capacity-acceptance"]?.status).toBe("failed");
      const [run] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId));
      expect(run).toMatchObject({ status: "failed" });
      expect(run?.error).toContain("آزمون ظرفیت پاس نشد");
      expect(await database.select().from(schema.generationJobs).where(eq(schema.generationJobs.id, runId))).toEqual([]);
      expect(calls).toHaveLength(4);
      return;
    }
    if (malformed) {
      const tasks = await database.select().from(schema.agentTasks).where(eq(schema.agentTasks.runId, runId));
      const byKey = Object.fromEntries(tasks.map(task => [task.key, task]));
      expect(byKey.frontend).toMatchObject({ status: "failed", output: null });
      expect(byKey.frontend?.error).toContain("src/components/RegistrationForm.tsx");
      for (const key of ["architecture", "backend-schema", "backend-logic"]) {
        expect(byKey[key]?.status).toBe("succeeded");
      }
      expect(byKey["backend-integration"]).toBeUndefined();
      // Emulate an invalid frontend saved by an older worker with the same input hash.
      await database.update(schema.agentTasks)
        .set({ status: "succeeded", output: {
          model: "google/gemini-2.5-flash",
          data: { files: [{ path: "src/App.tsx", content: CLASS_UI }, badComponent], libraries: [], notes: "old worker" },
        }, error: null })
        .where(and(eq(schema.agentTasks.runId, runId), eq(schema.agentTasks.key, "frontend")));
      malformed = false;
      const [currentProject] = await database.select().from(schema.projects).where(eq(schema.projects.id, project!.id));
      const completedCalls = calls.length;
      await resumeWorkflow(devUser!, currentProject!);
      expect(await workOne(undefined, { runId })).toBe(true);
      expect(calls.slice(completedCalls)).toEqual(["frontend"]);
    }
    const [run] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId));
    expect(run?.error).toBeNull();
    expect(run?.status).toBe("succeeded");
    expect(seen).toEqual({
      architecture: "Kimi-K2.6",
      frontend: "Gemini-2.5-Flash",
      "backend-schema": "Kimi-K2.6",
      "backend-logic": "Kimi-K2.6",
    });
    const [job] = await database.select().from(schema.generationJobs).where(eq(schema.generationJobs.id, runId));
    const files = Object.fromEntries((job?.aiFiles ?? []).map((file) => [file.path, file.content]));
    if (scenario === "missing-final-brace") {
      const tasks = await database.select().from(schema.agentTasks).where(eq(schema.agentTasks.runId, runId));
      expect(tasks.find(task => task.key === "frontend")).toMatchObject({
        status: "succeeded",
        output: { data: { files: expect.arrayContaining([{
          ...screenWithoutBrace,
          content: `${screenWithoutBrace.content}\n}\n`,
        }]) } },
      });
      expect(calls.filter(step => step === "frontend")).toHaveLength(1);
      expect(calls).toHaveLength(4);
    }
    expect(files["src/App.tsx"]).toContain("ثبت‌نام");
    expect(files["server/app.ts"]).toContain("/classes/:id/enroll");
    const preview = await buildLivePreviewHtml({
      files: job?.aiFiles ?? [], spec: classSpec, template: "web", slug: "class-capacity-e2e",
    });
    expect(preview).toMatchObject({ ok: true });
    expect(preview.html).toBeTruthy();
    if (preview.ok && preview.html) {
      const decoded = preview.html.replace(/\\u([a-f0-9]{4})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
      expect(decoded.includes("پیش‌نمایش ظاهری است")).toBe(true);
      expect(preview.html).not.toContain("INSERT INTO registrations");
    }
    const moduleUrl = "data:text/javascript;base64," +
      Buffer.from(stripTypeScriptTypes(files["server/enrollment.ts"]!, { mode: "strip" })).toString("base64");
    const { createEnrollment } = await import(/* @vite-ignore */ moduleUrl);
    const sampleDb = new PGlite();
    try {
      await sampleDb.exec(files["db/schema.sql"]!);
      const claim = files["server/app.ts"]!.match(/sql<\{ id: string \}\[\]>\`(WITH seat AS[\s\S]*?)\`/)?.[1];
      expect(claim).toBeDefined();
      const names = [...claim!.matchAll(/\$\{(\w+)\}/g)].map((match) => match[1]);
      expect(names).toEqual(["id", "name", "contact"]);
      let parameter = 0;
      const statement = claim!.replace(/\$\{\w+\}/g, () => "$" + ++parameter);
      const enroll = createEnrollment(async (id: number, name: string, contact: string) =>
        (await sampleDb.query(statement, [id, name, contact])).rows);
      const results = await Promise.all([
        enroll(1, "کاربر آزمایشی یک", "09000000001"),
        enroll(1, "کاربر آزمایشی دو", "09000000002"),
      ]);
      expect(results.map((result: { status: number }) => result.status).sort()).toEqual([201, 409]);
      expect(results).toContainEqual({ status: 409, body: { code: "CLASS_FULL" } });
      expect((await sampleDb.query("SELECT enrolled FROM classes WHERE id = 1")).rows).toEqual([{ enrolled: 1 }]);
      expect((await sampleDb.query("SELECT count(*)::int AS count FROM registrations")).rows).toEqual([{ count: 1 }]);
      expect(await enroll(1, "", "09000000003")).toMatchObject({ status: 400 });
      const [winner] = (await sampleDb.query<{ contact: string }>("SELECT contact FROM registrations")).rows;
      await sampleDb.exec("UPDATE classes SET capacity = 2 WHERE id = 1");
      expect(await enroll(1, "تلاش تکراری", winner!.contact)).toMatchObject({ status: 409, body: { code: "ALREADY_ENROLLED" } });
      // The uniqueness rejection must roll back the seat claim in the same SQL statement.
      expect((await sampleDb.query("SELECT enrolled FROM classes WHERE id = 1")).rows).toEqual([{ enrolled: 1 }]);
      expect(await enroll(1, "ثبت‌نام بعدی", "09000000003")).toMatchObject({ status: 201 });
    } finally {
      await sampleDb.close();
    }
  });

  it.each([true, false])("counts only replayable checkpoints after a restart (schema hash valid: %s)", async (validSchemaHash) => {
    vi.stubEnv("AI_ADAPTIVE_MODEL_ROUTING", "1");
    vi.stubEnv("AI_ADAPTIVE_ARVAN_MODELS", "Gemini-2.5-Flash,Kimi-K2.6,Gemini-2.5-Pro,Gemini-3.1-Pro-Preview");
    const classSpec = appSpecSchema.parse({
      appName: "کلاس نمونه",
      summary: "معرفی مدرس و ثبت‌نام کارگاه",
      language: "fa",
      features: ["ثبت‌نام دوره", "ظرفیت محدود کلاس"],
      screens: [{ name: "ثبت‌نام کلاس", purpose: "معرفی کارگاه و ثبت‌نام", elements: ["نام مدرس", "فرم ثبت‌نام"] }],
      needsBackend: true,
    });
    const [project] = await database.insert(schema.projects).values({
      userId: devUser!.id,
      name: classSpec.appName,
      slug: "class-worker-restart",
      idea: "ثبت‌نام کلاس با ظرفیت محدود",
      aiProvider: "openai",
      kind: "website",
      template: "web",
      needsCloud: true,
      status: "spec_approved",
      spec: classSpec,
      specApprovedAt: new Date("2026-12-05T10:00:00Z"),
    }).returning();

    const worker1Shutdown = new AbortController();
    const callHistory: { phase: "worker1" | "worker2"; step: string; model: string }[] = [];
    let currentPhase: "worker1" | "worker2" = "worker1";

    const alignedFrontend = `import { useState } from "react";
export default function App() {
  const [status, setStatus] = useState("");
  async function submit() {
    const response = await fetch("/api/classes/1/enroll", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "آزمایشی", contact: "09000000001" }),
    });
    const data = await response.json();
    if (response.status !== 201) {
      if (response.status === 409 && data.code === "CLASS_FULL") {
        setStatus("ظرفیت کلاس تکمیل است");
        return;
      }
      setStatus(data.error || "خطا");
      return;
    }
    setStatus("ثبت‌نام شد: " + data.id);
  }
  return <main dir="rtl"><button type="button" onClick={() => void submit()}>ثبت‌نام</button><p>{status}</p></main>;
}`;

    const alignedServer = `import { createApi } from "./base";
import { sql } from "./db";
import { createEnrollment } from "./enrollment";
export const app = createApi();
const enroll = createEnrollment(async (id, name, contact) =>
  sql<{ id: string }[]>\`WITH seat AS (
    UPDATE classes SET enrolled = enrolled + 1 WHERE id = \${id} AND enrolled < capacity RETURNING id
  )
  INSERT INTO registrations (class_id, name, contact) SELECT id, \${name}, \${contact} FROM seat RETURNING id::text\`);
app.get("/classes", async (c) => c.json(await sql\`SELECT id, title, capacity - enrolled AS remaining FROM classes ORDER BY id\`));
app.post("/classes/:id/enroll", async (c) => {
  const request = await c.req.json().catch(() => null);
  const result = await enroll(Number(c.req.param("id")), request?.name, request?.contact);
  if (result.status === 409) return c.json({ code: result.body.code, error: "ظرفیت کلاس تکمیل است" }, 409);
  if (result.status === 400) return c.json({ code: result.body.code, error: "اطلاعات نامعتبر است" }, 400);
  return c.json({ code: result.body.code, id: result.body.id }, 201);
});`;

    const fetchMock = vi.fn(async (_url: unknown, init?: { body?: unknown; signal?: AbortSignal }) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      const step = classifyCall(body);
      callHistory.push({ phase: currentPhase, step, model: body.model });
      const canonical = canonicalArvanId(body.model);

      if (step === "architecture") {
        return arvanJsonResponse(canonical, {
          summary: "Class registration",
          modules: [{ name: "enrollment", responsibility: "Atomic last seat" }],
          api: [
            { method: "GET", path: "/api/classes", request: "", response: { id: "number", remaining: "number" } },
            { method: "POST", path: "/api/classes/:id/enroll", request: { name: "string", contact: "string" }, response: { "201": { code: "ENROLLED", id: "string" }, "409": { code: "CLASS_FULL", error: "string" } } },
          ],
          tables: [
            { name: "classes", columns: ["id integer primary key", "capacity integer", "enrolled integer"] },
            { name: "registrations", columns: ["id bigint primary key", "class_id integer"] },
          ],
          acceptance: ["One winner for last seat"],
          journeys: [],
        }, 900, 450);
      }
      if (step === "frontend") {
        return arvanJsonResponse(canonical, { files: [{ path: "src/App.tsx", content: alignedFrontend }], libraries: [], notes: "فرانت‌اند آماده" }, 1800, 1500);
      }
      if (step === "backend-schema") {
        return arvanJsonResponse(canonical, { files: [{ path: "db/schema.sql", content: CLASS_SCHEMA }], libraries: [], notes: "اسکیما آماده" }, 700, 500);
      }
      if (step === "backend-logic") {
        if (currentPhase === "worker1") {
          // Simulate stopping the worker immediately after backend-schema checkpoint is persisted!
          worker1Shutdown.abort(new Error("worker shutdown mid-run"));
          throw new DOMException("The operation was aborted", "AbortError");
        }
        return arvanJsonResponse(canonical, {
          files: [{ path: "server/app.ts", content: alignedServer }, { path: "server/enrollment.ts", content: CLASS_BACKEND }],
          libraries: [],
          notes: "منطق سرور آماده",
        }, 1200, 1000);
      }
      throw new Error(`Unexpected step: ${step}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      const runId = await enqueueWorkflow(devUser!, project!, {
        kind: "code", provider: "openai",
        runOverrides: { maxGatewayCalls: 5, disableAutoRetry: true, disableAutoFallback: true },
      });

      // Worker 1 executes architecture + frontend + backend-schema, then stops mid-backend-logic!
      expect(await workOne(worker1Shutdown.signal, { runId })).toBe(true);

      const tasksAfterStop = await database.select().from(schema.agentTasks).where(eq(schema.agentTasks.runId, runId));
      const statusAfterStop = Object.fromEntries(tasksAfterStop.map((t) => [t.key, t.status]));
      expect(statusAfterStop["architecture"]).toBe("succeeded");
      expect(statusAfterStop["frontend"]).toBe("succeeded");
      expect(statusAfterStop["backend-schema"]).toBe("succeeded");
      expect(statusAfterStop["backend-logic"]).not.toBe("succeeded");
      expect(statusAfterStop["backend-integration"]).toBeUndefined();

      // Simulate worker restart after lease expires (real crash/stop recovery path in claimRun).
      await client.query("UPDATE workflow_runs SET lease_expires_at = now() - interval '1 second' WHERE id = $1", [runId]);
      if (!validSchemaHash) {
        await client.query("UPDATE agent_tasks SET input_hash = $2 WHERE run_id = $1 AND key = 'backend-schema'", [runId, "stale"]);
      }
      const reservationsBefore = await database.select().from(schema.usageReservations).where(eq(schema.usageReservations.runId, runId));
      expect(reservationsBefore).toHaveLength(4);
      currentPhase = "worker2";

      expect(await workOne(undefined, { runId })).toBe(true);

      // Worker 2 MUST NOT re-execute architecture, frontend, or backend-schema — ONLY backend-logic!
      const worker2Calls = callHistory.filter((c) => c.phase === "worker2");
      if (!validSchemaHash) {
        expect(worker2Calls).toEqual([]);
        const [blocked] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId));
        expect(blocked).toMatchObject({ status: "failed", error: expect.stringContaining("۲ تماس پایه لازم است؛ ۱ تماس") });
        expect(await database.select().from(schema.usageReservations).where(eq(schema.usageReservations.runId, runId))).toHaveLength(4);
        return;
      }
      expect(worker2Calls).toEqual([{ phase: "worker2", step: "backend-logic", model: "Kimi-K2.6" }]);

      const [doneRun] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId));
      expect(doneRun?.status).toBe("succeeded");
      const finalTasks = await database.select().from(schema.agentTasks).where(eq(schema.agentTasks.runId, runId));
      expect(Object.fromEntries(finalTasks.map((t) => [t.key, t.status]))).toEqual({
        architecture: "succeeded",
        frontend: "succeeded",
        "backend-schema": "succeeded",
        "backend-logic": "succeeded",
        "backend-integration": "succeeded",
      });
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it("refuses to checkpoint invalid sub-step outputs (bad schema, bad logic, or form/API response mismatch) and keeps experimental 424 fallback free of GPT/Claude", async () => {
    vi.stubEnv("AI_ADAPTIVE_MODEL_ROUTING", "1");
    vi.stubEnv("AI_ADAPTIVE_ARVAN_MODELS", "Gemini-2.5-Flash,GPT-5.4,Claude-Sonnet-4.6,Kimi-K2.6,Gemini-2.5-Pro,Gemini-3.1-Pro-Preview");
    vi.stubEnv("ARVAN_FALLBACK_MODEL", "GPT-5.4");
    const classSpec = appSpecSchema.parse({
      appName: "کلاس نمونه",
      summary: "معرفی مدرس و ثبت‌نام کارگاه",
      language: "fa",
      features: ["ثبت‌نام دوره", "ظرفیت محدود کلاس"],
      screens: [{ name: "ثبت‌نام کلاس", purpose: "معرفی کارگاه و ثبت‌نام", elements: ["نام مدرس", "فرم ثبت‌نام"] }],
      needsBackend: true,
    });
    const [project] = await database.insert(schema.projects).values({
      userId: devUser!.id,
      name: classSpec.appName,
      slug: "class-validation-gate",
      idea: "ثبت‌نام کلاس با ظرفیت محدود",
      aiProvider: "openai",
      kind: "website",
      template: "web",
      needsCloud: true,
      status: "spec_approved",
      spec: classSpec,
      specApprovedAt: new Date("2026-12-05T10:00:00Z"),
    }).returning();

    let schemaMode: "invalid" | "valid" = "invalid";
    let logicMode: "424-then-ok" | "ok" = "424-then-ok";
    let integrationFrontendMode: "mismatched" | "aligned" = "mismatched";
    const modelsUsed: { step: string; model: string }[] = [];

    const mismatchedUi = `export default function App() {
  async function submit() {
    const response = await fetch("/api/classes/1/enroll", { method: "POST", body: JSON.stringify({ name: "A", contact: "09000000001" }) });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.message || "خطا");
    return data.id;
  }
  return <button onClick={() => void submit()}>ثبت‌نام</button>;
}`;
    const alignedUi = `export default function App() {
  async function submit() {
    const response = await fetch("/api/classes/1/enroll", { method: "POST", body: JSON.stringify({ name: "A", contact: "09000000001" }) });
    const data = await response.json();
    if (!response.ok) {
      if (response.status === 409 && data.code === "CLASS_FULL") throw new Error(data.error || "تکمیل");
      throw new Error(data.error || "خطا");
    }
    return data.id;
  }
  return <button onClick={() => void submit()}>ثبت‌نام</button>;
}`;
    const validServer = `import { createApi } from "./base";
export const app = createApi();
app.get("/classes", (c) => c.json([]));
app.post("/classes/:id/enroll", (c) => {
  const full = false;
  if (full) return c.json({ code: "CLASS_FULL", error: "ظرفیت تکمیل است" }, 409);
  return c.json({ code: "ENROLLED", id: "1" }, 201);
});`;

    vi.stubGlobal("fetch", vi.fn(async (_url: unknown, init?: { body?: unknown }) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      const step = classifyCall(body);
      modelsUsed.push({ step, model: body.model });
      const canonical = canonicalArvanId(body.model);

      if (step === "architecture") {
        return arvanJsonResponse(canonical, {
          summary: "Class registration",
          modules: [{ name: "enrollment", responsibility: "Atomic last seat" }],
          api: [
            { method: "GET", path: "/api/classes", request: "", response: { id: "number" } },
            { method: "POST", path: "/api/classes/:id/enroll", request: { name: "string", contact: "string" }, response: { "201": { code: "ENROLLED", id: "string" }, "409": { code: "CLASS_FULL", error: "string" } } },
          ],
          tables: [
            { name: "classes", columns: ["id integer primary key", "capacity integer"] },
            { name: "registrations", columns: ["id bigint primary key", "class_id integer"] },
          ],
          acceptance: ["One winner for last seat"],
          journeys: [],
        }, 800, 400);
      }
      if (step === "frontend") {
        return arvanJsonResponse(canonical, {
          files: [{ path: "src/App.tsx", content: integrationFrontendMode === "mismatched" ? mismatchedUi : alignedUi }],
          libraries: [],
          notes: "UI",
        }, 1200, 900);
      }
      if (step === "backend-schema") {
        if (schemaMode === "invalid") {
          // Missing required registrations table -> MUST fail validation BEFORE saving checkpoint!
          return arvanJsonResponse(canonical, {
            files: [{ path: "db/schema.sql", content: "CREATE TABLE classes (id integer primary key);" }],
            libraries: [],
            notes: "broken schema",
          }, 500, 300);
        }
        return arvanJsonResponse(canonical, {
          files: [{ path: "db/schema.sql", content: CLASS_SCHEMA }],
          libraries: [],
          notes: "valid schema",
        }, 700, 500);
      }
      if (step === "backend-logic") {
        if (logicMode === "424-then-ok") {
          logicMode = "ok";
          return new Response('{"error":"upstream 424"}', { status: 424, headers: { "content-type": "application/json" } });
        }
        return arvanJsonResponse(canonical, {
          files: [{ path: "server/app.ts", content: validServer }],
          libraries: [],
          notes: "valid server",
        }, 900, 700);
      }
      throw new Error(`Unexpected step: ${step}`);
    }));

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      // Attempt 1: backend-schema returns incomplete DDL -> fails BEFORE checkpointing!
      const runId = await enqueueWorkflow(devUser!, project!, { kind: "code", provider: "openai" });
      expect(await workOne(undefined, { runId })).toBe(true);
      const tasks1 = await database.select().from(schema.agentTasks).where(eq(schema.agentTasks.runId, runId));
      const map1 = Object.fromEntries(tasks1.map((t) => [t.key, t]));
      expect(map1["architecture"]?.status).toBe("succeeded");
      expect(map1["frontend"]?.status).toBe("succeeded");
      expect(map1["backend-schema"]?.status).toBe("failed");
      expect(map1["backend-schema"]?.output).toBeNull();
      expect(map1["backend-logic"]).toBeUndefined();

      // Attempt 2 (Resume): schema now valid; backend-logic hits 424 -> experimental fallback uses Gemini-3.1-Pro-Preview (NOT GPT-5.4!);
      // then backend-integration catches mismatched frontend (!data.success / data.message) and refuses to save succeeded!
      schemaMode = "valid";
      const [p2] = await database.select().from(schema.projects).where(eq(schema.projects.id, project!.id));
      await resumeWorkflow(devUser!, p2!);
      expect(await workOne(undefined, { runId })).toBe(true);

      const logicCalls = modelsUsed.filter((m) => m.step === "backend-logic");
      expect(logicCalls).toEqual([
        { step: "backend-logic", model: "Kimi-K2.6" },
        { step: "backend-logic", model: "Gemini-3.1-Pro-Preview" },
      ]);
      expect(modelsUsed.every((m) => !/gpt|claude/i.test(m.model))).toBe(true);

      const tasks2 = await database.select().from(schema.agentTasks).where(eq(schema.agentTasks.runId, runId));
      const map2 = Object.fromEntries(tasks2.map((t) => [t.key, t]));
      expect(map2["backend-schema"]?.status).toBe("succeeded");
      expect(map2["backend-logic"]?.status).toBe("succeeded");
      expect(map2["backend-integration"]?.status).toBe("failed");
      expect(map2["backend-integration"]?.output).toBeNull();
      expect(map2["backend-integration"]?.error).toContain("success");

      // Attempt 3: fresh aligned run passes backend-integration cleanly with zero GPT/Claude calls.
      integrationFrontendMode = "aligned";
      const [p3] = await database.select().from(schema.projects).where(eq(schema.projects.id, project!.id));
      const runId2 = await enqueueWorkflow(devUser!, p3!, { kind: "code", provider: "openai" });
      expect(await workOne(undefined, { runId: runId2 })).toBe(true);
      const [run2] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId2));
      expect(run2?.status).toBe("succeeded");
      expect(modelsUsed.every((m) => !/gpt|claude/i.test(m.model))).toBe(true);
    } finally {
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it("rejects an insufficient staged call budget before the first fetch or reservation", async () => {
    vi.stubEnv("AI_ADAPTIVE_MODEL_ROUTING", "1");
    vi.stubEnv("AI_ADAPTIVE_ARVAN_MODELS", "Gemini-2.5-Flash,Kimi-K2.6,Gemini-2.5-Pro,Gemini-3.1-Pro-Preview");
    const classSpec = appSpecSchema.parse({
      appName: "کلاس نمونه",
      summary: "معرفی مدرس و ثبت‌نام کارگاه",
      language: "fa",
      features: ["ثبت‌نام دوره", "ظرفیت محدود کلاس"],
      screens: [{ name: "ثبت‌نام کلاس", purpose: "معرفی کارگاه و ثبت‌نام", elements: ["نام مدرس", "فرم ثبت‌نام"] }],
      needsBackend: true,
    });
    const [project] = await database.insert(schema.projects).values({
      userId: devUser!.id,
      name: classSpec.appName,
      slug: "class-staged-budget-guard",
      idea: "ثبت‌نام کلاس با ظرفیت محدود",
      aiProvider: "openai",
      kind: "website",
      template: "web",
      needsCloud: true,
      status: "spec_approved",
      spec: classSpec,
      specApprovedAt: new Date("2026-12-05T10:00:00Z"),
    }).returning();

    const fetchMock = vi.fn(async () => { throw new Error("No fetch should reach the gateway"); });
    vi.stubGlobal("fetch", fetchMock);

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      // Staged full-stack needs 4 LLM calls (architecture, frontend, backend-schema, backend-logic);
      // maxGatewayCalls=3 must stop the entire run before any reservation or fetch.
      const runId = await enqueueWorkflow(devUser!, project!, {
        kind: "code",
        provider: "openai",
        runOverrides: { maxGatewayCalls: 3, runHardCapToman: 300_000, disableAutoRetry: true, disableAutoFallback: true },
      });
      expect(await workOne(undefined, { runId })).toBe(true);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(await database.select().from(schema.usageReservations).where(eq(schema.usageReservations.runId, runId))).toEqual([]);
      expect(await database.select().from(schema.agentTasks).where(eq(schema.agentTasks.runId, runId))).toEqual([]);
      const [run] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId));
      expect(run?.status).toBe("failed");
      expect(run?.error).toContain("۴ تماس پایه لازم است؛ ۳ تماس");
    } finally {
      errSpy.mockRestore();
    }
  });

  it.each(["frontend", "backend"] as const)("replays successful checkpoints and runs only failed %s on Resume after an ambiguous timeout", async (failedStep) => {
    const [project] = await database
      .insert(schema.projects)
      .values({
        userId: devUser!.id,
        name: "مدیریت کار تیمی",
        slug: "team-tasks",
        idea: "سامانه مدیریت کار تیمی",
        aiProvider: "openai",
        kind: "website",
        template: "web",
        needsCloud: true,
        status: "spec_approved",
        spec: fullstackRichSpec,
        specApprovedAt: new Date("2026-12-05T10:00:00Z"),
      })
      .returning();

    vi.stubEnv("ARVAN_AGENT_FRONTEND_MODEL", "Gemini-2.5-Flash");

    vi.stubEnv("ARVAN_AGENT_BACKEND_MODEL", "Gemini-2.5-Flash");

    const callLog: { step: string; model: string; maxTokens: number }[] = [];
    let shouldTimeout = true;

    const fetchMock = vi.fn(async (_url: unknown, init?: { body?: unknown }) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      const step = classifyCall(body);
      callLog.push({ step, model: body.model, maxTokens: body.max_tokens });

      if (step === "architecture") {
        return arvanJsonResponse(canonicalArvanId(body.model), archOutput, 900, 450);
      }
      if (step === failedStep && shouldTimeout) {
        throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
      }
      if (step === "backend") {
        return arvanJsonResponse(body.model === "Kimi-K2.6" ? "moonshotai/kimi-k2.6" : "google/gemini-2.5-flash", backendOutput, 1400, 1200);
      }
      if (step === "frontend-foundation") {
        return arvanJsonResponse("google/gemini-2.5-flash", foundationOutput, 2100, 1800);
      }
      if (step === "frontend") {
        return arvanJsonResponse(canonicalArvanId(body.model), fullstackScreensOutput, 2500, 2200);
      }
      throw new Error(`Unexpected fake gateway step: ${step}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    let runId: string;
    try {
      vi.stubEnv("AI_ADAPTIVE_MODEL_ROUTING", "0");
      runId = await enqueueWorkflow(devUser!, project!, {
        kind: "code", provider: "openai", runOverrides: { maxGatewayCalls: 4 },
      });
      expect(await workOne(undefined, { runId })).toBe(true);

      // Run 1 assertions: frontend-foundation ran deterministically (0 gateway calls);
      // The other parallel branch succeeds; the selected branch times out ambiguously.
      expect(callLog).toHaveLength(3);
      expect(callLog.map((c) => c.step).sort()).toEqual([
        "architecture",
        "backend",
        "frontend",
      ]);
      expect(callLog.find((c) => c.step === "frontend")).toMatchObject({
        model: "Gemini-2.5-Flash",
        maxTokens: FRONTEND_SCREENS_MAX_OUTPUT_TOKENS,
      });

      // Ambiguous timeout MUST NOT trigger an automatic second paid request on worker re-poll.
      expect(await workOne(undefined, { runId })).toBe(false);
      expect(callLog).toHaveLength(3);

      const [failedRun] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId));
      expect(failedRun?.status).toBe("failed");
      expect(failedRun?.error).toContain("timeout");

      const tasksAfterTimeout = await database
        .select()
        .from(schema.agentTasks)
        .where(eq(schema.agentTasks.runId, runId));
      const statusByKey = Object.fromEntries(tasksAfterTimeout.map((t) => [t.key, t.status]));
      expect(statusByKey).toEqual({
        architecture: "succeeded",
        backend: failedStep === "backend" ? "failed" : "succeeded",
        "frontend-foundation": "succeeded",
        frontend: failedStep === "frontend" ? "failed" : "succeeded",
      });

      // Exactly 2 settled reservations + 1 retained 'held' reservation for the ambiguous timeout (0 for deterministic foundation).
      const resAfterTimeout = await database
        .select()
        .from(schema.usageReservations)
        .where(eq(schema.usageReservations.runId, runId));
      expect(resAfterTimeout).toHaveLength(3);
      expect(resAfterTimeout.filter((r) => r.state === "settled")).toHaveLength(2);
      const heldRes = resAfterTimeout.filter((r) => r.state === "held");
      expect(heldRes).toHaveLength(1);

      // Canonical Arvan response IDs (google/gemini-2.5-pro, moonshotai/kimi-k2.6)
      // all matched their Arvan reference tariffs and recorded positive Toman costs.
      const recordsAfterTimeout = await database
        .select()
        .from(schema.usageRecords)
        .where(eq(schema.usageRecords.runId, runId));
      expect(recordsAfterTimeout).toHaveLength(2);
      expect(recordsAfterTimeout.every((r) => (r.estimatedCostToman ?? 0) > 0)).toBe(true);

      // A setting change on the failed role must not regenerate successful stages.
      const resumedModel = failedStep === "frontend" ? "Gemini-3.1-Pro-Preview" : "Kimi-K2.6";
      vi.stubEnv(failedStep === "frontend" ? "ARVAN_AGENT_FRONTEND_MODEL" : "ARVAN_AGENT_BACKEND_MODEL", resumedModel);
      shouldTimeout = false;

      const [reloadedProject] = await database
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.id, project!.id));
      const resumedRunId = await resumeWorkflow(devUser!, reloadedProject!);
      expect(resumedRunId).toBe(runId);
      expect(await workOne(undefined, { runId })).toBe(true);

      // Only the failed step receives a new gateway request.
      expect(callLog).toHaveLength(4);
      expect(callLog[3]).toMatchObject({ step: failedStep, model: resumedModel });
      if (failedStep === "frontend") expect(callLog[3]!.maxTokens).toBe(FRONTEND_SCREENS_MAX_OUTPUT_TOKENS);

      const [succeededRun] = await database
        .select()
        .from(schema.workflowRuns)
        .where(eq(schema.workflowRuns.id, runId));
      expect(succeededRun?.status).toBe("succeeded");

      const [finalProject] = await database
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.id, project!.id));
      expect(finalProject?.status).toBe("generated");
      expect(finalProject?.currentGenerationId).toBe(runId);

      const [gen] = await database
        .select()
        .from(schema.generationJobs)
        .where(eq(schema.generationJobs.id, runId));
      const generatedPaths = (gen?.aiFiles ?? []).map((f) => f.path).sort();
      expect(generatedPaths).toEqual([
        "db/schema.sql",
        "server/app.ts",
        "src/App.tsx",
        "src/components/Layout.tsx",
        "src/data/seed.ts",
        "src/types.ts",
      ]);

      // Prior ambiguous timeout hold remains untouched ('held'); resumed call is settled with Arvan tariff.
      const resFinal = await database
        .select()
        .from(schema.usageReservations)
        .where(eq(schema.usageReservations.runId, runId));
      expect(resFinal).toHaveLength(4);
      expect(resFinal.filter((r) => r.state === "held").map((r) => r.id)).toEqual([heldRes[0]!.id]);
      expect(resFinal.filter((r) => r.state === "settled")).toHaveLength(3);

      const recordsFinal = await database
        .select()
        .from(schema.usageRecords)
        .where(eq(schema.usageRecords.runId, runId));
      expect(recordsFinal).toHaveLength(3);
      expect(recordsFinal.every((r) => (r.estimatedCostToman ?? 0) > 0)).toBe(true);
    } finally {
      warnSpy.mockRestore();
      errSpy.mockRestore();
    }
  });

  it("splits an offline multi-screen Capacitor app (4 screens + 4 business modules) below 28k tokens and never auto-retries ambiguous TimeoutError or 504", async () => {
    const [project] = await database
      .insert(schema.projects)
      .values({
        userId: devUser!.id,
        name: "ایده‌یار",
        slug: "ideayar",
        idea: "اپ مدیریت ایده",
        aiProvider: "openai",
        kind: "app",
        template: "capacitor",
        needsCloud: false,
        status: "spec_approved",
        spec: offlineRichSpec,
        specApprovedAt: new Date("2026-12-05T13:41:24Z"),
      })
      .returning();

    vi.stubEnv("ARVAN_AGENT_FRONTEND_MODEL", "Gemini-2.5-Flash");

    const calls: { step: string; model: string; maxTokens: number }[] = [];
    let attemptMode: "timeout-phase2" | "504-phase2" | "succeed-phase2" = "timeout-phase2";

    const fetchMock = vi.fn(async (_url: unknown, init?: { body?: unknown }) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      const step = classifyCall(body);
      calls.push({ step, model: body.model, maxTokens: body.max_tokens });

      if (step === "frontend") {
        if (attemptMode === "timeout-phase2") {
          throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
        }
        if (attemptMode === "504-phase2") {
          return new Response("<html><title>504 Gateway Time-out</title></html>", {
            status: 504,
            headers: { "content-type": "text/html", "x-request-id": "arvan-504-test" },
          });
        }
        return arvanJsonResponse("google/gemini-2.5-flash", offlineScreensOutput, 3800, 3100);
      }
      throw new Error(`Unexpected step: ${step}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      // Attempt 1: Phase 1 (frontend-foundation) runs deterministically (0 calls);
      // Phase 2 (frontend) hits ambiguous TimeoutError -> strictly 1 call, no auto-retry.
      const runId = await enqueueWorkflow(devUser!, project!, { kind: "code", provider: "openai" });
      expect(await workOne(undefined, { runId })).toBe(true);
      expect(calls).toHaveLength(1);
      expect(calls[0]).toEqual({
        step: "frontend",
        model: "Gemini-2.5-Flash",
        maxTokens: FRONTEND_SCREENS_MAX_OUTPUT_TOKENS,
      });
      expect(calls[0]!.maxTokens).toBeLessThan(28000);
      expect(await workOne(undefined, { runId })).toBe(false);
      expect(calls).toHaveLength(1);

      // Attempt 2 (Resume): Phase 1 replays deterministically (0 calls); Phase 2 hits ambiguous 504 -> strictly 1 new call, no auto-retry.
      attemptMode = "504-phase2";
      const [p1] = await database.select().from(schema.projects).where(eq(schema.projects.id, project!.id));
      await resumeWorkflow(devUser!, p1!);
      expect(await workOne(undefined, { runId })).toBe(true);
      expect(calls).toHaveLength(2);
      expect(calls[1]).toEqual({
        step: "frontend",
        model: "Gemini-2.5-Flash",
        maxTokens: FRONTEND_SCREENS_MAX_OUTPUT_TOKENS,
      });
      expect(calls[1]!.maxTokens).toBeLessThan(28000);
      expect(await workOne(undefined, { runId })).toBe(false);
      expect(calls).toHaveLength(2);

      // Attempt 3 (Resume): Phase 1 replays from checkpoint (0 calls); ONLY Phase 2 runs (1 new call) and succeeds!
      attemptMode = "succeed-phase2";
      const [p2] = await database.select().from(schema.projects).where(eq(schema.projects.id, project!.id));
      await resumeWorkflow(devUser!, p2!);
      expect(await workOne(undefined, { runId })).toBe(true);
      expect(calls).toHaveLength(3);
      expect(calls[2]!.step).toBe("frontend");

      const [doneRun] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId));
      expect(doneRun?.status).toBe("succeeded");

      // Both ambiguous failures kept their reservations in 'held' state; the succeeded Phase-2 call settled (0 reservations for deterministic Phase 1).
      const allRes = await database
        .select()
        .from(schema.usageReservations)
        .where(eq(schema.usageReservations.runId, runId));
      expect(allRes).toHaveLength(3);
      expect(allRes.filter((r) => r.state === "held")).toHaveLength(2);
      expect(allRes.filter((r) => r.state === "settled")).toHaveLength(1);
    } finally {
      warnSpy.mockRestore();
      errSpy.mockRestore();
    }
  });
});
