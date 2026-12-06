import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq, sql } from "drizzle-orm";
import * as schema from "../src/lib/db/schema";
import { enqueueWorkflow, resumeWorkflow, claimRun } from "../src/lib/workflows/queue";
import { reserveUsage } from "../src/lib/workflows/budgets";
import { workOne } from "../src/lib/workflows/worker";
import { PRIMARY_DEVELOPER_EMAIL } from "../src/lib/platform/config";
import { appSpecSchema } from "../src/lib/spec";

const mocked = vi.hoisted(() => ({ database: null as unknown }));
vi.mock("../src/lib/db", async () => ({
  db: () => mocked.database,
  schema: await import("../src/lib/db/schema"),
}));

// Only an explicitly supplied disposable PostgreSQL test database may be used here.
const url = process.env.DISPOSABLE_TEST_DATABASE_URL;

const ideayarCopySpec = appSpecSchema.parse({
  appName: "ایده‌یار",
  summary: "اپلیکیشن ثبت، دسته‌بندی، امتیازدهی و پیگیری ایده‌ها و پروژه‌های شخصی و تیمی با یادآور شمسی",
  language: "fa",
  features: [
    "ثبت سریع ایده با عنوان و شرح",
    "دسته‌بندی موضوعی و برچسب‌گذاری",
    "امتیازدهی اولویت و ارزش اجرایی",
    "فیلتر بر اساس وضعیت و دسته",
    "جستجوی آنی در عنوان و متن ایده‌ها",
    "چک‌لیست مراحل اجرا برای هر ایده",
    "یادآور و تاریخ سررسید شمسی",
    "خروجی خلاصه و گزارش پیشرفت",
    "نشانه‌گذاری ایده‌های منتخب",
    "آمار کلی وضعیت ایده‌ها در داشبورد",
  ],
  screens: [
    { name: "داشبورد", purpose: "نمای کلی آمار ایده‌ها و دسترسی سریع", elements: ["کارت آمار", "دکمه ثبت ایده", "ایده‌های منتخب"] },
    { name: "فهرست ایده‌ها", purpose: "جستجو و فیلتر کامل ایده‌ها", elements: ["نوار جستجو", "فیلتر وضعیت", "کارت ایده"] },
    { name: "جزئیات ایده", purpose: "چک‌لیست اجرا و یادداشت‌های ایده", elements: ["چک‌لیست", "امتیاز اولویت", "یادداشت"] },
    { name: "تنظیمات و ماژول‌ها", purpose: "تنظیمات برنامه و اتصال ماژول‌ها", elements: ["اعلان تلگرام/بله", "درگاه پرداخت", "پنل OTP"] },
  ],
  dataModel: [
    {
      entity: "Idea",
      fields: [
        { name: "id", type: "string" },
        { name: "title", type: "string" },
        { name: "category", type: "string" },
        { name: "priority", type: "number" },
        { name: "status", type: "string" },
        { name: "createdAt", type: "string" },
      ],
    },
  ],
  businessModules: ["telegram-bale-alerts", "payment-gateway", "seo-pack", "otp-admin"],
  needsBackend: false,
});

const foundationOutput = {
  files: [
    {
      path: "src/types.ts",
      content: `export interface Idea { id: string; title: string; category: string; priority: number; status: "draft" | "active" | "done"; }`,
    },
    {
      path: "src/data/seed.ts",
      content: `import type { Idea } from "../types";\nexport const INITIAL_IDEAS: Idea[] = [{ id: "1", title: "دستیار ایده", category: "محصول", priority: 5, status: "active" }];`,
    },
    {
      path: "src/components/Layout.tsx",
      content: `import type { ReactNode } from "react";\nexport function Layout({ title, children }: { title: string; children: ReactNode }) {\n  return <div dir="rtl"><header><h1>{title}</h1></header><main>{children}</main></div>;\n}`,
    },
  ],
  libraries: [],
  notes: "پایه رابط کاربری ایده‌یار ساخته شد",
};

const validScreensOutput = {
  files: [
    {
      path: "src/App.tsx",
      content: `import { useState } from "react";\nimport { Layout } from "./components/Layout";\nimport { INITIAL_IDEAS } from "./data/seed";\nimport type { Idea } from "./types";\nexport default function App() {\n  const [ideas] = useState<Idea[]>(INITIAL_IDEAS);\n  return <Layout title="ایده‌یار"><ul>{ideas.map((i) => <li key={i.id}>{i.title}</li>)}</ul></Layout>;\n}`,
    },
  ],
  libraries: [],
  notes: "صفحات ایده‌یار ساخته شد",
};

