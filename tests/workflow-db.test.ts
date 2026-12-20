import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { sql } from "drizzle-orm";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import * as schema from "../src/lib/db/schema";
import { enqueueWorkflow, resumeWorkflow, claimRun, taskStore, renewLease, workflowView } from "../src/lib/workflows/queue";
import { reserveUsage, settleUsage } from "../src/lib/workflows/budgets";
import { usageSummary } from "../src/lib/billing/subscription";
import { workOne } from "../src/lib/workflows/worker";
import { appSpecSchema } from "../src/lib/spec";
import { approveSpec } from "../src/lib/pipeline";
import { WorkflowYield } from "../src/lib/workflows/yield";
import { configuredLiaraPrice, saveTariff } from "../src/lib/ai/admin-pricing";
import { projectCost } from "../src/lib/billing/project-cost";
import { saveVisualProject, loadVisualProject } from "../src/lib/visual/store";
import { PRIMARY_DEVELOPER_EMAIL, getPlatformConfig } from "../src/lib/platform/config";

const h = vi.hoisted(() => ({ database: null as unknown, agents: vi.fn() }));
vi.mock("../src/lib/db", async () => ({
  db: () => h.database,
  schema: await import("../src/lib/db/schema"),
}));
vi.mock("../src/lib/agents/orchestrator", () => ({ runAgents: h.agents }));
let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let user: schema.User, project: schema.Project;
const input = { kind: "spec", provider: "openai" } as const;
const spec = appSpecSchema.parse({
  appName: "آزمایش",
  summary: "آزمایش صف",
  features: ["ثبت"],
  screens: [{ name: "خانه", purpose: "نمایش" }],
});

beforeAll(async () => {
  client = new PGlite();
  for (const file of readdirSync("drizzle")
    .filter((f) => /^\d.*\.sql$/.test(f))
    .sort())
    await client.exec(readFileSync(`drizzle/${file}`, "utf8"));
  database = drizzle(client, { schema });
  h.database = database;
}, 60000);
afterAll(async () => {
  await client.close();
});
beforeEach(async () => {
  await client.exec("DELETE FROM ai_tariffs; DELETE FROM rate_limits; DELETE FROM users;");
  [user] = await database.insert(schema.users).values({ email: "test@example.com" }).returning();
  [project] = await database
    .insert(schema.projects)
    .values({
      userId: user!.id,
      name: "Test",
      slug: "test",
      idea: "A test application",
      aiProvider: "openai",
    })
    .returning();
  vi.clearAllMocks();
});

