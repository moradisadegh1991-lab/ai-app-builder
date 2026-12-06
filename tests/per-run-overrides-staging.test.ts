import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";
import { enqueueFreshCodeRun, enqueueWorkflow, IDEAYAR_BOUNDED_FLASH_OVERRIDES } from "../src/lib/workflows/queue";
import { workOne } from "../src/lib/workflows/worker";
import { PRIMARY_DEVELOPER_EMAIL } from "../src/lib/platform/config";
import { appSpecSchema } from "../src/lib/spec";
import { clearAgentModelCache, getAgentModelOverrides } from "../src/lib/ai/agent-models";
import { arvanDefaultModels } from "../src/lib/ai/arvan-reference";
import { effectiveRunHardCapToman } from "../src/lib/workflows/hard-cap";
import { FRONTEND_SCREENS_MAX_OUTPUT_TOKENS } from "../src/lib/agents/orchestrator";

const h = vi.hoisted(() => ({ database: null as unknown }));
vi.mock("../src/lib/db", async () => ({
  db: () => h.database,
  schema: await import("../src/lib/db/schema"),
}));

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let devUser: schema.User;
let regularUser: schema.User;

const ideayarSpec = appSpecSchema.parse({
  appName: "ایده‌یار",
  summary:
    "ایده‌یار یک اپلیکیشن ساده و کاربردی برای ثبت سریع ایده‌هاست؛ هر ایده را با عنوان، توضیح، دسته‌بندی و اولویت ذخیره می‌کنید و با تبدیل آن به چند قدم مشخص، پیشرفتش را قدم‌به‌قدم دنبال می‌کنید.",
  language: "fa",
  primaryColor: "#4f46e5",
  designStyle: "modern-vibrant",
  needsBackend: false,
  screens: [
    { name: "صفحه اصلی (داشبورد)", purpose: "نمایش خلاصه وضعیت ایده‌ها", elements: ["کارت آماری", "جستجو", "ثبت ایده"] },
    { name: "لیست ایده‌ها", purpose: "مشاهده و فیلتر ایده‌ها", elements: ["فیلتر وضعیت", "فیلتر دسته", "کارت ایده"] },
    { name: "جزئیات ایده", purpose: "مدیریت قدم‌های ایده", elements: ["چک‌لیست", "درصد پیشرفت", "ویرایش"] },
    { name: "ثبت یا ویرایش ایده", purpose: "فرم ثبت یا ویرایش", elements: ["عنوان", "توضیح", "اولویت"] },
  ],
  features: [
    "ثبت سریع ایده",
    "تقسیم به قدم‌های چک‌لیست",
    "محاسبه خودکار درصد پیشرفت",
    "تغییر وضعیت ایده",
    "جستجوی زنده",
    "فیلتر بر اساس دسته",
    "کارت‌های آماری",
    "ویرایش و حذف",
    "تاریخ شمسی",
    "ذخیره‌سازی آفلاین",
  ],
  dataModel: [
    {
      entity: "Idea",
      fields: [
        { name: "id", type: "string" },
        { name: "title", type: "string" },
        { name: "description", type: "string" },
        { name: "category", type: "string" },
        { name: "priority", type: "string" },
        { name: "status", type: "string" },
        { name: "createdAt", type: "number" },
      ],
    },
    {
      entity: "Step",
      fields: [
        { name: "id", type: "string" },
        { name: "ideaId", type: "string" },
        { name: "title", type: "string" },
        { name: "isDone", type: "boolean" },
      ],
    },
  ],
  businessModules: ["telegram-bale-alerts", "payment-gateway", "seo-pack", "otp-admin"],
  devicePermissions: [],
});

const otherProjectSpec = appSpecSchema.parse({
  appName: "یادداشت‌نگار",
  summary: "اپ ساده ثبت یادداشت‌های روزانه",
  language: "fa",
  needsBackend: false,
  screens: [
    { name: "خانه", purpose: "فهرست یادداشت‌ها", elements: ["لیست", "دکمه افزودن"] },
    { name: "یادداشت جدید", purpose: "فرم یادداشت", elements: ["عنوان", "متن"] },
  ],
  features: ["ثبت یادداشت", "حذف یادداشت", "جستجو"],
  dataModel: [
    {
      entity: "Note",
      fields: [
        { name: "id", type: "string" },
        { name: "title", type: "string" },
        { name: "body", type: "string" },
      ],
    },
  ],
});

