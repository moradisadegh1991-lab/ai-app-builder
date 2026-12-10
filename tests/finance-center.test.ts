import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { drizzle as postgresDrizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { eq } from "drizzle-orm";
import { readFileSync, readdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import * as schema from "../src/lib/db/schema";
import { GET as adminGet, POST as adminPost } from "../src/app/api/admin/finance/route";
import { GET as ownerGet, POST as ownerPost } from "../src/app/api/projects/[id]/finance/route";
import { financeReport } from "../src/lib/finance/report";
import { financeCommand } from "../src/lib/finance/contracts";
import { financeCommandForAdmin, listClientQuotes } from "../src/lib/finance/store";
import { formatFinanceMoney, priceForMargin, toRial } from "../src/lib/finance/money";
import { appSpecSchema } from "../src/lib/spec";
import { claimRun, enqueueFreshCodeRun, resumeWorkflow } from "../src/lib/workflows/queue";
import { workOne } from "../src/lib/workflows/worker";
import { generateStructured } from "../src/lib/ai";
import { z } from "zod";

const h = vi.hoisted(() => ({ database: null as unknown, user: null as unknown, agents: vi.fn() }));
vi.mock("../src/lib/db", async () => ({ db: () => h.database, schema: await import("../src/lib/db/schema") }));
vi.mock("../src/lib/session", () => ({ requireApiUser: async () => h.user }));
vi.mock("../src/lib/agents/orchestrator", () => ({ runAgents: h.agents }));

let client: {
  exec: (command: string) => Promise<unknown>;
  query: (command: string, params: string[]) => Promise<unknown>;
  close: () => Promise<void>;
};
let database: ReturnType<typeof drizzle<typeof schema>>;
let admin: schema.User, owner: schema.User, other: schema.User;
let project: schema.Project, otherProject: schema.Project;

const spec = appSpecSchema.parse({
  appName: "فروشگاه", summary: "نمونه برای گزارش",
  screens: [{ name: "خانه", purpose: "نمایش" }], features: ["فهرست"],
});
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(new Date());
const adminRequest = (body: unknown) => adminPost(new Request("http://example.test/api/admin/finance", {
  method: "POST", body: JSON.stringify(body),
}));
const ownerRequest = (action: string, quoteId: string, projectId = project.id) =>
  ownerPost(new Request("http://example.test/api/projects/finance", { method: "POST", body: JSON.stringify({ action, quoteId }) }),
    { params: Promise.resolve({ id: projectId }) });
const command = (command: unknown) => financeCommandForAdmin(admin.id, financeCommand.parse(command));

const tariffInput = {
  action: "tariff", reference: "T-1", service: "build", cadence: "once", title: "ساخت اولیه", details: "کد و پیش‌نمایش",
  minCostToman: "80", maxCostToman: "160", marginBps: 2000,
};
async function issueQuote(tariffId: string, target = project.id) {
  return command({
    action: "quote", reference: randomUUID(), tariffId, projectId: target, scope: "صفحهٔ خانه",
    optional: "دامنهٔ اختصاصی", reason: "حداکثر به تعداد صفحات وابسته است", agreementToman: "150", validDays: 2,
  });
}

beforeAll(async () => {
  const address = process.env.DISPOSABLE_FINANCE_TEST_DATABASE_URL;
  if (address) {
    const url = new URL(address);
    if (url.protocol !== "postgres:" || url.hostname !== "127.0.0.1" ||
        url.pathname !== "/ideaapp_finance_disposable_test") throw new Error("Local disposable finance database required");
    const pg = postgres(address, { max: 8 });
    const [guard] = await pg`select current_database() as name,to_regclass('public.users')::text as existing`;
    if (guard?.name !== "ideaapp_finance_disposable_test" || guard.existing) {
      await pg.end();
      throw new Error("Refusing to populate a database that is not the empty disposable test database");
    }
    client = { exec: command => pg.unsafe(command), query: (command, params) => pg.unsafe(command, params), close: () => pg.end() };
    database = postgresDrizzle(pg, { schema }) as unknown as typeof database;
  } else {
    const pg = new PGlite();
    client = pg;
    database = drizzle(pg, { schema });
  }
  for (const migration of readdirSync("drizzle").filter(name => /^\d.*\.sql$/.test(name)).sort()) {
    await client.exec(readFileSync(`drizzle/${migration}`, "utf8"));
  }
  h.database = database;
}, 60_000);

afterAll(async () => { await client.close(); });
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

beforeEach(async () => {
  await client.exec("TRUNCATE users, rate_limits, finance_arvan_coverage, finance_arvan_confirmations RESTART IDENTITY CASCADE;");
  [admin, owner, other] = await database.insert(schema.users).values([
    { email: "finance-admin@example.invalid" }, { email: "owner@example.invalid" }, { email: "other@example.invalid" },
  ]).returning() as [schema.User, schema.User, schema.User];
  [project, otherProject] = await database.insert(schema.projects).values([
    { userId: owner.id, name: "مالک", slug: "finance-owner", idea: "آزمایش", aiProvider: "openai", spec, specApprovedAt: new Date(), status: "spec_approved" },
    { userId: other.id, name: "دیگر", slug: "finance-other", idea: "آزمایش", aiProvider: "openai", spec, specApprovedAt: new Date(), status: "spec_approved" },
  ]).returning() as [schema.Project, schema.Project];
  vi.stubEnv("PRICING_ADMIN_USER_IDS", admin.id);
  vi.stubEnv("IDEAAPP_FINANCE_ORDERS", "1");
  h.user = admin;
  h.agents.mockReset();
});

const expense = {
  action: "expense", reference: "INV-001", title: "هزینهٔ سرور", category: "vps",
  cadence: "monthly", amountToman: "100", startOn: today(), allocation: "unallocated",
};

it("uses exact integer rials, ceil division by target margin, and an explicit rial remainder", () => {
  expect(toRial("22", "TOMAN")).toBe(220n);
  expect(toRial("22", "IRR")).toBe(22n);
  expect(priceForMargin(800n, 2000)).toBe(1000n);
  expect(priceForMargin(1n, 2000)).toBe(2n);
  expect(() => priceForMargin(20n, 10000)).toThrow();
  expect(formatFinanceMoney("23")).toBe("۲٫۳ تومان");
  expect(formatFinanceMoney(null)).toBe("نامعلوم");
});

it("protects the admin API and owner documents, and keeps legacy flows available when the flag is off", async () => {
  const tariff = await command(tariffInput);
  const quote = await issueQuote(tariff.id);
  h.user = other;
  const adminUrl = new Request("http://example.test/api/admin/finance");
  expect((await adminGet(adminUrl)).status).toBe(403);
  expect((await adminRequest(expense)).status).toBe(403);
  expect((await ownerGet(adminUrl, { params: Promise.resolve({ id: project.id }) })).status).toBe(404);
  expect((await ownerRequest("accept", quote.id, otherProject.id)).status).toBe(409);
  expect((await ownerRequest("start", quote.id, otherProject.id)).status).toBe(409);
  const isolated = await ownerGet(adminUrl, { params: Promise.resolve({ id: otherProject.id }) });
  expect(await isolated.json()).toEqual({ quotes: [] });
  vi.stubEnv("IDEAAPP_FINANCE_ORDERS", "0");
  h.user = owner;
  expect((await ownerRequest("accept", quote.id)).status).toBe(404);
  await expect(enqueueFreshCodeRun(owner, project)).resolves.toMatch(/^[a-f0-9-]{36}$/);
  expect((await financeReport(7)).sales).toBe("0");
});

it("records expenses and one immutable quote; concurrent starts and collections stay within the accepted cap", async () => {
  expect((await adminRequest({ ...expense, startOn: today() })).status).toBe(201);
  expect((await adminRequest({ ...expense, reference: " inv-001 ", startOn: today() })).status).toBe(409);
  await command({
    ...expense, startOn: today(), reference: "direct", category: "support", supportMinutes: 45,
    cadence: "once", projectId: project.id, allocation: "direct", amountToman: "25",
  });
  const tariff = await command(tariffInput);
  const quote = await issueQuote(tariff.id);
  h.user = owner;
  expect((await ownerRequest("start", quote.id)).status).toBe(409);
  expect((await ownerRequest("accept", quote.id)).status).toBe(200);
  const [accepted] = await listClientQuotes(owner.id, project.id);
  expect(accepted).toMatchObject({ agreedRial: "1500", minimumRial: "1000", maximumRial: "2000", billedRial: null, monthlyRial: "0" });
  expect(accepted).not.toHaveProperty("marginBps");
  expect(accepted).not.toHaveProperty("project_spec");
  await command({ ...tariffInput, reference: "T-2", maxCostToman: "800" });
  expect((await ownerRequest("accept", quote.id)).status).toBe(200);
  expect(await listClientQuotes(owner.id, project.id)).toEqual([accepted]);

  const starts = await Promise.all(Array.from({ length: 5 }, () => ownerRequest("start", quote.id)));
  const ids = await Promise.all(starts.map(async response => {
    expect([200, 202]).toContain(response.status);
    return (await response.json()).runId as string;
  }));
  expect(new Set(ids).size).toBe(1);
  const runId = ids[0]!;
  expect((await financeReport(7)).sales).toBe("0");
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  h.agents.mockRejectedValueOnce(new Error("synthetic system error"));
  expect(await workOne(undefined, { runId })).toBe(true);
  spy.mockRestore();
  expect((await listClientQuotes(owner.id, project.id))[0]).toMatchObject({ runStatus: "failed", billedRial: null });
  await expect(command({ action: "receipt", reference: "not-due", quoteId: quote.id, amountToman: "1", receivedOn: today() })).rejects.toMatchObject({ status: 409 });

  const files = [{ path: "src/App.tsx", content: "export default function App() { return null; }" }];
  h.agents.mockResolvedValueOnce({ code: { files, aiFiles: files, libraries: [], warnings: [], notes: "", model: "fake" } });
  const [current] = await database.select().from(schema.projects).where(eq(schema.projects.id, project.id));
  expect(await resumeWorkflow(owner, current!)).toBe(runId);
  expect(await workOne(undefined, { runId })).toBe(true);
  expect((await listClientQuotes(owner.id, project.id))[0]).toMatchObject({ runStatus: "succeeded", billedRial: "1500" });
  const collected = await Promise.allSettled(["R1", "R2"].map(reference => command({
    action: "receipt", reference, quoteId: quote.id, amountToman: "100", receivedOn: today(),
  })));
  expect(collected.filter(row => row.status === "fulfilled")).toHaveLength(1);
  const winner = collected[0]?.status === "fulfilled" ? "R1" : "R2";
  await expect(command({ action: "receipt", reference: winner, quoteId: quote.id, amountToman: "10", receivedOn: today() })).rejects.toMatchObject({ status: 409 });
  expect(await financeReport(30)).toMatchObject({ sales: "1500", received: "1000", balance: "500", monthly: "1000", once: "250", unallocated: "1000" });
  expect(await financeReport(7, project.id)).toMatchObject({ sales: "1500", received: "1000", monthly: "0", once: "250" });

  await database.delete(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId));
  expect(await (await ownerRequest("start", quote.id)).json()).toEqual({ runId });
  expect(await financeReport(7, project.id)).toMatchObject({ sales: "1500", received: "1000" });
});

it("requires a fresh quote for changed scope and stops unaccepted offers past expiry", async () => {
  const tariff = await command(tariffInput);
  const quote = await issueQuote(tariff.id);
  const expired = await issueQuote(tariff.id);
  await client.query("update finance_quotes set expires_at=now()-interval '1 second' where id=$1", [expired.id]);
  h.user = owner;
  expect((await ownerRequest("accept", expired.id)).status).toBe(409);
  expect((await ownerRequest("accept", quote.id)).status).toBe(200);
  await database.update(schema.projects).set({ spec: { ...spec, summary: "دامنهٔ جدید" } }).where(eq(schema.projects.id, project.id));
  expect((await ownerRequest("start", quote.id)).status).toBe(409);
  expect((await listClientQuotes(owner.id, project.id)).find(q => q.id === quote.id)).toMatchObject({
    scopeCurrent: false, agreedRial: "1500", billedRial: null,
  });
});

it("uses the current usage ledger, deduplicates Arvan requests, allocates shared costs, and ignores wallet credit", async () => {
  await command({ ...expense, startOn: today(), allocation: "monthly_active_projects", amountToman: "101" });
  await database.insert(schema.payments).values({
    userId: owner.id, plan: "free", provider: "zarinpal", amount: 25_000, currency: "IRT",
    reference: "wallet-topup-01", status: "paid", paidAt: new Date(),
  });
  const runId = await enqueueFreshCodeRun(owner, project);
  const row = {
    userId: owner.id, projectId: project.id, runId, provider: "arvan", model: "google/gemini-2.5-flash",
    purpose: "code", agentRole: "frontend", stepKey: "frontend-phase2", inputTokens: 25, outputTokens: 12, usedPlatformKey: true,
    gateway: "gateway.invalid", providerRequestId: "one-request", estimatedCostToman: 44,
  };
  const [metered] = await database.insert(schema.usageRecords).values([
    { ...row, createdAt: new Date(Date.now() - 3000) }, row,
    { ...row, providerRequestId: "second-request", estimatedCostToman: null },
    { ...row, userId: other.id, projectId: otherProject.id, runId: null, providerRequestId: "other-request", estimatedCostToman: 4, usedPlatformKey: false },
  ]).returning();
  const day = today();
  await command({ action: "confirm", reference: "bill1", lineKey: "1", unit: "IRR", amount: "431", usageId: metered!.id });
  await expect(command({ action: "confirm", reference: "bill1", lineKey: "1", unit: "IRR", amount: "431", usageId: metered!.id })).rejects.toMatchObject({ status: 409 });
  await expect(command({ action: "confirm", reference: "bill2", lineKey: "1", unit: "IRR", amount: "700",
    usageDay: day, model: "Gemini-2.5-Flash" })).rejects.toMatchObject({ status: 409 });
  await command({ action: "confirm", reference: "bill2", lineKey: "2", unit: "TOMAN", amount: "289", usageDay: day, model: "Kimi-K2.6" });
  const global = await financeReport(7);
  expect(global).toMatchObject({ sales: "0", received: "0", estimated: "440", confirmed: "431", unknownEstimate: 1,
    unknownConfirmed: 1, monthly: "1010", unallocated: "0", estimatedProfit: null, confirmedProfit: null });
  expect(global.usage).toHaveLength(3);
  expect(global.usage.filter(u => u.runId === runId).map(u => u.attempt)).toEqual([2, 1]);
  expect(global.confirmations.some(c => c.mode === "day_model" && c.amount === "2890")).toBe(true);
  const details = await financeReport(7, project.id);
  expect(details).toMatchObject({ monthly: "505", confirmed: "431" });
  expect(details.confirmations).toHaveLength(1);
  expect(details.usage.find(u => u.requestId === "second-request")).toMatchObject({ estimateRial: null, confirmedRial: null });
});

it("persists sanitized Arvan request IDs and stages from the actual metering path", async () => {
  vi.stubEnv("UNLIMITED_EMAILS", owner.email);
  vi.stubEnv("AI_GATEWAY_KIND", "arvan");
  vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
  vi.stubEnv("AI_GATEWAY_API_KEY", "fake-secret-no-network");
  vi.stubEnv("ARVAN_MODEL_PRICING_JSON", JSON.stringify({
    "Gemini-2.5-Flash": { inputTomanPerMillion: 100000, outputTomanPerMillion: 800000, updatedAt: new Date().toISOString() },
  }));
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
    model: "google/gemini-2.5-flash", choices: [{ message: { content: '{"ok":true}' } }],
    usage: { prompt_tokens: 200, completion_tokens: 10 },
  }), { headers: { "x-request-id": "arvan-fixture-918" } })));
  const runId = await enqueueFreshCodeRun(owner, project);
  expect(await claimRun(runId)).toBeTruthy();
  await generateStructured({
    userId: owner.id, projectId: project.id, runId, provider: "openai", purpose: "code", role: "frontend",
    prompt: "fake", system: "fake", maxOutputTokens: 100, schema: z.object({ ok: z.boolean() }),
    workload: { step: "frontend", role: "frontend", promptBytes: 4, screens: 1, features: [], entities: 0, modules: 0,
      needsBackend: false, writeRoutes: 0, tables: 0, hasImages: false },
  });
  expect((await financeReport(7, project.id)).usage[0]).toMatchObject({
    runId, step: "frontend", model: "google/gemini-2.5-flash", requestId: "arvan-fixture-918",
    inputTokens: 200, outputTokens: 10, tariffSource: "environment-estimate", reservationState: "settled",
  });
});