describe("migrations and durable execution", () => {
  it("pins the approved design to a queued run and prevents resuming it after a new approval", async () => {
    const first = await approveSpec(project, {
      ...spec,
      screens: [...spec.screens, { name: "رزرو", purpose: "انتخاب", elements: [] }],
      designFlow: { screens: ["خانه", "رزرو"], buttons: ["رزرو نوبت"] },
    });
    const revision = first.spec?.designFlow?.revision;
    expect(revision).toMatch(/^[a-f0-9-]{36}$/);
    const same = await approveSpec(first, first.spec!);
    expect(same.spec?.designFlow?.revision).toBe(revision);
    const runId = await enqueueWorkflow(user, same, { kind: "code", provider: "openai" });
    expect((await claimRun(runId))?.input.approvedDesignRevision).toBe(revision);
    await expect(approveSpec(same, { ...same.spec!, primaryColor: "#111111" })).rejects.toMatchObject({ status: 409 });

    await database.execute(sql`update workflow_runs set status='failed' where id=${runId}`);
    const changed = await approveSpec(same, { ...same.spec!, primaryColor: "#111111" });
    expect(changed.spec?.designFlow?.revision).not.toBe(revision);
    await expect(resumeWorkflow(user, changed)).rejects.toMatchObject({ status: 409 });
  });

  it("persists administrator tariffs and uses them only for the exact Liara platform model", async () => {
    const model = "google/gemini-2.5-pro";
    await saveTariff(user!.id, { model, inputTomanPerMillion: 100, outputTomanPerMillion: 400 });
    expect(await configuredLiaraPrice("https://ai.liara.ir/v1", "platform", model)).toMatchObject({ inputTomanPerMillion: 100, outputTomanPerMillion: 400 });
    expect(await configuredLiaraPrice("https://example.com", "platform", model)).toBeNull();
    expect(await configuredLiaraPrice("https://ai.liara.ir/v1", "user", model)).toBeNull();
    await saveTariff(user!.id, { model, inputTomanPerMillion: 200, outputTomanPerMillion: 500 });
    expect(await configuredLiaraPrice("https://ai.liara.ir/v1", "platform", model)).toMatchObject({ inputTomanPerMillion: 200 });
  });

  it("hides historical verifier tasks from the team without deleting saved data", async () => {
    await enqueueWorkflow(user!, project!, input);
    const run = (await claimRun())!;
    await taskStore(run, new AbortController().signal).step("verify-0", "verifier", {}, async () => ({ status: "failed", checks: [], screenshots: [] }));
    const view = await workflowView(project!.id);
    expect(view?.tasks.find((task) => task.role === "verifier")).toBeUndefined();
    expect((await database.select().from(schema.agentTasks))[0]?.status).toBe("succeeded");
  });
  it("supports a fresh install using the single-statement SQL file", async () => {
    const fresh = new PGlite();
    try {
      await fresh.exec(readFileSync("drizzle/all-in-one.sql", "utf8"));
      await expect(fresh.query("select provisioning_token,lease_expires_at from deployments")).resolves.toHaveProperty(
        "rows",
        [],
      );
      const functions = await fresh.query<{ count: number }>(
        "select count(*)::int as count from pg_proc where proname in ('reserve_ai_usage','complete_payment')",
      );
      expect(functions.rows[0]?.count).toBe(2);
    } finally {
      await fresh.close();
    }
  });
  it("includes the formerly missing deployment lease columns", async () => {
    await expect(database.select().from(schema.deployments)).resolves.toEqual([]);
  });
  it("admits one active workflow per project, including simultaneous enqueue attempts", async () => {
    const results = await Promise.allSettled([
      enqueueWorkflow(user!, project!, input),
      enqueueWorkflow(user!, project!, input),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await database.select().from(schema.workflowRuns)).toHaveLength(1);
  });
  it("recovers an expired lease and rejects writes from the stale worker", async () => {
    await enqueueWorkflow(user!, project!, input);
    const first = (await claimRun())!;
    await client.query("update workflow_runs set lease_expires_at=now()-interval '1 second' where id=$1", [first.id]);
    const second = (await claimRun())!;
    expect(second.id).toBe(first.id);
    expect(second.owner_token).not.toBe(first.owner_token);
    await expect(renewLease(first)).rejects.toThrow();
    await expect(
      taskStore(first, new AbortController().signal).step("test", "designer", {}, async () => ({})),
    ).rejects.toThrow("lease lost");
    const store = taskStore(second, new AbortController().signal),
      action = vi.fn().mockResolvedValue({ answer: 42 });
    await store.step("test", "designer", {}, action);
    await store.step("test", "designer", {}, action);
    expect(action).toHaveBeenCalledOnce();
    await store.step("test", "designer", { changed: true }, action);
    expect(action).toHaveBeenCalledTimes(2);
  });
  it("exposes task progress and screenshot names without sending image payloads in every poll", async () => {
    await enqueueWorkflow(user!, project!, input);
    const run = (await claimRun())!;
    await taskStore(run, new AbortController().signal).step("verify-0", "verifier", {}, async () => ({
      screenshots: [{ name: "mobile", mime: "image/png", data: "private-png-bytes" }],
    }));
    const view = await workflowView(project!.id);
    expect(view?.screenshots[0]?.name).toBe("mobile");
    expect(JSON.stringify(view)).not.toContain("private-png-bytes");
  });
  it("commits requirements and terminal state through the worker", async () => {
    h.agents.mockResolvedValue({ spec });
    await enqueueWorkflow(user!, project!, input);
    expect(await workOne()).toBe(true);
    const [run] = await database.select().from(schema.workflowRuns);
    const [fresh] = await database.select().from(schema.projects);
    expect(run?.status).toBe("succeeded");
    expect(fresh?.spec?.appName).toBe("آزمایش");
    expect(fresh?.status).toBe("spec_ready");
    expect(await workOne()).toBe(false);
  });
  it("targets a run without taking another queued project's job", async () => {
    const id = await enqueueWorkflow(user!, project!, input);
    expect(await claimRun(randomUUID())).toBeNull();
    expect((await claimRun(id))?.id).toBe(id);
  });
  it("replays checkpoints across Vercel invocations and drains the parallel implementation phase", async () => {
    const id = await enqueueWorkflow(user!, project!, input);
    const run = (await claimRun(id))!;
    const signal = new AbortController().signal;
    const first = taskStore(run, signal, true);
    const action = vi.fn().mockResolvedValue({ data: "architecture" });
    await first.step("architecture", "architect", {}, action);
    await expect(first.step("design", "designer", {}, action)).rejects.toBeInstanceOf(WorkflowYield);
    expect(action).toHaveBeenCalledOnce();
    const second = taskStore(run, signal, true);
    await second.step("architecture", "architect", {}, action);
    await second.step("design", "designer", {}, action);
    expect(action).toHaveBeenCalledTimes(2);
    const third = taskStore(run, signal, true);
    await Promise.all([third.step("frontend", "frontend", {}, action), third.step("backend", "backend", {}, action)]);
    await expect(third.step("verify-0", "verifier", {}, action)).rejects.toBeInstanceOf(WorkflowYield);
    expect((await database.select().from(schema.agentTasks)).every((task) => task.status === "succeeded")).toBe(true);
  });
  it("yields without failing the workflow or spending recovery attempts", async () => {
    const id = await enqueueWorkflow(user!, project!, input);
    h.agents.mockImplementation(async ({ store }) => {
      await store.step("requirements", "architect", {}, async () => spec);
      await store.step("later", "designer", {}, async () => ({}));
      return { spec };
    });
    await workOne(undefined, { runId: id, slice: true });
    let [run] = await database.select().from(schema.workflowRuns);
    expect(run).toMatchObject({ status: "queued", attempts: 0, ownerToken: null, error: null });
    await workOne(undefined, { runId: id, slice: true });
    [run] = await database.select().from(schema.workflowRuns);
    expect(run?.status).toBe("succeeded");
  });
  it("keeps existing project data when a specialist fails", async () => {
    h.agents.mockRejectedValue(new Error("Model unavailable"));
    await enqueueWorkflow(user!, project!, input);
    await workOne();
    const [run] = await database.select().from(schema.workflowRuns);
    const [fresh] = await database.select().from(schema.projects);
    expect(run?.status).toBe("failed");
    expect(fresh?.status).toBe("draft");
    expect(fresh?.lastError).toContain("Model unavailable");
  });
  it("prevents requirements edits while a workflow owns the project", async () => {
    await enqueueWorkflow(user!, project!, input);
    await expect(approveSpec(project!, spec)).rejects.toMatchObject({
      status: 409,
    });
    expect((await database.select().from(schema.projects))[0]?.spec).toBeNull();
  });
  it("saves a validated generation and its project pointer together", async () => {
    await database.execute(
      sql`update projects set spec=${JSON.stringify(spec)}::jsonb,spec_approved_at=now() where id=${project!.id}`,
    );
    [project] = await database.select().from(schema.projects);
    h.agents.mockResolvedValue({
      code: {
        files: [{ path: "src/App.tsx", content: "app" }],
        aiFiles: [{ path: "src/App.tsx", content: "app" }],
        libraries: [],
        warnings: [],
        notes: "Verified",
        model: "test-model",
      },
    });
    const id = await enqueueWorkflow(user!, project!, {
      kind: "code",
      provider: "openai",
    });
    await workOne();
    const [fresh] = await database.select().from(schema.projects);
    expect(fresh?.currentGenerationId).toBe(id);
    expect((await database.select().from(schema.generationJobs))[0]?.status).toBe("succeeded");
    expect((await database.select().from(schema.workflowRuns))[0]?.status).toBe("succeeded");
  });
  it("recovers after saving a generation without repeating the AI calls", async () => {
    const id = await enqueueWorkflow(user!, project!, input);
    await claimRun();
    await database.insert(schema.generationJobs).values({
      id,
      projectId: project!.id,
      kind: "spec",
      provider: "openai",
      model: "test",
      status: "succeeded",
    });
    await database.execute(
      sql`update projects set spec=${JSON.stringify(spec)}::jsonb,status='spec_ready' where id=${project!.id}`,
    );
    await database.execute(sql`update workflow_runs set lease_expires_at=now()-interval '1 second' where id=${id}`);
    await workOne();
    expect(h.agents).not.toHaveBeenCalled();
    expect((await database.select().from(schema.workflowRuns))[0]?.status).toBe("succeeded");
    expect(await database.select().from(schema.generationJobs)).toHaveLength(1);
  });
});

describe("atomic token reservations", () => {
  it("counts in-flight requests and settles measured usage exactly once", async () => {
    const ceilings = { platform_day: 100000, platform_month: 100000, user_day: 100000, user_month: 100000, project_day: 100000, project_month: 100000, run: 100000 };
    vi.stubEnv("AI_TOMAN_LIMITS_JSON", JSON.stringify({ common: ceilings, free: ceilings }));
    const first = await reserveUsage(user!.id, undefined, 60000, true, { projectId: project!.id, amount: 10 });
    await expect(reserveUsage(user!.id, undefined, 50000, true, { projectId: project!.id, amount: 10 })).rejects.toMatchObject({ status: 429 });
    const details = {
      provider: "openai",
      model: "test",
      purpose: "code",
      inputTokens: 1000,
      outputTokens: 2000,
      estimatedCostToman: 1500,
      tariffSnapshot: { inputTomanPerMillion: 500000, outputTomanPerMillion: 500000, updatedAt: "2026-11-16T00:00:00Z", source: "administrator" },
      role: "frontend",
    };
    await settleUsage(first, details);
    await settleUsage(first, details);
    const records = await database.select().from(schema.usageRecords);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ reservationId: first, estimatedCostToman: 1500, agentRole: "frontend", tariffSnapshot: details.tariffSnapshot });
    await expect(reserveUsage(user!.id, undefined, 97000, true, { projectId: project!.id, amount: 10 })).resolves.toBeTypeOf("string");
    await expect(reserveUsage(user!.id, undefined, 1, true, { projectId: project!.id, amount: 10 })).rejects.toMatchObject({ status: 429 });
  });
  it("enforces a workflow budget even with a personal API key", async () => {
    const runId = await enqueueWorkflow(user!, project!, input);
    await claimRun();
    await client.query("update workflow_runs set max_tokens=10000 where id=$1", [runId]);
    await reserveUsage(user!.id, runId, 6000, false);
    await expect(reserveUsage(user!.id, runId, 5000, false)).rejects.toMatchObject({ status: 429 });
  });
});