const validIdeayarPhase2 = {
  files: [
    {
      path: "src/App.tsx",
      content: `import { useState } from "react";
import { Layout, StatCard } from "./components/Layout";
import { INITIAL_IDEAS, INITIAL_STEPS } from "./data/seed";
import type { Idea, Step } from "./types";

export default function App() {
  const [ideas, setIdeas] = useState<Idea[]>(INITIAL_IDEAS);
  const [steps] = useState<Step[]>(INITIAL_STEPS);
  const [activeScreen, setActiveScreen] = useState("screen-1");
  const [title, setTitle] = useState("");

  function addIdea() {
    if (!title.trim()) return;
    setIdeas((prev) => [
      { id: String(Date.now()), title: title.trim(), description: "", category: "شخصی", priority: "متوسط", status: "جدید", createdAt: Date.now() },
      ...prev,
    ]);
    setTitle("");
    setActiveScreen("screen-2");
  }

  return (
    <Layout activeScreen={activeScreen} onNavigate={setActiveScreen}>
      <StatCard label="کل ایده‌ها" value={ideas.length} />
      <StatCard label="کل قدم‌ها" value={steps.length} />
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان ایده" />
      <button type="button" onClick={addIdea}>ثبت ایده</button>
      <ul>{ideas.map((item) => <li key={item.id}>{item.title}</li>)}</ul>
    </Layout>
  );
}`,
    },
  ],
  libraries: [],
  notes: "نسخه کامل چهارصفحه‌ای ایده‌یار با Gemini-2.5-Flash",
};

const validOtherApp = {
  files: [
    {
      path: "src/App.tsx",
      content: `import { useState } from "react";
export default function App() {
  const [notes] = useState([{ id: "1", title: "یادداشت اول" }]);
  return <main dir="rtl"><h1>یادداشت‌نگار</h1><ul>{notes.map((n) => <li key={n.id}>{n.title}</li>)}</ul></main>;
}`,
    },
  ],
  libraries: [],
  notes: "یادداشت‌نگار ساخته شد",
};

const brokenFrontendOutput = {
  files: [
    {
      path: "src/App.tsx",
      content: `import MissingComponent from "./MissingComponent";\nexport default function App() { return <MissingComponent />; }`,
    },
  ],
  libraries: [],
  notes: "خروجی معیوب برای تست سقف تعداد تماس",
};

