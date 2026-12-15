import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";
import { projectGenerationHistory } from "../src/lib/projects";
import { PATCH as patchFileRoute } from "../src/app/api/projects/[id]/files/route";
import { buildLivePreviewHtml } from "../src/lib/preview/bundle";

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
  [owner] = await database.insert(schema.users).values({ email: "editor@example.com" }).returning();
  [otherUser] = await database.insert(schema.users).values({ email: "intruder@example.com" }).returning();
  [project] = await database
    .insert(schema.projects)
    .values({
      userId: owner!.id,
      name: "سایت تست",
      slug: "test-site",
      idea: "یک وب‌سایت معرفی کسب‌وکار",
      aiProvider: "openai",
      kind: "website",
      template: "web",
      status: "generated",
    })
    .returning();

  const [gen] = await database
    .insert(schema.generationJobs)
    .values({
      projectId: project!.id,
      kind: "code",
      provider: "openai",
      model: "gpt-4o",
      status: "succeeded",
      files: [
        { path: "src/App.tsx", content: "export default function App() { return <h1>سلام دنیا</h1>; }" },
        { path: "src/index.css", content: '@import "tailwindcss";' },
      ],
      notes: "ساخت اولیه",
      warnings: [],
    })
    .returning();

  await database
    .update(schema.projects)
    .set({ currentGenerationId: gen!.id })
    .where(eq(schema.projects.id, project!.id));
});

describe("P4-3 Direct in-browser file editing & live preview console", () => {
  it("saves manual file edits as a new versioned checkpoint (0 tokens) and preserves history", async () => {
    h.sessionUser = owner!;
    const updatedSource = "export default function App() { return <h1>عنوان ویرایش‌شده</h1>; }";

    const res = await patchFileRoute(
      new Request("http://localhost/api/projects/test/files", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ path: "src/App.tsx", content: updatedSource }),
      }),
      { params: Promise.resolve({ id: project!.id }) },
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      project: {
        generation: { model: string; files: { path: string; content: string }[] };
        generations: { model: string; isCurrent: boolean }[];
      };
    };

    expect(body.project.generation.model).toBe("manual-editor");
    expect(body.project.generation.files.find((f) => f.path === "src/App.tsx")?.content).toBe(updatedSource);
    expect(body.project.generations).toHaveLength(2);

    const history = await projectGenerationHistory(project!.id, null);
    expect(history).toHaveLength(2);
  });

  it("rejects path traversal, nonexistent files, unauthorized users, and active workflow conflicts", async () => {
    // 1. Path traversal rejected with 400
    h.sessionUser = owner!;
    const traversal = await patchFileRoute(
      new Request("http://localhost/api/projects/test/files", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ path: "../etc/passwd", content: "bad" }),
      }),
      { params: Promise.resolve({ id: project!.id }) },
    );
    expect(traversal.status).toBe(400);

    // 2. Nonexistent file rejected with 404
    const missing = await patchFileRoute(
      new Request("http://localhost/api/projects/test/files", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ path: "src/DoesNotExist.tsx", content: "x" }),
      }),
      { params: Promise.resolve({ id: project!.id }) },
    );
    expect(missing.status).toBe(404);

    // 3. Another user rejected with 404
    h.sessionUser = otherUser!;
    const forbidden = await patchFileRoute(
      new Request("http://localhost/api/projects/test/files", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ path: "src/App.tsx", content: "hacked" }),
      }),
      { params: Promise.resolve({ id: project!.id }) },
    );
    expect(forbidden.status).toBe(404);

    // 4. Active workflow returns 409 Conflict
    h.sessionUser = owner!;
    await database.insert(schema.workflowRuns).values({
      projectId: project!.id,
      userId: owner!.id,
      status: "running",
      previousStatus: "generated",
      input: { kind: "edit", provider: "openai", instruction: "test" },
    });
    const conflict = await patchFileRoute(
      new Request("http://localhost/api/projects/test/files", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ path: "src/App.tsx", content: "concurrent" }),
      }),
      { params: Promise.resolve({ id: project!.id }) },
    );
    expect(conflict.status).toBe(409);
  });

  it("injects the bounded Live Preview Console bridge while keeping strict sandbox CSP intact", async () => {
    const result = await buildLivePreviewHtml({
      template: "web",
      slug: "console-test",
      files: [
        {
          path: "src/App.tsx",
          content: `export default function App() {
            console.warn("demo warning");
            return <main className="p-4"><h1>سلام</h1></main>;
          }`,
        },
        { path: "src/index.css", content: '@import "tailwindcss";' },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.html).toContain("idea2app-preview-console");
    expect(result.html).toContain("default-src 'none'");
  });
});
