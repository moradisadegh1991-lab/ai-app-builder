import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";
import {
  enforceUserAndProjectSpendCaps,
  evaluateSpendCap,
  projectMonthlySpendStatus,
  updateUserMonthlySpendCap,
  userMonthlySpendStatus,
} from "../src/lib/billing/spend-cap";

const h = vi.hoisted(() => ({
  database: null as unknown,
}));

vi.mock("../src/lib/db", async () => ({
  db: () => h.database,
  schema: await import("../src/lib/db/schema"),
}));

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let user: schema.User;
let project: schema.Project;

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
  [user] = await database.insert(schema.users).values({ email: "cap-user@example.com" }).returning();
  [project] = await database
    .insert(schema.projects)
    .values({
      userId: user!.id,
      name: "پروژه بودجه",
      slug: "budget-demo",
      idea: "یک پروژه نمونه",
      aiProvider: "openai",
      kind: "website",
      template: "web",
    })
    .returning();
});

describe("P5-5 monthly spend caps & 50/80/100% alerts", () => {
  it("evaluates 50/80/100% alert thresholds accurately", () => {
    expect(evaluateSpendCap(100_000, null)).toMatchObject({ alertLevel: "none", exceeded: false, capToman: null });
    expect(evaluateSpendCap(49_000, 100_000)).toMatchObject({ alertLevel: "none", percent: 49, exceeded: false });
    expect(evaluateSpendCap(50_000, 100_000)).toMatchObject({ alertLevel: "50", percent: 50, exceeded: false });
    expect(evaluateSpendCap(80_000, 100_000)).toMatchObject({ alertLevel: "80", percent: 80, exceeded: false });
    expect(evaluateSpendCap(100_000, 100_000)).toMatchObject({ alertLevel: "100", percent: 100, exceeded: true, remainingToman: 0 });
  });

  it("enforces user and project monthly spend caps and stops execution cleanly at 100%", async () => {
    await expect(updateUserMonthlySpendCap(user!.id, 5_000)).rejects.toMatchObject({ status: 400 });

    const initial = await updateUserMonthlySpendCap(user!.id, 100_000);
    expect(initial).toMatchObject({ capToman: 100_000, spentToman: 0, alertLevel: "none", exceeded: false });

    // Record 55,000 Toman usage -> hits 50% alert, still allowed
    await database.insert(schema.usageRecords).values({
      userId: user!.id,
      projectId: project!.id,
      provider: "arvan",
      model: "Kimi-K2.6",
      purpose: "code",
      inputTokens: 5000,
      outputTokens: 5000,
      usedPlatformKey: true,
      estimatedCostToman: 55_000,
    });
    expect((await userMonthlySpendStatus(user!.id)).alertLevel).toBe("50");
    await enforceUserAndProjectSpendCaps(user!.id, project!.id);

    // Record another 50,000 Toman -> 105,000 >= 100,000 -> blocked with 429
    await database.insert(schema.usageRecords).values({
      userId: user!.id,
      projectId: project!.id,
      provider: "arvan",
      model: "Kimi-K2.6",
      purpose: "code",
      inputTokens: 5000,
      outputTokens: 5000,
      usedPlatformKey: true,
      estimatedCostToman: 50_000,
    });
    expect((await userMonthlySpendStatus(user!.id)).alertLevel).toBe("100");
    await expect(enforceUserAndProjectSpendCaps(user!.id, project!.id)).rejects.toMatchObject({ status: 429 });

    // Raising or clearing the user cap resumes execution, unless project cap is exceeded
    await updateUserMonthlySpendCap(user!.id, null);
    await enforceUserAndProjectSpendCaps(user!.id, project!.id);

    await database
      .update(schema.projects)
      .set({ monthlySpendCapToman: 100_000 })
      .where(eq(schema.projects.id, project!.id));
    expect((await projectMonthlySpendStatus(project!.id)).exceeded).toBe(true);
    await expect(enforceUserAndProjectSpendCaps(user!.id, project!.id)).rejects.toMatchObject({ status: 429 });
  });
});
