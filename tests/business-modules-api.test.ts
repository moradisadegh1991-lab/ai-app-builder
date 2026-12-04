import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";
import { appSpecSchema } from "../src/lib/spec";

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

import { POST as modulesRoute } from "../src/app/api/projects/[id]/modules/route";

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let owner: schema.User;
let intruder: schema.User;
let project: schema.Project;

const baseSpec = appSpecSchema.parse({
  appName: "فروشگاه ماژول",
  summary: "پروژه آزمایشی برای نصب ۱-کلیکی ماژول‌های کسب‌وکار.",
  language: "fa",
  primaryColor: "#4f46e5",
  screens: [{ name: "ویترین", purpose: "نمایش محصولات", elements: ["سبد خرید"] }],
  features: ["خرید آنلاین"],
});

const baseAppTsx = `export default function App() {
  return <main className="p-6"><h1>فروشگاه ماژول</h1></main>;
}
`;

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
  [owner] = await database.insert(schema.users).values({ email: "mod-owner@example.com" }).returning();
  [intruder] = await database.insert(schema.users).values({ email: "mod-other@example.com" }).returning();
  [project] = await database
    .insert(schema.projects)
    .values({
      userId: owner!.id,
      name: "فروشگاه ماژول",
      slug: "mod-shop",
      idea: "یک فروشگاه آنلاین ساده برای آزمایش نصب ماژول‌های کسب‌وکار.",
      kind: "website",
      template: "web",
      aiProvider: "openai",
      status: "generated",
      spec: baseSpec,
      specApprovedAt: new Date(),
    })
    .returning();

  const [gen] = await database
    .insert(schema.generationJobs)
    .values({
      projectId: project.id,
      kind: "code",
      provider: "openai",
      model: "gpt-test",
      status: "succeeded",
      files: [{ path: "src/App.tsx", content: baseAppTsx }],
      aiFiles: [{ path: "src/App.tsx", content: baseAppTsx }],
      libraries: [],
    })
    .returning();

  await database
    .update(schema.projects)
    .set({ currentGenerationId: gen!.id })
    .where(eq(schema.projects.id, project.id));

  h.sessionUser = owner!;
});

describe("POST /api/projects/[id]/modules (1-click Plug-and-Play Business Modules)", () => {
  it("installs selected modules instantaneously (0 AI tokens) and creates a verified generation snapshot", async () => {
    const res = await modulesRoute(
      new Request(`http://localhost/api/projects/${project.id}/modules`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          modules: ["payment-gateway", "seo-pack", "telegram-bale-alerts"],
          applyWithAi: false,
        }),
      }),
      { params: Promise.resolve({ id: project.id }) },
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      mode: string;
      modules: string[];
      generationId: string;
      project: {
        spec: { businessModules: string[] };
        generation: { id: string; model: string; files: { path: string; content: string }[] };
      };
    };

    expect(body.mode).toBe("instant");
    expect(body.modules).toEqual(["payment-gateway", "seo-pack", "telegram-bale-alerts"]);
    expect(body.project.spec.businessModules).toEqual(["payment-gateway", "seo-pack", "telegram-bale-alerts"]);
    expect(body.project.generation.id).toBe(body.generationId);
    expect(body.project.generation.model).toContain("modules:");

    const filePaths = body.project.generation.files.map((f) => f.path);
    expect(filePaths).toContain("src/lib/modules/paymentGateway.ts");
    expect(filePaths).toContain("src/lib/modules/telegramBale.ts");
    expect(filePaths).toContain("src/lib/modules/seo.ts");
    expect(filePaths).toContain("public/robots.txt");
    expect(filePaths).toContain("public/sitemap.xml");
    const indexHtml = body.project.generation.files.find((f) => f.path === "index.html")!.content;
    expect(indexHtml).toContain('property="og:title"');
  });

  it("installs modules and enqueues an AI wire-up edit workflow when applyWithAi=true, and denies non-owners", async () => {
    const res = await modulesRoute(
      new Request(`http://localhost/api/projects/${project.id}/modules`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          modules: ["otp-admin"],
          applyWithAi: true,
          provider: "openai",
        }),
      }),
      { params: Promise.resolve({ id: project.id }) },
    );

    expect(res.status).toBe(202);
    const body = (await res.json()) as { mode: string; modules: string[] };
    expect(body.mode).toBe("ai");
    expect(body.modules).toEqual(["otp-admin"]);

    const runs = await database
      .select()
      .from(schema.workflowRuns)
      .where(eq(schema.workflowRuns.projectId, project.id));
    expect(runs).toHaveLength(1);
    const input = runs[0]!.input as { kind: string; instruction?: string };
    expect(input.kind).toBe("edit");
    expect(input.instruction).toContain("OtpAdminDrawer");

    // Non-owner cannot modify project modules
    h.sessionUser = intruder!;
    const denied = await modulesRoute(
      new Request(`http://localhost/api/projects/${project.id}/modules`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ modules: ["seo-pack"] }),
      }),
      { params: Promise.resolve({ id: project.id }) },
    );
    expect(denied.status).toBe(404);
  });
});
