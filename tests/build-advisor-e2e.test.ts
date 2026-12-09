import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";
import { enqueueWorkflow } from "../src/lib/workflows/queue";
import { workOne } from "../src/lib/workflows/worker";
import { PRIMARY_DEVELOPER_EMAIL } from "../src/lib/platform/config";
import { appSpecSchema } from "../src/lib/spec";
import type { BuildQualityProfileId } from "../src/lib/ai/build-advisor";
import { loadAdvisorCalibrationStats } from "../src/lib/ai/build-advisor-calibration";
import { CLASS_API, CLASS_BACKEND, CLASS_SCHEMA, CLASS_UI } from "./fixtures/class-capacity-demo";

const h = vi.hoisted(() => ({
  database: null as unknown,
  currentUser: null as schema.User | null,
}));

vi.mock("../src/lib/db", async () => ({
  db: () => h.database,
  schema: await import("../src/lib/db/schema"),
}));
vi.mock("../src/lib/session", () => ({
  requireApiUser: async () => {
    if (!h.currentUser) throw new Error("No test user");
    return h.currentUser;
  },
}));

import { GET as buildOptionsRoute } from "../src/app/api/projects/[id]/build-options/route";

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let devUser: schema.User;

const classSpec = appSpecSchema.parse({
  appName: "ثبت‌نام کلاس نمونه",
  summary: "معرفی کارگاه و ثبت‌نام با ظرفیت محدود",
  language: "fa",
  screens: [{ name: "ثبت‌نام کلاس", purpose: "معرفی کارگاه و ثبت‌نام" }],
  features: ["ثبت‌نام دوره", "ظرفیت محدود کلاس"],
  needsBackend: true,
});