describe("payment and subscription transaction", () => {
  it("rolls back payment status when granting the subscription fails, then retries safely", async () => {
    const [payment] = await database
      .insert(schema.payments)
      .values({
        userId: user!.id,
        plan: "plus",
        provider: "stripe",
        amount: 2000,
        currency: "usd",
      })
      .returning();
    await client.exec(
      "CREATE FUNCTION reject_test_subscription() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test failure'; END; $$; CREATE TRIGGER reject_test_subscription BEFORE INSERT ON subscriptions FOR EACH ROW EXECUTE FUNCTION reject_test_subscription();",
    );
    await expect(client.query("select complete_payment($1,'receipt')", [payment!.id])).rejects.toThrow("test failure");
    expect((await database.select().from(schema.payments))[0]?.status).toBe("pending");
    await client.exec(
      "DROP TRIGGER reject_test_subscription ON subscriptions; DROP FUNCTION reject_test_subscription();",
    );
    await client.query("select complete_payment($1,'receipt')", [payment!.id]);
    const before = (await database.select().from(schema.subscriptions))[0]!.currentPeriodEnd;
    await client.query("select complete_payment($1,'receipt')", [payment!.id]);
    expect((await database.select().from(schema.subscriptions))[0]!.currentPeriodEnd).toEqual(before);
    expect((await database.select().from(schema.payments))[0]?.status).toBe("paid");
  });
  it("extends two separate purchases rather than overwriting their periods", async () => {
    for (let i = 0; i < 2; i++) {
      const [payment] = await database
        .insert(schema.payments)
        .values({
          userId: user!.id,
          plan: "plus",
          provider: "stripe",
          amount: 2000,
          currency: "usd",
          reference: randomUUID(),
        })
        .returning();
      await client.query("select complete_payment($1,'receipt')", [payment!.id]);
    }
    const [sub] = await database.select().from(schema.subscriptions);
    expect(sub!.currentPeriodEnd.getTime() - Date.now()).toBeGreaterThan(59 * 86400000);
  });
});

