import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { readdirSync, readFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";
import { projectGenerationHistory, projectView, restoreProjectGeneration } from "../src/lib/projects";
import { enqueueWorkflow } from "../src/lib/workflows/queue";
import { POST as restoreRoute } from "../src/app/api/projects/[id]/generations/[generationId]/restore/route";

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

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let owner: schema.User;
let otherUser: schema.User;
let project: schema.Project;
let otherProject: schema.Project;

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
  [owner] = await database.insert(schema.users).values({ email: "owner@example.com" }).returning();
  [otherUser] = await database.insert(schema.users).values({ email: "other@example.com" }).returning();
  [project] = await database
    .insert(schema.projects)
    .values({
      userId: owner!.id,
      name: "فروشگاه نمونه",
      slug: "sample-shop",
      idea: "یک فروشگاه آنلاین فارسی",
      aiProvider: "openai",
      status: "pushed",
      lastError: "خطای قدیمی",
    })
    .returning();
  [otherProject] = await database
    .insert(schema.projects)
    .values({
      userId: otherUser!.id,
      name: "پروژه دیگر",
      slug: "other-project",
      idea: "یک ایده دیگر",
      aiProvider: "openai",
    })
    .returning();
  h.sessionUser = owner!;
});

describe("generation version history and 1-click rollback", () => {
  it("lists only succeeded code/edit/fix snapshots in newest-first order without embedding file bodies", async () => {
    const t1 = new Date("2026-12-01T10:00:00Z");
    const t2 = new Date("2026-12-01T10:05:00Z");
    const t3 = new Date("2026-12-01T10:10:00Z");
    const t4 = new Date("2026-12-01T10:15:00Z");

    await database.insert(schema.generationJobs).values({
      projectId: project!.id,
      kind: "spec",
      provider: "openai",
      model: "Gemini-2.5-Pro",
      status: "succeeded",
      files: null,
      notes: "spec",
      createdAt: t1,
    });
    const [v1] = await database
      .insert(schema.generationJobs)
      .values({
        projectId: project!.id,
        kind: "code",
        provider: "openai",
        model: "Kimi-K2.6",
        status: "succeeded",
        files: [
          { path: "src/App.tsx", content: "export default function App(){ return <main>v1</main>; }" },
          { path: "package.json", content: "{}" },
        ],
        notes: "ساخت نسخه اول",
        createdAt: t2,
      })
      .returning();
    await database.insert(schema.generationJobs).values({
      projectId: project!.id,
      kind: "edit",
      provider: "openai",
      model: "Kimi-K2.6",
      status: "failed",
      files: null,
      error: "boom",
      createdAt: t3,
    });
    const [v2] = await database
      .insert(schema.generationJobs)
      .values({
        projectId: project!.id,
        kind: "edit",
        provider: "openai",
        model: "Kimi-K2.6",
        status: "succeeded",
        files: [{ path: "src/App.tsx", content: "export default function App(){ return <main>v2</main>; }" }],
        notes: "تغییر رنگ دکمه‌ها",
        createdAt: t4,
      })
      .returning();

    const history = await projectGenerationHistory(project!.id, v2!.id);
    expect(history).toHaveLength(2);
    expect(history[0]).toMatchObject({
      id: v2!.id,
      kind: "edit",
      fileCount: 1,
      isCurrent: true,
      notes: "تغییر رنگ دکمه‌ها",
    });
    expect(history[1]).toMatchObject({
      id: v1!.id,
      kind: "code",
      fileCount: 2,
      isCurrent: false,
      notes: "ساخت نسخه اول",
    });
    expect(JSON.stringify(history)).not.toContain("export default function App");
  });

  it("restores an older generation via the API route, clears lastError, and updates project status", async () => {
    const [v1] = await database
      .insert(schema.generationJobs)
      .values({
        projectId: project!.id,
        kind: "code",
        provider: "openai",
        model: "Kimi-K2.6",
        status: "succeeded",
        files: [{ path: "src/App.tsx", content: "export default function App(){ return <main>نسخه ۱</main>; }" }],
        notes: "نسخه اولیه",
        createdAt: new Date("2026-12-01T10:00:00Z"),
      })
      .returning();
    const [v2] = await database
      .insert(schema.generationJobs)
      .values({
        projectId: project!.id,
        kind: "edit",
        provider: "openai",
        model: "Kimi-K2.6",
        status: "succeeded",
        files: [{ path: "src/App.tsx", content: "export default function App(){ return <main>نسخه ۲</main>; }" }],
        notes: "نسخه دوم",
        createdAt: new Date("2026-12-01T10:10:00Z"),
      })
      .returning();

    await client.query("update projects set current_generation_id=$1 where id=$2", [v2!.id, project!.id]);

    const res = await restoreRoute(new Request("http://localhost/api/projects/restore", { method: "POST" }), {
      params: Promise.resolve({ id: project!.id, generationId: v1!.id }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { project: Awaited<ReturnType<typeof projectView>> };
    expect(body.project.status).toBe("generated");
    expect(body.project.lastError).toBeNull();
    expect(body.project.generation?.id).toBe(v1!.id);
    expect(body.project.generation?.files[0]?.content).toContain("نسخه ۱");
    expect(body.project.generations.find((g) => g.id === v1!.id)?.isCurrent).toBe(true);
    expect(body.project.generations.find((g) => g.id === v2!.id)?.isCurrent).toBe(false);
  });

  it("rejects cross-project restore, invalid IDs, and non-restorable jobs", async () => {
    const [foreignGen] = await database
      .insert(schema.generationJobs)
      .values({
        projectId: otherProject!.id,
        kind: "code",
        provider: "openai",
        model: "Kimi-K2.6",
        status: "succeeded",
        files: [{ path: "src/App.tsx", content: "export default function App(){ return null; }" }],
      })
      .returning();
    const [specGen] = await database
      .insert(schema.generationJobs)
      .values({
        projectId: project!.id,
        kind: "spec",
        provider: "openai",
        model: "Gemini-2.5-Pro",
        status: "succeeded",
        files: null,
      })
      .returning();

    await expect(restoreProjectGeneration(owner!.id, project!.id, "not-a-uuid")).rejects.toMatchObject({
      status: 404,
    });
    await expect(restoreProjectGeneration(owner!.id, project!.id, foreignGen!.id)).rejects.toMatchObject({
      status: 404,
    });
    await expect(restoreProjectGeneration(owner!.id, project!.id, specGen!.id)).rejects.toMatchObject({
      status: 404,
    });
  });

  it("blocks restore with 409 while an AI workflow is active for the project", async () => {
    const [v1] = await database
      .insert(schema.generationJobs)
      .values({
        projectId: project!.id,
        kind: "code",
        provider: "openai",
        model: "Kimi-K2.6",
        status: "succeeded",
        files: [{ path: "src/App.tsx", content: "export default function App(){ return null; }" }],
      })
      .returning();

    await enqueueWorkflow(owner!, project!, { kind: "spec", provider: "openai" });

    await expect(restoreProjectGeneration(owner!.id, project!.id, v1!.id)).rejects.toMatchObject({
      status: 409,
    });
  });
});
