import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq, sql } from "drizzle-orm";
import * as schema from "../src/lib/db/schema";
import { enqueueFreshCodeRun, IDEAYAR_BOUNDED_FLASH_OVERRIDES } from "../src/lib/workflows/queue";
import { workOne } from "../src/lib/workflows/worker";
import { PRIMARY_DEVELOPER_EMAIL } from "../src/lib/platform/config";
import { appSpecSchema } from "../src/lib/spec";
import { arvanDefaultModels } from "../src/lib/ai/arvan-reference";
import { clearAgentModelCache } from "../src/lib/ai/agent-models";

const mocked = vi.hoisted(() => ({ database: null as unknown }));
vi.mock("../src/lib/db", async () => ({
  db: () => mocked.database,
  schema: await import("../src/lib/db/schema"),
}));

const url = process.env.DISPOSABLE_TEST_DATABASE_URL;

const ideayarSpec = appSpecSchema.parse({
  appName: "ایده‌یار",
  summary: "اپلیکیشن ثبت، دسته‌بندی و پیگیری ایده‌ها",
  language: "fa",
  primaryColor: "#4f46e5",
  designStyle: "modern-vibrant",
  needsBackend: false,
  screens: [
    { name: "صفحه اصلی (داشبورد)", purpose: "نمای کلی", elements: ["کارت آمار", "ثبت ایده"] },
    { name: "لیست ایده‌ها", purpose: "فیلتر و جستجو", elements: ["فیلتر", "کارت ایده"] },
    { name: "جزئیات ایده", purpose: "چک‌لیست قدم‌ها", elements: ["چک‌لیست", "درصد پیشرفت"] },
    { name: "ثبت یا ویرایش ایده", purpose: "فرم ایده", elements: ["عنوان", "توضیح"] },
  ],
  features: [
    "ثبت سریع ایده",
    "چک‌لیست قدم‌ها",
    "درصد پیشرفت",
    "تغییر وضعیت",
    "جستجوی زنده",
    "فیلتر دسته‌بندی",
    "آمار داشبورد",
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
        { name: "status", type: "string" },
      ],
    },
  ],
  businessModules: ["telegram-bale-alerts", "payment-gateway", "seo-pack", "otp-admin"],
});

const otherSpec = appSpecSchema.parse({
  appName: "فهرست خرید",
  summary: "مدیریت خرید روزانه",
  language: "fa",
  needsBackend: false,
  screens: [
    { name: "خانه", purpose: "لیست خرید", elements: ["لیست"] },
    { name: "افزودن", purpose: "فرم", elements: ["عنوان"] },
  ],
  features: ["افزودن", "حذف"],
  dataModel: [{ entity: "Item", fields: [{ name: "id", type: "string" }, { name: "name", type: "string" }] }],
});

const validIdeayarOutput = {
  files: [
    {
      path: "src/App.tsx",
      content: `import { useState } from "react";
import { Layout } from "./components/Layout";
import { INITIAL_IDEAS } from "./data/seed";
import type { Idea } from "./types";
export default function App() {
  const [ideas] = useState<Idea[]>(INITIAL_IDEAS);
  const [screen, setScreen] = useState("screen-1");
  return <Layout activeScreen={screen} onNavigate={setScreen}><ul>{ideas.map((i) => <li key={i.id}>{i.title}</li>)}</ul></Layout>;
}`,
    },
  ],
  libraries: [],
  notes: "ایده‌یار ساخته شد",
};

const validOtherOutput = {
  files: [
    {
      path: "src/App.tsx",
      content: `export default function App() { return <main dir="rtl"><h1>فهرست خرید</h1></main>; }`,
    },
  ],
  libraries: [],
  notes: "فهرست خرید ساخته شد",
};

