import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { readdirSync, readFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";
import {
  formatUserUsageCsv,
  loadUserUsageDashboard,
  normalizeUsageDays,
} from "../src/lib/billing/usage-dashboard";

const h = vi.hoisted(() => ({
  database: null as unknown,
}));

vi.mock("../src/lib/db", async () => ({
  db: () => h.database,
  schema: await import("../src/lib/db/schema"),
}));

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let userA: schema.User;
let userB: schema.User;
let projA: schema.Project;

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
  await client.exec("DELETE FROM users;");
  [userA] = await database.insert(schema.users).values({ email: "dash-a@example.com" }).returning();
  [userB] = await database.insert(schema.users).values({ email: "dash-b@example.com" }).returning();
  [projA] = await database
    .insert(schema.projects)
    .values({
      userId: userA!.id,
      name: "فروشگاه قهوه",
      slug: "coffee-shop",
      idea: "فروشگاه قهوه تخصصی",
      aiProvider: "openai",
      kind: "website",
      template: "web",
    })
    .returning();
});

describe("P5-6 user usage & cost dashboard + formula-safe CSV export", () => {
  it("normalizes window days safely", () => {
    expect(normalizeUsageDays("7")).toBe(7);
    expect(normalizeUsageDays("14")).toBe(14);
    expect(normalizeUsageDays("999")).toBe(30);
    expect(normalizeUsageDays(null)).toBe(30);
  });

  it("aggregates daily, per-model, and per-project usage strictly scoped to the user", async () => {
    await database.insert(schema.usageRecords).values([
      {
        userId: userA!.id,
        projectId: projA!.id,
        provider: "arvan",
        model: "Kimi-K2.6",
        purpose: "code",
        inputTokens: 2000,
        outputTokens: 3000,
        usedPlatformKey: true,
        walletFunded: true,
        estimatedCostToman: 12_000,
      },
      {
        userId: userA!.id,
        projectId: projA!.id,
        provider: "arvan",
        model: "Gemini-2.5-Flash",
        purpose: "spec",
        inputTokens: 1000,
        outputTokens: 1500,
        usedPlatformKey: true,
        walletFunded: false,
        estimatedCostToman: 3_000,
      },
      // Another user's usage must never leak into userA's dashboard
      {
        userId: userB!.id,
        projectId: null,
        provider: "arvan",
        model: "GPT-5.4",
        purpose: "code",
        inputTokens: 9000,
        outputTokens: 9000,
        usedPlatformKey: true,
        walletFunded: true,
        estimatedCostToman: 99_000,
      },
    ]);

    const dash = await loadUserUsageDashboard(userA!.id, 7);
    expect(dash.days).toBe(7);
    expect(dash.daily).toHaveLength(7);
    expect(dash.totalCalls).toBe(2);
    expect(dash.totalInputTokens).toBe(3000);
    expect(dash.totalOutputTokens).toBe(4500);
    expect(dash.totalCostToman).toBe(15_000);
    expect(dash.byModel).toHaveLength(2);
    expect(dash.byModel[0]?.model).toBe("Kimi-K2.6");
    expect(dash.byProject[0]?.projectName).toBe("فروشگاه قهوه");
    expect(dash.recentCalls).toHaveLength(2);
    expect(dash.recentCalls.some((c) => c.walletFunded)).toBe(true);
  });

  it("exports UTF-8 BOM CSV with Toman + USDT columns and neutralizes formula injection", () => {
    const csv = formatUserUsageCsv(
      [
        {
          id: "c1",
          createdAt: "2026-12-15T20:00:00.000Z",
          model: "Kimi-K2.6",
          purpose: "code",
          projectName: "=CMD('calc')",
          inputTokens: 2000,
          outputTokens: 3000,
          costToman: 65_000,
          walletFunded: true,
        },
      ],
      65_000,
    );

    expect(csv.startsWith("\uFEFFcreated_at,project,model,purpose")).toBe(true);
    expect(csv).toContain("'=CMD('calc')");
    expect(csv).toContain(",65000,1.0000,wallet");
  });
});