it("generates one occurrence per month and clamps bills dated on the 31st to the last day", async () => {
  await command({
    ...expense, reference: "server-calendar", projectId: project.id, allocation: "direct",
    startOn: "2026-01-31", endOn: "2026-03-31",
  });
  const asOf = (date: string) => new Date(date + "T12:00:00Z");
  expect((await financeReport(7, project.id, 0, asOf("2026-01-31"))).monthly).toBe("1000");
  expect((await financeReport(30, project.id, 0, asOf("2026-02-28"))).monthly).toBe("2000");
  expect((await financeReport(7, project.id, 0, asOf("2026-03-29"))).monthly).toBe("0");
  expect((await financeReport(7, project.id, 0, asOf("2026-04-30"))).monthly).toBe("0");
});

it("rolls back coverage claimed by a duplicate and serializes aggregate vs request confirmations", async () => {
  const meter = {
    userId: owner.id, projectId: project.id, provider: "arvan", purpose: "code",
    inputTokens: 10, outputTokens: 5, usedPlatformKey: true, estimatedCostToman: 10,
  };
  const [first, second] = await database.insert(schema.usageRecords).values([
    { ...meter, model: "Gemini-2.5-Flash" }, { ...meter, model: "moonshotai/kimi-k2.6" },
  ]).returning();
  const day = today();
  await command({ action: "confirm", reference: "receipt", lineKey: "1", amount: "20", unit: "IRR", usageId: first!.id });
  await expect(command({ action: "confirm", reference: "receipt", lineKey: "1", amount: "22", unit: "IRR",
    usageDay: day, model: "Kimi-K2.6" })).rejects.toMatchObject({ status: 409 });

  const outcomes = await Promise.allSettled([
    command({ action: "confirm", reference: "request", lineKey: "1", amount: "10", unit: "IRR", usageId: second!.id }),
    command({ action: "confirm", reference: "aggregate", lineKey: "1", amount: "12", unit: "IRR", usageDay: day, model: "Kimi-K2.6" }),
  ]);
  expect(outcomes.filter(result => result.status === "fulfilled")).toHaveLength(1);
  // A different model bucket wasn't left locked by the duplicate request above.
  const report = await financeReport(7);
  expect(report.confirmations.filter(row => row.model === "kimi-k2.6")).toHaveLength(1);
});

it("leaves a duplicate invoice for a new model with no coverage side effects", async () => {
  const day = today();
  await command({ action: "confirm", reference: "same", lineKey: "1", amount: "20", unit: "IRR", usageDay: day, model: "Kimi-K2.6" });
  await expect(command({ action: "confirm", reference: "same", lineKey: "1", amount: "20", unit: "IRR", usageDay: day, model: "Gemini-2.5-Flash" }))
    .rejects.toMatchObject({ status: 409 });
  const [row] = await database.insert(schema.usageRecords).values({
    userId: owner.id, projectId: project.id, provider: "arvan", purpose: "code", model: "google/gemini-2.5-flash",
    usedPlatformKey: true, inputTokens: 1, outputTokens: 1,
  }).returning();
  await expect(command({ action: "confirm", reference: "new", lineKey: "1", amount: "10", unit: "IRR", usageId: row!.id })).resolves.toHaveProperty("id");
});