function mockArvanOk(model: string, payload: unknown, promptTokens = 6500, completionTokens = 4200, finish = "stop") {
  return new Response(
    JSON.stringify({
      model,
      choices: [{ message: { content: JSON.stringify(payload) }, finish_reason: finish }],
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
  await client.exec("DELETE FROM ai_tariffs; DELETE FROM rate_limits; DELETE FROM users;");
  [devUser] = await database.insert(schema.users).values({ email: PRIMARY_DEVELOPER_EMAIL }).returning();
  [regularUser] = await database.insert(schema.users).values({ email: "user@example.com" }).returning();
  clearAgentModelCache();
  // Mirror live worker.env: ONLY gateway credentials are set globally; NO global model override,
  // NO global hard cap, and NO global disable-retry / disable-fallback flags.
  vi.stubEnv("AI_GATEWAY_KIND", "arvan");
  vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
  vi.stubEnv("AI_GATEWAY_API_KEY", "fake-arvan-staging-key");
  vi.stubEnv("ARVAN_AGENT_FRONTEND_MODEL", "");
  vi.stubEnv("AI_RUN_HARD_CAP_TOMAN", "");
  vi.stubEnv("AI_DISABLE_AUTO_RETRY", "");
  vi.stubEnv("AI_DISABLE_AUTO_FALLBACK", "");
  delete process.env.ARVAN_AGENT_FRONTEND_MODEL;
  delete process.env.AI_RUN_HARD_CAP_TOMAN;
  delete process.env.AI_DISABLE_AUTO_RETRY;
  delete process.env.AI_DISABLE_AUTO_FALLBACK;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  clearAgentModelCache();
});

async function seedIdeayarWithPriorHeldReservation(slug = "app-2ht2u", oldHeldId: string = randomUUID()) {
  const [project] = await database
    .insert(schema.projects)
    .values({
      userId: devUser.id,
      name: "ایده‌یار",
      slug,
      idea: "اپلیکیشن ثبت و پیگیری ایده‌ها",
      aiProvider: "openai",
      kind: "app",
      template: "capacitor",
      needsCloud: false,
      status: "spec_approved",
      spec: ideayarSpec,
      specApprovedAt: new Date("2026-12-05T13:41:24.824Z"),
    })
    .returning();

  // Seed the prior failed run and its 90,206 Toman held reservation (exact live shape).
  const [oldRun] = await database
    .insert(schema.workflowRuns)
    .values({
      projectId: project!.id,
      userId: devUser.id,
      status: "failed",
      input: { kind: "code", provider: "openai" },
      previousStatus: "spec_approved",
      error: "The operation was aborted due to timeout",
      attempts: 1,
      maxTokens: 10_000_000,
    })
    .returning();

  await database.execute(sql`
    insert into usage_reservations (id, user_id, project_id, run_id, tokens, state, used_platform_key, reserved_toman, quota_exempt)
    values (${oldHeldId}::uuid, ${devUser.id}::uuid, ${project!.id}::uuid, ${oldRun!.id}::uuid, 54374, 'held', true, 90206, true)
  `);

  return { project: project!, oldRun: oldRun!, oldHeldId };
}

async function seedOtherProject(slug = "other-app", owner: schema.User = devUser) {
  const [project] = await database
    .insert(schema.projects)
    .values({
      userId: owner.id,
      name: "یادداشت‌نگار",
      slug,
      idea: "اپ ساده یادداشت",
      aiProvider: "openai",
      kind: "app",
      template: "capacitor",
      needsCloud: false,
      status: "spec_approved",
      spec: otherProjectSpec,
      specApprovedAt: new Date("2026-12-06T10:00:00.000Z"),
    })
    .returning();
  return project!;
}

describe("Per-run model, cost cap, call budget, and retry/fallback overrides (staging mock gateway)", () => {
  it("runs a fresh Ideayar build from its saved spec with Gemini-2.5-Flash, 60k cap, 1 call, while keeping the prior 90,206 Toman held reservation untouched", async () => {
    const { project, oldRun, oldHeldId } = await seedIdeayarWithPriorHeldReservation(
      "app-2ht2u",
      "e1f94f04-1073-4efa-8193-7f7b995f28de",
    );
    const calls: { model: string; maxTokens: number }[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: unknown, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as { model: string; max_tokens: number };
        calls.push({ model: body.model, maxTokens: body.max_tokens });
        return mockArvanOk(body.model, validIdeayarPhase2, 8900, 4600);
      }),
    );

    const freshRunId = await enqueueFreshCodeRun(devUser, project, {
      runOverrides: IDEAYAR_BOUNDED_FLASH_OVERRIDES,
    });
    expect(freshRunId).not.toBe(oldRun.id);

    const worked = await workOne(undefined, { runId: freshRunId });
    expect(worked).toBe(true);

    // Exactly 1 gateway call (frontend-foundation was deterministic = 0 calls), strictly Gemini-2.5-Flash.
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual({
      model: "Gemini-2.5-Flash",
      maxTokens: FRONTEND_SCREENS_MAX_OUTPUT_TOKENS,
    });

    // Fresh run succeeded and committed generation.
    const [freshRun] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, freshRunId));
    expect(freshRun?.status).toBe("succeeded");

    const [updatedProject] = await database.select().from(schema.projects).where(eq(schema.projects.id, project.id));
    expect(updatedProject?.currentGenerationId).toBe(freshRunId);
    expect(updatedProject?.status).toBe("generated");

    // New run reservation stayed under 60,000 Toman and settled cleanly.
    const newReservations = await database
      .select()
      .from(schema.usageReservations)
      .where(eq(schema.usageReservations.runId, freshRunId));
    expect(newReservations).toHaveLength(1);
    expect(newReservations[0]?.state).toBe("settled");
    expect(Number(newReservations[0]?.reservedToman)).toBeLessThanOrEqual(60_000);

    // Prior failed run and its 90,206 Toman held reservation remain 100% UNTOUCHED.
    const [oldRunAfter] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, oldRun.id));
    expect(oldRunAfter?.status).toBe("failed");

    const [oldHeldAfter] = await database
      .select()
      .from(schema.usageReservations)
      .where(eq(schema.usageReservations.id, oldHeldId));
    expect(oldHeldAfter?.state).toBe("held");
    expect(Number(oldHeldAfter?.reservedToman)).toBe(90_206);
    expect(oldHeldAfter?.runId).toBe(oldRun.id);
  });

  it("proves other projects keep untouched global defaults (Kimi-K2.6 + auto-fallback enabled) before and after Ideayar's per-run Flash override", async () => {
    const { project: ideayar } = await seedIdeayarWithPriorHeldReservation("ideayar-iso");
    const otherBefore = await seedOtherProject("other-before");
    const otherAfter = await seedOtherProject("other-after");

    const callsByRun: { project: string; model: string; status: number }[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: unknown, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          model: string;
          messages: { role: string; content: string }[];
        };
        const promptText = body.messages.map((m) => m.content).join("\n");
        const isIdeayar = promptText.includes("ایده‌یار");
        const tag = isIdeayar ? "ideayar" : "other";

        // On otherAfter's first Kimi call, inject a 424 to prove global auto-fallback STILL works for other projects.
        if (!isIdeayar && body.model === arvanDefaultModels.frontend && callsByRun.filter((c) => c.project === "other").length === 1) {
          callsByRun.push({ project: tag, model: body.model, status: 424 });
          return new Response(JSON.stringify({ error: { message: "upstream 424" } }), {
            status: 424,
            headers: { "content-type": "application/json" },
          });
        }

        callsByRun.push({ project: tag, model: body.model, status: 200 });
        return mockArvanOk(body.model, isIdeayar ? validIdeayarPhase2 : validOtherApp, 3200, 1800);
      }),
    );

    // 1. Other project BEFORE Ideayar -> uses global default Kimi-K2.6.
    const runOtherBefore = await enqueueFreshCodeRun(devUser, otherBefore);
    expect(await workOne(undefined, { runId: runOtherBefore })).toBe(true);

    // 2. Ideayar WITH per-run overrides -> uses Gemini-2.5-Flash.
    const runIdeayar = await enqueueFreshCodeRun(devUser, ideayar, {
      runOverrides: IDEAYAR_BOUNDED_FLASH_OVERRIDES,
    });
    expect(await workOne(undefined, { runId: runIdeayar })).toBe(true);

    // 3. Other project AFTER Ideayar -> STILL uses global default Kimi-K2.6 AND still falls back on 424 to Gemini-2.5-Pro!
    const runOtherAfter = await enqueueFreshCodeRun(devUser, otherAfter);
    expect(await workOne(undefined, { runId: runOtherAfter })).toBe(true);

    expect(callsByRun).toEqual([
      { project: "other", model: arvanDefaultModels.frontend, status: 200 },
      { project: "ideayar", model: "Gemini-2.5-Flash", status: 200 },
      { project: "other", model: arvanDefaultModels.frontend, status: 424 },
      { project: "other", model: "Gemini-2.5-Pro", status: 200 },
    ]);

    // Global env and disk override cache remained completely untouched.
    expect(process.env.ARVAN_AGENT_FRONTEND_MODEL).toBeUndefined();
    expect(process.env.AI_RUN_HARD_CAP_TOMAN).toBeUndefined();
    expect(process.env.AI_DISABLE_AUTO_RETRY).toBeUndefined();
    expect(process.env.AI_DISABLE_AUTO_FALLBACK).toBeUndefined();
    expect(getAgentModelOverrides()).toEqual({});
  });

  it("enforces maxGatewayCalls: 1 and blocks a 2nd debugger call BEFORE reaching the gateway", async () => {
    const { project } = await seedIdeayarWithPriorHeldReservation("ideayar-max1");
    const calls: { model: string }[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: unknown, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as { model: string };
        calls.push({ model: body.model });
        // Return broken code so the in-process verifier fails and triggers repair-0 (debugger).
        return mockArvanOk(body.model, brokenFrontendOutput, 5000, 1200);
      }),
    );

    const runId = await enqueueFreshCodeRun(devUser, project, {
      runOverrides: IDEAYAR_BOUNDED_FLASH_OVERRIDES,
    });
    await workOne(undefined, { runId });

    // Only 1 gateway call was ever issued; debugger was blocked BEFORE hitting the gateway!
    expect(calls).toEqual([{ model: "Gemini-2.5-Flash" }]);

    const [run] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId));
    expect(run?.status).toBe("failed");
    expect(run?.error).toContain("سقف تعداد تماس با مدل");
  });

  it("blocks automatic fallback on HTTP 424 and automatic retry on HTTP 429 / truncation when disabled per run", async () => {
    // 1) HTTP 424 -> NO fallback to Gemini-2.5-Pro (1 call total)
    const { project: p424 } = await seedIdeayarWithPriorHeldReservation("ideayar-424");
    const calls424: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: unknown, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as { model: string };
        calls424.push(body.model);
        return new Response(JSON.stringify({ error: { message: "dependency failed" } }), {
          status: 424,
          headers: { "content-type": "application/json" },
        });
      }),
    );
    const run424 = await enqueueFreshCodeRun(devUser, p424, { runOverrides: IDEAYAR_BOUNDED_FLASH_OVERRIDES });
    await workOne(undefined, { runId: run424 });
    expect(calls424).toEqual(["Gemini-2.5-Flash"]);

    // 2) HTTP 429 rate_limit -> NO retry, NO fallback (1 call total)
    const { project: p429 } = await seedIdeayarWithPriorHeldReservation("ideayar-429");
    const calls429: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: unknown, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as { model: string };
        calls429.push(body.model);
        return new Response(JSON.stringify({ error: { message: "rate limit exceeded", type: "rate_limit" } }), {
          status: 429,
          headers: { "content-type": "application/json", "retry-after": "1" },
        });
      }),
    );
    const run429 = await enqueueFreshCodeRun(devUser, p429, { runOverrides: IDEAYAR_BOUNDED_FLASH_OVERRIDES });
    await workOne(undefined, { runId: run429 });
    expect(calls429).toEqual(["Gemini-2.5-Flash"]);

    // 3) Truncated response (finish_reason: "length") -> NO retry with doubled max_tokens (1 call total)
    const { project: pTrunc } = await seedIdeayarWithPriorHeldReservation("ideayar-trunc");
    const callsTrunc: { model: string; maxTokens: number }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: unknown, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as { model: string; max_tokens: number };
        callsTrunc.push({ model: body.model, maxTokens: body.max_tokens });
        return mockArvanOk(body.model, { files: [] }, 4000, 16000, "length");
      }),
    );
    const runTrunc = await enqueueFreshCodeRun(devUser, pTrunc, { runOverrides: IDEAYAR_BOUNDED_FLASH_OVERRIDES });
    await workOne(undefined, { runId: runTrunc });
    expect(callsTrunc).toEqual([{ model: "Gemini-2.5-Flash", maxTokens: FRONTEND_SCREENS_MAX_OUTPUT_TOKENS }]);
  });

  it("blocks BEFORE calling the gateway when per-run runHardCapToman is below estimated reservation, and never weakens a stricter global cap", async () => {
    expect(effectiveRunHardCapToman(60_000, undefined)).toBe(60_000);
    expect(effectiveRunHardCapToman(60_000, "40000")).toBe(40_000);
    expect(effectiveRunHardCapToman(25_000, "40000")).toBe(25_000);

    const { project } = await seedIdeayarWithPriorHeldReservation("ideayar-lowcap");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const runId = await enqueueFreshCodeRun(devUser, project, {
      runOverrides: {
        ...IDEAYAR_BOUNDED_FLASH_OVERRIDES,
        runHardCapToman: 10_000, // Below ~34k Flash reservation
      },
    });
    await workOne(undefined, { runId });

    expect(fetchMock).not.toHaveBeenCalled();
    const [run] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId));
    expect(run?.status).toBe("failed");
    expect(run?.error).toContain("سقف هزینهٔ تجمعی این اجرا");
  });

  it("rejects per-run overrides from non-developer users with HTTP 403", async () => {
    const regularProject = await seedOtherProject("regular-user-app", regularUser);
    await expect(
      enqueueWorkflow(regularUser, regularProject, {
        kind: "code",
        provider: "openai",
        runOverrides: IDEAYAR_BOUNDED_FLASH_OVERRIDES,
      }),
    ).rejects.toMatchObject({ status: 403 });
  });
});