function mockArvanOk(model: string, payload: unknown) {
  return new Response(
    JSON.stringify({
      model,
      choices: [{ message: { content: JSON.stringify(payload) }, finish_reason: "stop" }],
      usage: { prompt_tokens: 4500, completion_tokens: 2800 },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

describe.skipIf(!url)("PostgreSQL per-run overrides isolation & untouched held reservation", () => {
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
    clearAgentModelCache();
    vi.stubEnv("AI_GATEWAY_KIND", "arvan");
    vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
    vi.stubEnv("AI_GATEWAY_API_KEY", "fake-arvan-staging-key");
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

  it("executes Ideayar fresh bounded Flash run alongside a standard Kimi-K2.6 project in real PostgreSQL without touching prior held reservation", async () => {
    const [ideayar] = await database
      .insert(schema.projects)
      .values({
        userId: devUser.id,
        name: "ایده‌یار",
        slug: "app-2ht2u",
        idea: "مدیریت ایده‌ها",
        aiProvider: "openai",
        kind: "app",
        template: "capacitor",
        needsCloud: false,
        status: "spec_approved",
        spec: ideayarSpec,
        specApprovedAt: new Date("2026-12-05T13:41:24.824Z"),
      })
      .returning();

    const [oldRun] = await database
      .insert(schema.workflowRuns)
      .values({
        projectId: ideayar!.id,
        userId: devUser.id,
        status: "failed",
        input: { kind: "code", provider: "openai" },
        previousStatus: "spec_approved",
        error: "The operation was aborted due to timeout",
        attempts: 1,
        maxTokens: 10_000_000,
      })
      .returning();

    const oldHeldId = "e1f94f04-1073-4efa-8193-7f7b995f28de";
    await database.execute(sql`
      insert into usage_reservations (id, user_id, project_id, run_id, tokens, state, used_platform_key, reserved_toman, quota_exempt)
      values (${oldHeldId}::uuid, ${devUser.id}::uuid, ${ideayar!.id}::uuid, ${oldRun!.id}::uuid, 54374, 'held', true, 90206, true)
    `);

    const [other] = await database
      .insert(schema.projects)
      .values({
        userId: devUser.id,
        name: "فهرست خرید",
        slug: "other-pg",
        idea: "لیست خرید",
        aiProvider: "openai",
        kind: "app",
        template: "capacitor",
        needsCloud: false,
        status: "spec_approved",
        spec: otherSpec,
        specApprovedAt: new Date("2026-12-06T11:00:00.000Z"),
      })
      .returning();

    const calls: { target: string; model: string }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_u: unknown, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          model: string;
          messages: { content: string }[];
        };
        const isIdeayar = body.messages.some((m) => m.content.includes("ایده‌یار"));
        calls.push({ target: isIdeayar ? "ideayar" : "other", model: body.model });
        return mockArvanOk(body.model, isIdeayar ? validIdeayarOutput : validOtherOutput);
      }),
    );

    const freshIdeayarRunId = await enqueueFreshCodeRun(devUser, ideayar!, {
      runOverrides: IDEAYAR_BOUNDED_FLASH_OVERRIDES,
    });
    const otherRunId = await enqueueFreshCodeRun(devUser, other!);

    expect(await workOne(undefined, { runId: freshIdeayarRunId })).toBe(true);
    expect(await workOne(undefined, { runId: otherRunId })).toBe(true);

    expect(calls).toEqual([
      { target: "ideayar", model: "Gemini-2.5-Flash" },
      { target: "other", model: arvanDefaultModels.frontend },
    ]);

    const [oldHeld] = await database
      .select()
      .from(schema.usageReservations)
      .where(eq(schema.usageReservations.id, oldHeldId));
    expect(oldHeld?.state).toBe("held");
    expect(Number(oldHeld?.reservedToman)).toBe(90_206);
    expect(oldHeld?.runId).toBe(oldRun!.id);

    const newRes = await database
      .select()
      .from(schema.usageReservations)
      .where(eq(schema.usageReservations.runId, freshIdeayarRunId));
    expect(newRes).toHaveLength(1);
    expect(newRes[0]?.state).toBe("settled");
    expect(Number(newRes[0]?.reservedToman)).toBeLessThanOrEqual(60_000);
  });
});