describe("atomic toman reservations", () => {
  const limits = { platform_day: 100, platform_month: 100, user_day: 100, user_month: 100, project_day: 100, project_month: 100, run: 100 };
  beforeEach(() => vi.stubEnv("AI_TOMAN_LIMITS_JSON", JSON.stringify({ common: limits, free: limits })));
  afterAll(() => vi.unstubAllEnvs());
  it("admits at most one concurrent reservation that exhausts a shared cap", async () => {
    const attempt = () => reserveUsage(user!.id, undefined, 100, true, { projectId: project!.id, amount: 60 });
    const results = await Promise.allSettled([attempt(), attempt()]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter(r => r.status === "rejected")).toHaveLength(1);
  });
  it("refuses unconfigured or unknown cost and preserves BYOK", async () => {
    vi.stubEnv("AI_TOMAN_LIMITS_JSON", "{}");
    await expect(reserveUsage(user!.id, undefined, 100, true, { amount: 1 })).rejects.toMatchObject({ status: 503 });
    await expect(reserveUsage(user!.id, undefined, 100, true)).rejects.toMatchObject({ status: 503 });
    await expect(reserveUsage(user!.id, undefined, 100, false)).resolves.toBeTypeOf("string");
  });
  it("never treats legacy unknown usage as zero", async () => {
    await database.insert(schema.usageRecords).values({ userId: user!.id, provider: "openai", model: "old", purpose: "spec", inputTokens: 1, outputTokens: 1, usedPlatformKey: true });
    await expect(reserveUsage(user!.id, undefined, 100, true, { amount: 1 })).rejects.toMatchObject({ status: 429 });
  });
});