function arvanJsonResponse(model: string, payload: unknown, promptTokens = 1000, completionTokens = 1200) {
  return new Response(
    JSON.stringify({
      model,
      choices: [{ message: { content: JSON.stringify(payload) }, finish_reason: "stop" }],
      usage: { prompt_tokens: promptTokens, completion_tokens: completionTokens },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

function classifyStep(body: { messages: { role: string; content: string }[] }): string {
  const sys = body.messages.find((m) => m.role === "system")?.content ?? "";
  if (sys.includes("API & Database Contract Architect")) return "architecture";
  if (sys.includes("BACKEND STAGE 1 OF 2 (DATA & SCHEMA ONLY)")) return "backend-schema";
  if (sys.includes("BACKEND STAGE 2 OF 2 (SERVER LOGIC ONLY)")) return "backend-logic";
  if (sys.includes("Lead Frontend Engineer")) return "frontend";
  return "other";
}

function makeFakeGateway(seen: Record<string, string>) {
  return vi.fn(async (_url: unknown, init?: { body?: unknown }) => {
    const body = JSON.parse(String(init?.body ?? "{}"));
    const step = classifyStep(body);
    seen[step] = body.model;
    if (step === "architecture") {
      return arvanJsonResponse(
        body.model,
        {
          summary: "Class registration API with atomic capacity limit",
          modules: [{ name: "registrations", responsibility: "Atomic class registration" }],
          api: [
            {
              method: "GET",
              path: "/api/classes",
              request: "",
              response: JSON.stringify([{ id: 1, title: "کارگاه طراحی وب", remaining: 1 }]),
            },
            {
              method: "POST",
              path: "/api/classes/:id/enroll",
              request: JSON.stringify({ name: "string", contact: "09123456789" }),
              response: JSON.stringify({ code: "ENROLLED", id: "1" }),
            },
          ],
          tables: [
            { name: "classes", columns: ["id integer primary key", "title text not null", "capacity integer not null"] },
            { name: "registrations", columns: ["id bigint primary key", "class_id integer not null", "name text not null", "contact text not null"] },
          ],
          acceptance: ["Capacity is strictly enforced"],
          journeys: [],
        },
        900,
        450,
      );
    }
    if (step === "frontend") {
      return arvanJsonResponse(
        body.model,
        {
          files: [{ path: "src/App.tsx", content: CLASS_UI }],
          libraries: [],
          notes: "رابط کاربری آماده شد",
        },
        1400,
        1800,
      );
    }
    if (step === "backend-schema") {
      return arvanJsonResponse(
        body.model,
        {
          files: [{ path: "db/schema.sql", content: CLASS_SCHEMA }],
          libraries: [],
          notes: "اسکیما آماده شد",
        },
        800,
        400,
      );
    }
    if (step === "backend-logic") {
      return arvanJsonResponse(
        body.model,
        {
          files: [
            { path: "server/enrollment.ts", content: CLASS_BACKEND },
            { path: "server/app.ts", content: CLASS_API },
          ],
          libraries: [],
          notes: "منطق سرور آماده شد",
        },
        1200,
        1100,
      );
    }
    throw new Error(`Unexpected stage: ${step}`);
  });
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
  h.currentUser = devUser!;
  vi.stubEnv("AI_GATEWAY_KIND", "arvan");
  vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
  vi.stubEnv("AI_GATEWAY_API_KEY", "test-arvan-secret-key");
  vi.stubEnv("AI_ADAPTIVE_MODEL_ROUTING", "1");
  vi.stubEnv("AI_ADAPTIVE_ARVAN_MODELS", "Gemini-2.5-Flash,Kimi-K2.6,Gemini-2.5-Pro,Gemini-3.1-Pro-Preview,GPT-5.4");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Build Advisor E2E: profile model routing, budget guards, telemetry, and empirical calibration", () => {
  it.each<{
    profile: BuildQualityProfileId;
    allowGptFlagship: string;
    expected: Record<string, string>;
  }>([
    {
      profile: "economy",
      allowGptFlagship: "0",
      expected: {
        architecture: "Gemini-2.5-Flash",
        frontend: "Gemini-2.5-Flash",
        "backend-schema": "Gemini-2.5-Flash",
        "backend-logic": "Gemini-2.5-Flash",
      },
    },
    {
      profile: "balanced",
      allowGptFlagship: "0",
      expected: {
        architecture: "Kimi-K2.6",
        frontend: "Gemini-2.5-Flash",
        "backend-schema": "Kimi-K2.6",
        "backend-logic": "Kimi-K2.6",
      },
    },
    {
      profile: "precise",
      allowGptFlagship: "0",
      expected: {
        architecture: "Kimi-K2.6",
        frontend: "Gemini-2.5-Flash",
        "backend-schema": "Gemini-3.1-Pro-Preview",
        "backend-logic": "Kimi-K2.6",
      },
    },
    {
      profile: "flagship",
      allowGptFlagship: "0",
      expected: {
        architecture: "Gemini-3.1-Pro-Preview",
        frontend: "Gemini-2.5-Flash",
        "backend-schema": "Gemini-3.1-Pro-Preview",
        "backend-logic": "Gemini-3.1-Pro-Preview",
      },
    },
    {
      profile: "flagship",
      allowGptFlagship: "1",
      expected: {
        architecture: "Gemini-3.1-Pro-Preview",
        frontend: "Gemini-2.5-Flash",
        "backend-schema": "Gemini-3.1-Pro-Preview",
        "backend-logic": "Gemini-3.1-Pro-Preview",
      },
    },
  ])(
    "routes all staged steps for qualityProfile=$profile (allowGptFlagship=$allowGptFlagship) and stamps authoritative advisorMeta",
    async ({ profile, allowGptFlagship, expected }) => {
      vi.stubEnv("AI_ADVISOR_ALLOW_GPT_FLAGSHIP", allowGptFlagship);
      const [project] = await database
        .insert(schema.projects)
        .values({
          userId: devUser!.id,
          name: "ثبت‌نام کلاس نمونه",
          slug: `advisor-${profile}-${allowGptFlagship}`,
          idea: "ثبت‌نام دوره با ظرفیت محدود",
          aiProvider: "openai",
          kind: "website",
          template: "web",
          needsCloud: true,
          status: "spec_approved",
          spec: classSpec,
          specApprovedAt: new Date("2026-12-08T10:00:00Z"),
        })
        .returning();

      const seen: Record<string, string> = {};
      vi.stubGlobal("fetch", makeFakeGateway(seen));

      // Attempt to pass a spoofed advisorMeta from caller; server must overwrite it authoritatively.
      const runId = await enqueueWorkflow(devUser!, project!, {
        kind: "code",
        provider: "openai",
        qualityProfile: profile,
        advisorMeta: { complexityScore: 5, complexityLevel: "simple", recommendedProfile: "economy" },
        runOverrides: { maxGatewayCalls: 4, disableAutoRetry: true, disableAutoFallback: true },
      });

      const [storedRun] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId));
      expect(storedRun?.input.qualityProfile).toBe(profile);
      expect(storedRun?.input.advisorMeta).toEqual({
        modelRevision: 2,
        complexityScore: 66,
        complexityLevel: "complex",
        recommendedProfile: "precise",
      });

      await workOne();

      const [finishedRun] = await database
        .select()
        .from(schema.workflowRuns)
        .where(eq(schema.workflowRuns.id, runId));
      expect(finishedRun?.status).toBe("succeeded");
      expect(seen).toEqual(expected);
    },
  );

  it("still enforces runHardCapToman and maxGatewayCalls regardless of selected qualityProfile", async () => {
    const [project] = await database
      .insert(schema.projects)
      .values({
        userId: devUser!.id,
        name: "ثبت‌نام کلاس با سقف سخت",
        slug: "advisor-hard-cap",
        idea: "ثبت‌نام دوره با ظرفیت محدود",
        aiProvider: "openai",
        kind: "website",
        template: "web",
        needsCloud: true,
        status: "spec_approved",
        spec: classSpec,
        specApprovedAt: new Date("2026-12-08T10:00:00Z"),
      })
      .returning();

    const fetchSpy = vi.fn(async () => {
      throw new Error("Gateway must not be called when maxGatewayCalls < required stages");
    });
    vi.stubGlobal("fetch", fetchSpy);

    // 4 stages required, but maxGatewayCalls is 3 -> must halt before call #1.
    const runId = await enqueueWorkflow(devUser!, project!, {
      kind: "code",
      provider: "openai",
      qualityProfile: "flagship",
      runOverrides: { maxGatewayCalls: 3, runHardCapToman: 500_000, disableAutoRetry: true, disableAutoFallback: true },
    });

    await workOne();
    const [run] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId));
    expect(run?.status).toBe("failed");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("calibrates GET /api/projects/[id]/build-options from real historical workflow_runs, evaluations, and usage_records", async () => {
    const [project] = await database
      .insert(schema.projects)
      .values({
        userId: devUser!.id,
        name: "ثبت‌نام کلاس کالیبره",
        slug: "advisor-calibration",
        idea: "ثبت‌نام دوره با ظرفیت محدود",
        aiProvider: "openai",
        kind: "website",
        template: "web",
        needsCloud: true,
        status: "spec_approved",
        spec: classSpec,
        specApprovedAt: new Date("2026-12-08T10:00:00Z"),
      })
      .returning();

    // Seed 6 historical completed `balanced` runs (5 first-pass passed, 1 failed) + 2 `economy` runs
    const seededRuns: { profile: BuildQualityProfileId; passed: boolean; costToman: number }[] = [
      { profile: "balanced", passed: true, costToman: 11_000 },
      { profile: "balanced", passed: true, costToman: 12_500 },
      { profile: "balanced", passed: true, costToman: 13_000 },
      { profile: "balanced", passed: true, costToman: 13_500 },
      { profile: "balanced", passed: true, costToman: 14_000 },
      { profile: "balanced", passed: false, costToman: 15_000 },
      { profile: "economy", passed: true, costToman: 4_500 },
      { profile: "economy", passed: false, costToman: 5_500 },
    ];

    for (const item of seededRuns) {
      const [run] = await database
        .insert(schema.workflowRuns)
        .values({
          projectId: project!.id,
          userId: devUser!.id,
          status: item.passed ? "succeeded" : "failed",
          previousStatus: "spec_approved",
          input: {
            kind: "code",
            provider: "openai",
            qualityProfile: item.profile,
            advisorMeta: {
              modelRevision: 2,
              complexityScore: 66,
              complexityLevel: "complex",
              recommendedProfile: "precise",
            },
          },
        })
        .returning();

      await database.insert(schema.evaluations).values({
        runId: run!.id,
        round: 0,
        status: item.passed ? "passed" : "failed",
        report: { status: item.passed ? "passed" : "failed", checks: [], log: "", screenshots: [] },
      });

      await database.insert(schema.usageRecords).values({
        userId: devUser!.id,
        projectId: project!.id,
        runId: run!.id,
        provider: "openai",
        model: item.profile === "balanced" ? "Kimi-K2.6" : "Gemini-2.5-Flash",
        purpose: "code",
        inputTokens: 8000,
        outputTokens: 6000,
        usedPlatformKey: true,
        estimatedCostToman: item.costToman,
      });
    }

    const rawStats = await loadAdvisorCalibrationStats("code", "complex");
    expect(rawStats.balanced?.sampleCount).toBe(6);
    expect(rawStats.balanced?.firstPassSuccessCount).toBe(5);
    expect(rawStats.economy?.sampleCount).toBe(2);
    expect(rawStats.economy?.firstPassSuccessCount).toBe(1);

    const res = await buildOptionsRoute(
      new Request(`http://localhost/api/projects/${project!.id}/build-options?kind=code`),
      { params: Promise.resolve({ id: project!.id }) },
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      calibrationSummary: { source: string; totalSamples: number };
      options: {
        id: string;
        calibration: { source: string; sampleCount: number; empiricalFirstPassRate?: number; empiricalAvgCostToman?: number };
      }[];
    };

    expect(json.calibrationSummary).toEqual({ source: "empirical", totalSamples: 8 });
    const balancedOpt = json.options.find((o) => o.id === "balanced")!;
    expect(balancedOpt.calibration).toEqual({
      source: "empirical",
      sampleCount: 6,
      empiricalFirstPassRate: 83,
      empiricalAvgCostToman: 13_167,
    });
    const economyOpt = json.options.find((o) => o.id === "economy")!;
    expect(economyOpt.calibration).toEqual({
      source: "blended",
      sampleCount: 2,
      empiricalFirstPassRate: 50,
      empiricalAvgCostToman: 5_000,
    });
  });
});
