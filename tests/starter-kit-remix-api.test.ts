import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";

const h = vi.hoisted(() => ({
  database: null as unknown,
  sessionUser: null as schema.User | null,
}));

vi.mock("../src/lib/db", async () => ({
  db: () => h.database,
  schema: await import("../src/lib/db/schema"),
}));

vi.mock("../src/lib/session", () => ({
  requireApiUser: async () => {
    if (!h.sessionUser) throw new Error("Unauthorized");
    return h.sessionUser;
  },
}));

vi.mock("../src/lib/billing/subscription", () => ({
  activePlan: async () => ({
    plan: { id: "pro", name: "حرفه‌ای", maxProjects: 20 },
    isDeveloper: true,
  }),
}));

import { POST as createProjectRoute } from "../src/app/api/projects/route";

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let owner: schema.User;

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
  await client.exec("DELETE FROM rate_limits; DELETE FROM users;");
  [owner] = await database.insert(schema.users).values({ email: "remix@example.com" }).returning();
  h.sessionUser = owner!;
});

describe("POST /api/projects with starterKitId (1-click Remix)", () => {
  it("creates a verified ready-to-preview project and initial generation_jobs snapshot in one request", async () => {
    const res = await createProjectRoute(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          idea: "یک فروشگاه آنلاین مدرن تومانی برای فروش لوازم قهوه و ماگ دست‌ساز با ارسال رایگان",
          name: "فروشگاه قهوه سحر",
          kind: "website",
          template: "capacitor",
          needsCloud: true,
          hosting: "vercel",
          aiProvider: "openai",
          starterKitId: "toman-shop",
        }),
      }),
    );

    expect(res.status).toBe(201);
    const body = (await res.json()) as { id: string; remixed: boolean };
    expect(body.id).toBeTruthy();
    expect(body.remixed).toBe(true);

    const [project] = await database.select().from(schema.projects).where(eq(schema.projects.id, body.id));
    expect(project).toBeDefined();
    expect(project!.status).toBe("generated");
    expect(project!.name).toBe("فروشگاه قهوه سحر");
    expect(project!.spec?.starterKitId).toBe("toman-shop");
    expect(project!.specApprovedAt).not.toBeNull();
    expect(project!.currentGenerationId).not.toBeNull();

    const [gen] = await database
      .select()
      .from(schema.generationJobs)
      .where(eq(schema.generationJobs.id, project!.currentGenerationId!));
    expect(gen).toBeDefined();
    expect(gen!.provider).toBe("starter-kit");
    expect(gen!.model).toBe("starter-kit:toman-shop");
    expect(gen!.status).toBe("succeeded");
    expect(gen!.files?.some((f) => f.path === "src/App.tsx")).toBe(true);
    expect(gen!.aiFiles?.find((f) => f.path === "src/data.ts")?.content).toContain("فروشگاه قهوه سحر");
  });
});
