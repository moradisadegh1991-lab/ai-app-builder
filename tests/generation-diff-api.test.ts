import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";
import { appSpecSchema, type AppSpec } from "../src/lib/spec";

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

vi.mock("../src/lib/workflows/runner", () => ({
  runWorkflowUntilYield: async () => {},
  scheduleWorkflowRun: () => {},
}));

import { GET as diffRoute } from "../src/app/api/projects/[id]/generations/[generationId]/diff/route";
import { POST as editRoute } from "../src/app/api/projects/[id]/edit/route";

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let owner: schema.User;
let intruder: schema.User;
let project: schema.Project;

const baseSpec: AppSpec = appSpecSchema.parse({
  appName: "اپ آزمایشی",
  summary: "تست API مقایسه تغییرات و ویرایش نقطه‌ای.",
  language: "fa",
  needsBackend: false,
  designStyle: "minimal-clean",
  primaryColor: "#4f46e5",
  screens: [{ name: "خانه", purpose: "صفحه اصلی", elements: ["دکمه"] }],
  features: ["تست"],
  dataModel: [],
  userFlows: [],
});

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
  [owner] = await database.insert(schema.users).values({ email: "diff-owner@example.com" }).returning();
  [intruder] = await database.insert(schema.users).values({ email: "diff-other@example.com" }).returning();
  [project] = await database
    .insert(schema.projects)
    .values({
      userId: owner!.id,
      name: "پروژه دیف",
      slug: "diff-project",
      idea: "یک پروژه نمونه برای بررسی مقایسه نسخه‌ها و ویرایش نقطه‌ای.",
      kind: "website",
      template: "web",
      aiProvider: "openai",
      status: "generated",
      spec: baseSpec,
      specApprovedAt: new Date(),
    })
    .returning();
  h.sessionUser = owner!;
});

describe("Generation Diff API & Targeted Click-to-Edit API (P2-2)", () => {
  it("computes diff against the immediate previous succeeded generation and enforces ownership", async () => {
    const t1 = new Date("2026-12-01T10:00:00Z");
    const t2 = new Date("2026-12-01T10:05:00Z");
    const t3 = new Date("2026-12-01T10:10:00Z");

    const [gen1] = await database
      .insert(schema.generationJobs)
      .values({
        projectId: project.id,
        kind: "code",
        provider: "openai",
        model: "gpt-test",
        status: "succeeded",
        files: [
          { path: "src/App.tsx", content: "export default function App(){ return <h1>نسخه اول</h1>; }" },
          { path: "src/keep.ts", content: "export const ok = 1;" },
        ],
        createdAt: t1,
      })
      .returning();

    // Insert a failed run in between to prove diff skips failed jobs
    await database.insert(schema.generationJobs).values({
      projectId: project.id,
      kind: "edit",
      provider: "openai",
      model: "gpt-test",
      status: "failed",
      files: [{ path: "src/App.tsx", content: "broken" }],
      createdAt: t2,
    });

    const [gen2] = await database
      .insert(schema.generationJobs)
      .values({
        projectId: project.id,
        kind: "edit",
        provider: "openai",
        model: "gpt-test",
        status: "succeeded",
        notes: "عنوان صفحه به‌روز شد.",
        files: [
          { path: "src/App.tsx", content: "export default function App(){ return <h1>نسخه دوم</h1>; }" },
          { path: "src/keep.ts", content: "export const ok = 1;" },
          { path: "src/banner.tsx", content: "export const Banner = () => <div>جدید</div>;" },
        ],
        createdAt: t3,
      })
      .returning();

    const res = await diffRoute(
      new Request(`http://localhost/api/projects/${project.id}/generations/${gen2!.id}/diff`),
      { params: Promise.resolve({ id: project.id, generationId: gen2!.id }) },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      generation: { id: string };
      baseGeneration: { id: string } | null;
      summary: { totalChangedFiles: number; addedFiles: number; modifiedFiles: number; unchangedFiles: number };
      files: { path: string; status: string }[];
    };

    expect(body.generation.id).toBe(gen2!.id);
    expect(body.baseGeneration?.id).toBe(gen1!.id);
    expect(body.summary.totalChangedFiles).toBe(2);
    expect(body.summary.modifiedFiles).toBe(1);
    expect(body.summary.addedFiles).toBe(1);
    expect(body.summary.unchangedFiles).toBe(1);
    expect(body.files.map((f) => `${f.status}:${f.path}`)).toEqual([
      "modified:src/App.tsx",
      "added:src/banner.tsx",
    ]);

    // First generation has baseGeneration === null (all files added)
    const firstRes = await diffRoute(
      new Request(`http://localhost/api/projects/${project.id}/generations/${gen1!.id}/diff`),
      { params: Promise.resolve({ id: project.id, generationId: gen1!.id }) },
    );
    expect(firstRes.status).toBe(200);
    const firstBody = (await firstRes.json()) as { baseGeneration: unknown; summary: { addedFiles: number } };
    expect(firstBody.baseGeneration).toBeNull();
    expect(firstBody.summary.addedFiles).toBe(2);

    // Intruder gets 404
    h.sessionUser = intruder!;
    const denied = await diffRoute(
      new Request(`http://localhost/api/projects/${project.id}/generations/${gen2!.id}/diff`),
      { params: Promise.resolve({ id: project.id, generationId: gen2!.id }) },
    );
    expect(denied.status).toBe(404);
  });

  it("persists optional Click-to-Edit target inside workflow_runs.input on POST /api/projects/[id]/edit", async () => {
    const [gen] = await database
      .insert(schema.generationJobs)
      .values({
        projectId: project.id,
        kind: "code",
        provider: "openai",
        model: "gpt-test",
        status: "succeeded",
        files: [{ path: "src/App.tsx", content: "export default function App(){ return <button>ارسال</button>; }" }],
      })
      .returning();

    await database
      .update(schema.projects)
      .set({ currentGenerationId: gen!.id })
      .where(eq(schema.projects.id, project.id));

    const res = await editRoute(
      new Request(`http://localhost/api/projects/${project.id}/edit`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          instruction: "رنگ این دکمه را سبز کن و متنش را به تایید تغییر بده",
          provider: "openai",
          target: {
            tag: "button",
            label: "دکمه «ارسال»",
            text: "ارسال",
            selector: "main > button",
            sectionHint: "فرم تماس",
            classes: "bg-primary text-white",
          },
        }),
      }),
      { params: Promise.resolve({ id: project.id }) },
    );

    expect(res.status).toBe(202);
    const runs = await database
      .select()
      .from(schema.workflowRuns)
      .where(eq(schema.workflowRuns.projectId, project.id));
    expect(runs).toHaveLength(1);
    const input = runs[0]!.input as { instruction?: string; editTarget?: { tag: string; label: string } };
    expect(input.instruction).toContain("تایید");
    expect(input.editTarget?.tag).toBe("button");
    expect(input.editTarget?.label).toBe("دکمه «ارسال»");
  });
});