const brokenScreensOutput = {
  files: [
    {
      path: "src/App.tsx",
      content: `import MissingWidget from "./MissingWidget";\nexport default function App() { return <MissingWidget />; }`,
    },
  ],
  libraries: [],
  notes: "صفحه دارای ایمپورت ناقص برای تست سقف دیباگر",
};

function arvanOk(model: string, payload: unknown, promptTokens = 2800, completionTokens = 3200, finish = "stop") {
  return new Response(
    JSON.stringify({
      model,
      choices: [{ message: { content: JSON.stringify(payload) }, finish_reason: finish }],
      usage: { prompt_tokens: promptTokens, completion_tokens: completionTokens },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

function classifyStep(body: { messages: { role: string; content: string }[] }) {
  const sys = body.messages.find((m) => m.role === "system")?.content ?? "";
  if (sys.includes("PHASE 1 OF 2 (FOUNDATION ONLY)")) return "frontend-foundation";
  if (sys.includes("PHASE 2 OF 2 (SCREENS & ENTRY)")) return "frontend";
  if (sys.includes("Surgical Code Repair Engineer")) return "debugger";
  return "other";
}

describe.skipIf(!url)("PostgreSQL cumulative 60,000 Toman hard cap + no-fallback/no-retry on isolated Ideayar copy (quota-exempt developer)", () => {
  const pg = postgres(url ?? "postgres://localhost/unused", { max: 6 });
  let database: ReturnType<typeof drizzle<typeof schema>>;
  let devUser: schema.User;

  beforeAll(async () => {
    const [guard] = await pg`select current_database() as name`;
    if (guard?.name !== "ideaapp_disposable_test") throw new Error("Refusing non-disposable database");
    await pg.unsafe("DROP SCHEMA IF EXISTS drizzle CASCADE; DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;");
    await pg.unsafe(await readFile("drizzle/all-in-one.sql", "utf8"));
    database = drizzle(pg, { schema });
    mocked.database = database;
  }, 60000);

  afterAll(async () => {
    await pg.unsafe("DROP SCHEMA IF EXISTS drizzle CASCADE; DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;");
    await pg.end();
  });

  beforeEach(async () => {
    await pg.unsafe("DELETE FROM ai_tariffs; DELETE FROM rate_limits; DELETE FROM users;");
    [devUser] = await database.insert(schema.users).values({ email: PRIMARY_DEVELOPER_EMAIL }).returning();
    vi.stubEnv("AI_GATEWAY_KIND", "arvan");
    vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
    vi.stubEnv("AI_GATEWAY_API_KEY", "test-arvan-secret-key");
    vi.stubEnv("ARVAN_AGENT_FRONTEND_MODEL", "Gemini-2.5-Flash");
    vi.stubEnv("ARVAN_AGENT_DEBUGGER_MODEL", "Gemini-2.5-Flash");
    vi.stubEnv("AI_RUN_HARD_CAP_TOMAN", "60000");
    vi.stubEnv("AI_DISABLE_AUTO_FALLBACK", "1");
    vi.stubEnv("AI_DISABLE_AUTO_RETRY", "1");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  async function createIdeayarCopy(slug: string) {
    const [project] = await database
      .insert(schema.projects)
      .values({
        userId: devUser!.id,
        name: "ایده‌یار (کپی آزمایشی)",
        slug,
        idea: "اپ مدیریت ایده",
        aiProvider: "openai",
        kind: "app",
        template: "capacitor",
        needsCloud: false,
        status: "spec_approved",
        spec: ideayarCopySpec,
        specApprovedAt: new Date("2026-12-05T13:41:24Z"),
      })
      .returning();
    return project!;
  }

  it("admits Phase 1 + Phase 2 of isolated Ideayar copy under 60,000 Toman for quota-exempt developer and blocks a 3rd debugger call BEFORE calling gateway", async () => {
    const project = await createIdeayarCopy("ideayar-cap-dbg");
    const calls: { step: string; model: string; maxTokens: number }[] = [];

    const fetchMock = vi.fn(async (_u: unknown, init?: { body?: unknown }) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      const step = classifyStep(body);
      calls.push({ step, model: body.model, maxTokens: body.max_tokens });
      if (step === "frontend-foundation") {
        return arvanOk("google/gemini-2.5-flash", foundationOutput, 3200, 2600);
      }
      if (step === "frontend") {
        // Broken import forces compiler verifier to attempt repair-0 (debugger), which must be blocked by 60k cap!
        return arvanOk("google/gemini-2.5-flash", brokenScreensOutput, 4100, 3400);
      }
      throw new Error(`Gateway MUST NOT be called for step ${step} once 60,000 Toman cap would be exceeded`);
    });
    vi.stubGlobal("fetch", fetchMock);
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const runId = await enqueueWorkflow(devUser!, project, { kind: "code", provider: "openai" });
      expect(await workOne(undefined, { runId })).toBe(true);

      // Strictly 2 gateway calls (Phase 1 + Phase 2); 3rd call (debugger) blocked BEFORE hitting fetch!
      expect(calls).toHaveLength(2);
      expect(calls.map((c) => c.step)).toEqual(["frontend-foundation", "frontend"]);
      expect(calls.every((c) => c.model === "Gemini-2.5-Flash")).toBe(true);

      const [run] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId));
      expect(run?.status).toBe("failed");
      expect(run?.error).toContain("سقف هزینهٔ تجمعی این اجرا");

      const reservations = await pg<{ quota_exempt: boolean; state: string; reserved_toman: string | null }[]>`
        select quota_exempt, state, reserved_toman from usage_reservations where run_id = ${runId}::uuid
      `;
      expect(reservations).toHaveLength(2);
      expect(reservations.every((r) => r.quota_exempt === true)).toBe(true);
      expect(reservations.every((r) => r.state === "settled")).toBe(true);
      const totalReserved = reservations.reduce((acc, r) => acc + Number(r.reserved_toman ?? 0), 0);
      expect(totalReserved).toBeGreaterThan(0);
      expect(totalReserved).toBeLessThanOrEqual(60000);
    } finally {
      errSpy.mockRestore();
    }
  });

  it("counts unsettled 'held' reservations toward the 60,000 Toman cap on Resume and blocks any new paid call", async () => {
    const project = await createIdeayarCopy("ideayar-cap-held");
    const calls: string[] = [];

    const fetchMock = vi.fn(async (_u: unknown, init?: { body?: unknown }) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      const step = classifyStep(body);
      calls.push(step);
      if (step === "frontend-foundation") {
        return arvanOk("google/gemini-2.5-flash", foundationOutput, 3200, 2600);
      }
      if (step === "frontend") {
        throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
      }
      throw new Error(`Unexpected step ${step}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const runId = await enqueueWorkflow(devUser!, project, { kind: "code", provider: "openai" });
      expect(await workOne(undefined, { runId })).toBe(true);
      expect(calls).toEqual(["frontend-foundation", "frontend"]);

      // Verify 1 settled (~22k) + 1 unsettled 'held' (~32k) = ~54k <= 60k.
      const resAfterTimeout = await database
        .select()
        .from(schema.usageReservations)
        .where(eq(schema.usageReservations.runId, runId));
      expect(resAfterTimeout).toHaveLength(2);
      expect(resAfterTimeout.filter((r) => r.state === "held")).toHaveLength(1);
      expect(resAfterTimeout.filter((r) => r.state === "settled")).toHaveLength(1);

      // Resume: foundation replays from checkpoint, then frontend reservation (~32k) + existing ~54k > 60k -> BLOCKED BEFORE fetch!
      const [reloaded] = await database.select().from(schema.projects).where(eq(schema.projects.id, project.id));
      await resumeWorkflow(devUser!, reloaded!);
      expect(await workOne(undefined, { runId })).toBe(true);

      // Zero additional gateway calls were sent!
      expect(calls).toEqual(["frontend-foundation", "frontend"]);

      const [runAfterResume] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId));
      expect(runAfterResume?.status).toBe("failed");
      expect(runAfterResume?.error).toContain("سقف هزینهٔ تجمعی این اجرا");

      // Unsettled 'held' reservation remained untouched and no 3rd reservation was created.
      const resFinal = await database
        .select()
        .from(schema.usageReservations)
        .where(eq(schema.usageReservations.runId, runId));
      expect(resFinal).toHaveLength(2);
      expect(resFinal.reduce((acc, r) => acc + Number(r.reservedToman ?? 0), 0)).toBeLessThanOrEqual(60000);
    } finally {
      warnSpy.mockRestore();
      errSpy.mockRestore();
    }
  });

  it("disables automatic fallback (424) and automatic retry (429 and truncation) when AI_DISABLE_AUTO_FALLBACK=1 and AI_DISABLE_AUTO_RETRY=1", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      // Case A: Arvan 424 -> strictly 1 call, NO fallback to Gemini-2.5-Pro
      const p424 = await createIdeayarCopy("ideayar-no-fb-424");
      const mock424 = vi.fn().mockResolvedValue(
        new Response('{"error":"upstream failed dependency"}', {
          status: 424,
          headers: { "content-type": "application/json", "x-request-id": "req-424" },
        }),
      );
      vi.stubGlobal("fetch", mock424);
      const run424 = await enqueueWorkflow(devUser!, p424, { kind: "code", provider: "openai" });
      await workOne(undefined, { runId: run424 });
      expect(mock424).toHaveBeenCalledTimes(1);
      expect(JSON.parse(String(mock424.mock.calls[0]![1]?.body)).model).toBe("Gemini-2.5-Flash");

      // Case B: Arvan 429 rate_limit -> strictly 1 call, NO retry, NO fallback
      const p429 = await createIdeayarCopy("ideayar-no-retry-429");
      const mock429 = vi.fn().mockResolvedValue(
        new Response('{"error":{"message":"Too many requests"}}', {
          status: 429,
          headers: { "retry-after": "1" },
        }),
      );
      vi.stubGlobal("fetch", mock429);
      const run429 = await enqueueWorkflow(devUser!, p429, { kind: "code", provider: "openai" });
      await workOne(undefined, { runId: run429 });
      expect(mock429).toHaveBeenCalledTimes(1);

      // Case C: Truncated output (finish_reason=length) -> strictly 1 call, settled, NO 2nd paid truncation retry
      const pTrunc = await createIdeayarCopy("ideayar-no-retry-trunc");
      const mockTrunc = vi.fn().mockResolvedValue(
        arvanOk("google/gemini-2.5-flash", foundationOutput, 2000, 10000, "length"),
      );
      vi.stubGlobal("fetch", mockTrunc);
      const runTrunc = await enqueueWorkflow(devUser!, pTrunc, { kind: "code", provider: "openai" });
      await workOne(undefined, { runId: runTrunc });
      expect(mockTrunc).toHaveBeenCalledTimes(1);
      const truncRes = await database
        .select()
        .from(schema.usageReservations)
        .where(eq(schema.usageReservations.runId, runTrunc));
      expect(truncRes).toHaveLength(1);
      expect(truncRes[0]?.state).toBe("settled");
    } finally {
      warnSpy.mockRestore();
      errSpy.mockRestore();
    }
  });

  it("serializes concurrent reserveUsage calls for a quota-exempt developer account under the 60,000 Toman run cap", async () => {
    const project = await createIdeayarCopy("ideayar-concurrent-cap");
    const runId = await enqueueWorkflow(devUser!, project, { kind: "code", provider: "openai" });
    const claimed = await claimRun(runId);
    expect(claimed?.id).toBe(runId);

    const results = await Promise.allSettled([
      reserveUsage(devUser!.id, runId, 10000, true, { projectId: project.id, amount: 35000 }),
      reserveUsage(devUser!.id, runId, 10000, true, { projectId: project.id, amount: 35000 }),
    ]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);

    const [{ total }] = await database.execute<{ total: string }>(
      sql`select coalesce(sum(reserved_toman), 0)::text as total from usage_reservations where run_id = ${runId}::uuid and state <> 'released'`,
    );
    expect(Number(total)).toBe(35000);
  });

  it("succeeds cleanly end-to-end on the isolated Ideayar copy under 60,000 Toman when both phases compile cleanly", async () => {
    const project = await createIdeayarCopy("ideayar-happy-60k");
    const fetchMock = vi.fn(async (_u: unknown, init?: { body?: unknown }) => {
      const body = JSON.parse(String(init?.body ?? "{}"));
      const step = classifyStep(body);
      if (step === "frontend-foundation") return arvanOk("google/gemini-2.5-flash", foundationOutput, 3200, 2600);
      if (step === "frontend") return arvanOk("google/gemini-2.5-flash", validScreensOutput, 4100, 3400);
      throw new Error(`Unexpected step ${step}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const runId = await enqueueWorkflow(devUser!, project, { kind: "code", provider: "openai" });
    expect(await workOne(undefined, { runId })).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [doneRun] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId));
    expect(doneRun?.status).toBe("succeeded");

    const reservations = await database
      .select()
      .from(schema.usageReservations)
      .where(eq(schema.usageReservations.runId, runId));
    expect(reservations).toHaveLength(2);
    const totalReserved = reservations.reduce((acc, r) => acc + Number(r.reservedToman ?? 0), 0);
    expect(totalReserved).toBeLessThanOrEqual(60000);
  });
});