describe("developer quota exemption and platform-key accounting", () => {
  const tightLimits = { platform_day: 10, platform_month: 10, user_day: 10, user_month: 10, project_day: 10, project_month: 10, run: 10 };
  beforeEach(() => vi.stubEnv("AI_TOMAN_LIMITS_JSON", JSON.stringify({ common: tightLimits, free: tightLimits })));
  afterAll(() => vi.unstubAllEnvs());

  it("allows developers above internal token, monetary, and workflow run caps while recording used_platform_key=true", async () => {
    const [dev] = await database.insert(schema.users).values({ email: PRIMARY_DEVELOPER_EMAIL }).returning();
    const [devProject] = await database
      .insert(schema.projects)
      .values({ userId: dev!.id, name: "DevApp", slug: "dev-app", idea: "Developer project", aiProvider: "openai" })
      .returning();
    const runId = await enqueueWorkflow(dev!, devProject!, input);
    await claimRun(runId);
    // Simulate a legacy run with a tight max_tokens ceiling.
    await client.query("update workflow_runs set max_tokens=1000 where id=$1", [runId]);

    // Reserve well above workflow max_tokens (1000), plan tokens, and money limits (10 toman).
    const res1 = await reserveUsage(dev!.id, runId, 500_000, true, { projectId: devProject!.id, amount: 50_000 });
    const res2 = await reserveUsage(dev!.id, runId, 500_000, true, { projectId: devProject!.id, amount: 50_000 });
    await settleUsage(res1, {
      projectId: devProject!.id,
      provider: "arvan",
      model: "Kimi-K2.6",
      purpose: "code",
      inputTokens: 12_000,
      outputTokens: 8_000,
      runId,
      role: "frontend",
      estimatedCostToman: 14_000,
    });
    await settleUsage(res2, {
      projectId: devProject!.id,
      provider: "arvan",
      model: "Gemini-2.5-Pro",
      purpose: "code",
      inputTokens: 10_000,
      outputTokens: 5_000,
      runId,
      role: "architect",
      estimatedCostToman: 10_000,
    });

    const reservations = await database.select().from(schema.usageReservations);
    expect(reservations).toHaveLength(2);
    expect(reservations.every((r) => r.usedPlatformKey === true)).toBe(true);

    const records = await database.select().from(schema.usageRecords);
    expect(records).toHaveLength(2);
    expect(records.every((r) => r.usedPlatformKey === true)).toBe(true);
    expect(records.reduce((sum, r) => sum + (r.estimatedCostToman ?? 0), 0)).toBe(24_000);
  });

  it("never ignores allowed=false for developers when the workflow run is not running", async () => {
    const [dev] = await database.insert(schema.users).values({ email: PRIMARY_DEVELOPER_EMAIL }).returning();
    const [devProject] = await database
      .insert(schema.projects)
      .values({ userId: dev!.id, name: "DevApp2", slug: "dev-app-2", idea: "Developer project", aiProvider: "openai" })
      .returning();
    const runId = await enqueueWorkflow(dev!, devProject!, input);
    // Run is still queued (not running), so reserve_ai_usage_exempt must return false and reserveUsage must throw.
    await expect(reserveUsage(dev!.id, runId, 5000, true, { projectId: devProject!.id, amount: 50 })).rejects.toMatchObject({ status: 409 });
    expect(await database.select().from(schema.usageReservations)).toHaveLength(0);
  });

  it("keeps regular users on Max subscription or with panel developer label subject to internal caps", async () => {
    const [maxUser] = await database.insert(schema.users).values({ email: "max-subscriber@example.com" }).returning();
    const [maxProject] = await database
      .insert(schema.projects)
      .values({ userId: maxUser!.id, name: "MaxApp", slug: "max-app", idea: "Max subscriber project", aiProvider: "openai" })
      .returning();
    await database.insert(schema.subscriptions).values({
      userId: maxUser!.id,
      plan: "max",
      currentPeriodEnd: new Date(Date.now() + 30 * 86400_000),
    });
    // Even if a panel label marks them as developer, it must NOT grant quota exemption.
    const cfg = getPlatformConfig();
    cfg.userRoles["max-subscriber@example.com"] = "developer";
    try {
      await expect(
        reserveUsage(maxUser!.id, undefined, 1000, true, { projectId: maxProject!.id, amount: 50 }),
      ).rejects.toMatchObject({ status: 429 });
    } finally {
      delete cfg.userRoles["max-subscriber@example.com"];
    }
  });

  it("isolates developer unpriced exempt calls so Free (0% usage) and Max (~10% usage) accounts complete Spec", async () => {
    const realisticLimits = {
      platform_day: 2_000_000,
      platform_month: 20_000_000,
      user_day: 500_000,
      user_month: 5_000_000,
      project_day: 500_000,
      project_month: 5_000_000,
      run: 250_000,
    };
    vi.stubEnv("AI_TOMAN_LIMITS_JSON", JSON.stringify({ common: realisticLimits, free: realisticLimits }));

    // 1. Developer makes an unpriced platform call (e.g. vision / unpriced model -> reserved_toman = NULL).
    const [dev] = await database.insert(schema.users).values({ email: PRIMARY_DEVELOPER_EMAIL }).returning();
    const [devProj] = await database
      .insert(schema.projects)
      .values({ userId: dev!.id, name: "DevVision", slug: "dev-vision", idea: "Vision", aiProvider: "openai" })
      .returning();
    const devRes = await reserveUsage(dev!.id, undefined, 10_000, true, { projectId: devProj!.id, amount: 0 });
    await settleUsage(devRes, {
      projectId: devProj!.id,
      provider: "arvan",
      model: "Gemini-2.5-Pro",
      purpose: "spec",
      inputTokens: 2000,
      outputTokens: 1000,
      estimatedCostToman: null,
    });

    // 2. Free account with 0% usage runs Spec end-to-end.
    const freeRunId = await enqueueWorkflow(user!, project!, input);
    h.agents.mockImplementationOnce(async ({ runId, userId, project: proj, store }) => {
      const out = await store.step("requirements", "architect", { idea: proj.idea }, async () => {
        const resId = await reserveUsage(userId, runId, 16_000, true, { projectId: proj.id, amount: 64_000 });
        await settleUsage(resId, {
          projectId: proj.id,
          provider: "arvan",
          model: "Gemini-2.5-Pro",
          purpose: "spec",
          inputTokens: 2500,
          outputTokens: 1500,
          runId,
          role: "architect",
          estimatedCostToman: 5800,
        });
        return { spec };
      });
      return out;
    });
    expect(await workOne(undefined, { runId: freeRunId })).toBe(true);
    expect((await workflowView(project!.id))?.status).toBe("succeeded");

    // 3. Max account with ~10% weekly usage (500k of 5M) runs Spec end-to-end.
    const [maxUser] = await database.insert(schema.users).values({ email: "max-spec@example.com" }).returning();
    const [maxProj] = await database
      .insert(schema.projects)
      .values({ userId: maxUser!.id, name: "MaxSpec", slug: "max-spec", idea: "Max app", aiProvider: "openai" })
      .returning();
    await database.insert(schema.subscriptions).values({
      userId: maxUser!.id,
      plan: "max",
      currentPeriodEnd: new Date(Date.now() + 30 * 86400_000),
    });
    const priorRes = await reserveUsage(maxUser!.id, undefined, 500_000, true, { projectId: maxProj!.id, amount: 50_000 });
    await settleUsage(priorRes, {
      projectId: maxProj!.id,
      provider: "arvan",
      model: "Gemini-2.5-Pro",
      purpose: "code",
      inputTokens: 400_000,
      outputTokens: 100_000,
      estimatedCostToman: 50_000,
    });
    const maxRunId = await enqueueWorkflow(maxUser!, maxProj!, input);
    h.agents.mockImplementationOnce(async ({ runId, userId, project: proj, store }) => {
      const out = await store.step("requirements", "architect", { idea: proj.idea }, async () => {
        const resId = await reserveUsage(userId, runId, 16_000, true, { projectId: proj.id, amount: 64_000 });
        await settleUsage(resId, {
          projectId: proj.id,
          provider: "arvan",
          model: "Gemini-2.5-Pro",
          purpose: "spec",
          inputTokens: 2500,
          outputTokens: 1500,
          runId,
          role: "architect",
          estimatedCostToman: 5800,
        });
        return { spec };
      });
      return out;
    });
    expect(await workOne(undefined, { runId: maxRunId })).toBe(true);
    expect((await workflowView(maxProj!.id))?.status).toBe("succeeded");
  });

  it("converts a legacy bonus into consumable credit instead of raising the plan windows", async () => {
    const ceilings = { platform_day: 1_000_000, platform_month: 1_000_000, user_day: 1_000_000, user_month: 1_000_000, project_day: 1_000_000, project_month: 1_000_000, run: 1_000_000 };
    vi.stubEnv("AI_TOMAN_LIMITS_JSON", JSON.stringify({ common: ceilings, free: ceilings }));
    const dir = mkdtempSync(join(tmpdir(), "ideaapp-wfdb-"));
    vi.stubEnv("PLATFORM_CONFIG_PATH", join(dir, "platform-config.json"));
    const cfg = getPlatformConfig();
    cfg.userQuotas[user!.id] = { bonusTokens: 50_000 };
    try {
      const summary = await usageSummary(user!.id);
      // The window stays at the plan's 150,000; the 50,000 bonus is a one-time balance.
      expect(summary.window.limit).toBe(150_000);
      expect(summary.creditTokens).toBe(50_000);
      await expect(reserveUsage(user!.id, undefined, 140_000, true, { projectId: project!.id, amount: 100 })).resolves.toBeTypeOf("string");
      // Beyond the window, a call is admitted only if the credit covers all of it.
      await expect(reserveUsage(user!.id, undefined, 40_000, true, { projectId: project!.id, amount: 100 })).resolves.toBeTypeOf("string");
      await expect(reserveUsage(user!.id, undefined, 15_000, true, { projectId: project!.id, amount: 100 })).rejects.toMatchObject({ status: 429 });
      expect((await usageSummary(user!.id)).creditTokens).toBe(10_000);
    } finally {
      delete cfg.userQuotas[user!.id];
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("resumes a failed workflow in place, preserves completed checkpoints, and prevents duplicate reservations", async () => {
    const ceilings = { platform_day: 1_000_000, platform_month: 1_000_000, user_day: 1_000_000, user_month: 1_000_000, project_day: 1_000_000, project_month: 1_000_000, run: 1_000_000 };
    vi.stubEnv("AI_TOMAN_LIMITS_JSON", JSON.stringify({ common: ceilings, free: ceilings }));

    const runId = await enqueueWorkflow(user!, project!, input);
    let step1Calls = 0;
    let step2Calls = 0;
    h.agents.mockImplementationOnce(async ({ runId: rid, userId, project: proj, store }) => {
      await store.step("analysis", "architect", { step: 1 }, async () => {
        step1Calls++;
        const r = await reserveUsage(userId, rid, 5000, true, { projectId: proj.id, amount: 1000 });
        await settleUsage(r, { projectId: proj.id, provider: "arvan", model: "Gemini-2.5-Pro", purpose: "spec", inputTokens: 1000, outputTokens: 500, runId: rid, role: "architect", estimatedCostToman: 1000 });
        return { ok: true };
      });
      await store.step("requirements", "architect", { step: 2 }, async () => {
        step2Calls++;
        throw new Error("بودجهٔ باقی‌مانده کافی نیست یا مصرف قبلی نیاز به بررسی دارد.");
      });
      return { spec };
    });

    expect(await workOne(undefined, { runId })).toBe(true);
    expect((await workflowView(project!.id))?.status).toBe("failed");
    expect(step1Calls).toBe(1);
    expect(step2Calls).toBe(1);

    // Resume in place: must return the SAME runId and reject a duplicate concurrent resume with 409.
    const resumedId = await resumeWorkflow(user!, project!);
    expect(resumedId).toBe(runId);
    await expect(resumeWorkflow(user!, project!)).rejects.toMatchObject({ status: 409 });

    h.agents.mockImplementationOnce(async ({ runId: rid, userId, project: proj, store }) => {
      await store.step("analysis", "architect", { step: 1 }, async () => {
        step1Calls++;
        throw new Error("completed checkpoint must not re-run");
      });
      return store.step("requirements", "architect", { step: 2 }, async () => {
        step2Calls++;
        const r = await reserveUsage(userId, rid, 5000, true, { projectId: proj.id, amount: 1000 });
        await settleUsage(r, { projectId: proj.id, provider: "arvan", model: "Gemini-2.5-Pro", purpose: "spec", inputTokens: 1000, outputTokens: 500, runId: rid, role: "architect", estimatedCostToman: 1000 });
        return { spec };
      });
    });

    expect(await workOne(undefined, { runId })).toBe(true);
    expect((await workflowView(project!.id))?.status).toBe("succeeded");
    expect(step1Calls).toBe(1);
    expect(step2Calls).toBe(2);
    // Exactly 2 reservations total (one for step 1, one for the successful step 2 retry — zero duplicate for step 1).
    expect(await database.select().from(schema.usageReservations)).toHaveLength(2);
  });
});

describe("free mobile build admission", () => {
  it("counts earlier builds and atomically rejects attempts over the limit", async () => {
    await database.insert(schema.buildJobs).values({ projectId: project!.id, commitSha: "previous", trigger: "push" });
    const admit = () => client.query<{ allowed: boolean }>("select admit_free_build($1,$2,$3,'dispatch',2) allowed", [randomUUID(), user!.id, project!.id]);
    const outcomes = await Promise.all([admit(), admit()]);
    expect(outcomes.map(result => result.rows[0]?.allowed).sort()).toEqual([false, true]);
  });
  it("rejects requests for another user's project and a zero quota", async () => {
    const [other] = await database.insert(schema.users).values({ email: "other@example.com" }).returning();
    const result = await client.query<{ allowed: boolean }>("select admit_free_build($1,$2,$3,'push',1) allowed", [randomUUID(), other!.id, project!.id]);
    expect(result.rows[0]?.allowed).toBe(false);
    const zero = await client.query<{ allowed: boolean }>("select admit_free_build($1,$2,$3,'push',0) allowed", [randomUUID(), user!.id, project!.id]);
    expect(zero.rows[0]?.allowed).toBe(false);
  });
});

describe("project cost attribution", () => {
  it("separates unpriced platform calls and excludes another user's usage and BYOK", async () => {
    const [other] = await database.insert(schema.users).values({ email: "other-cost@example.com" }).returning();
    await database.insert(schema.usageRecords).values([
      { userId: user!.id, projectId: project!.id, provider: "gemini", model: "a", purpose: "code", inputTokens: 10, outputTokens: 5, usedPlatformKey: true, estimatedCostToman: 12 },
      { userId: user!.id, projectId: project!.id, provider: "gemini", model: "b", purpose: "code", inputTokens: 10, outputTokens: 5, usedPlatformKey: true },
      { userId: user!.id, projectId: project!.id, provider: "gemini", model: "c", purpose: "code", inputTokens: 10, outputTokens: 5, usedPlatformKey: false, estimatedCostToman: 100 },
      { userId: other!.id, projectId: project!.id, provider: "gemini", model: "d", purpose: "code", inputTokens: 10, outputTokens: 5, usedPlatformKey: true, estimatedCostToman: 100 },
    ]);
    expect(await projectCost(project!.id, user!.id)).toEqual({ estimatedToman: 12, pricedCalls: 1, unpricedCalls: 1, heldCalls: 0 });
  });
});

describe("visual project persistence", () => {
  const visual = () => ({ schemaVersion: 1, revision: 0, designTokens: { primary: "#112233", background: "#ffffff", direction: "rtl" }, pages: [{ id: randomUUID(), title: "خانه", route: "/", components: [] }] });
  it("saves, reloads, and rejects stale simultaneous edits without losing the winner", async () => {
    const initial = await saveVisualProject(user!.id, project!.id, visual());
    expect(initial.revision).toBe(1);
    expect(await loadVisualProject(user!.id, project!.id)).toEqual(initial);
    const left = structuredClone(initial), right = structuredClone(initial);
    left.pages[0]!.title = "الف"; right.pages[0]!.title = "ب";
    const results = await Promise.allSettled([saveVisualProject(user!.id, project!.id, left), saveVisualProject(user!.id, project!.id, right)]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter(r => r.status === "rejected")).toHaveLength(1);
    const stored = await loadVisualProject(user!.id, project!.id);
    expect(stored?.revision).toBe(2);
    expect(["الف", "ب"]).toContain(stored?.pages[0]?.title);
  });
  it("rejects another user, malformed data and automatic conversion of a generated project", async () => {
    const [other] = await database.insert(schema.users).values({ email: "visual-other@example.com" }).returning();
    await expect(saveVisualProject(other!.id, project!.id, visual())).rejects.toMatchObject({ status: 409 });
    expect(await loadVisualProject(other!.id, project!.id)).toBeNull();
    await expect(saveVisualProject(user!.id, project!.id, { ...visual(), script: "alert(1)" })).rejects.toMatchObject({ status: 400 });
    const [generation] = await database.insert(schema.generationJobs).values({ projectId: project!.id, kind: "code", provider: "test", model: "test" }).returning();
    await database.update(schema.projects).set({ currentGenerationId: generation!.id }).where(sql`id=${project!.id}`);
    await expect(saveVisualProject(user!.id, project!.id, visual())).rejects.toMatchObject({ status: 409 });
  });
});
