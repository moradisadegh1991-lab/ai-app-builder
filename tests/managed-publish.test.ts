import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { readdirSync, readFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";
import {
  extractSubdomainFromHost,
  normalizeSubdomain,
  validateSubdomain,
} from "../src/lib/managed-hosting-domain";
import { appSpecSchema } from "../src/lib/spec";
import { proxy } from "../src/proxy";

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

import { DELETE as unpublishRoute, POST as publishRoute } from "../src/app/api/projects/[id]/publish/route";
import { GET as publicSiteRoute } from "../src/app/sites/[subdomain]/route";

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let owner: schema.User;
let otherUser: schema.User;
let project: schema.Project;
let otherProject: schema.Project;

const baseSpec = appSpecSchema.parse({
  appName: "کافه قهوه باران",
  summary: "منوی آنلاین کافه و سفارش مستقیم روی میز.",
  language: "fa",
  primaryColor: "#c2410c",
  designStyle: "warm-friendly",
  screens: [{ name: "منو", purpose: "نمایش نوشیدنی‌ها", elements: ["دکمه سفارش"] }],
  features: ["منوی دیجیتال"],
});

const appTsx = `export default function App() {
  return <main className="p-6"><h1>کافه قهوه باران</h1><button>ثبت سفارش</button></main>;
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
  [owner] = await database.insert(schema.users).values({ email: "pub-owner@example.com" }).returning();
  [otherUser] = await database.insert(schema.users).values({ email: "pub-other@example.com" }).returning();

  [project] = await database
    .insert(schema.projects)
    .values({
      userId: owner!.id,
      name: "کافه قهوه باران",
      slug: "baran-cafe",
      idea: "سایت منوی کافه با سفارش سریع.",
      kind: "website",
      template: "web",
      aiProvider: "openai",
      status: "generated",
      spec: baseSpec,
      specApprovedAt: new Date(),
    })
    .returning();

  const [gen1] = await database
    .insert(schema.generationJobs)
    .values({
      projectId: project.id,
      kind: "code",
      provider: "openai",
      model: "gpt-test",
      status: "succeeded",
      files: [{ path: "src/App.tsx", content: appTsx }],
      aiFiles: [{ path: "src/App.tsx", content: appTsx }],
      libraries: [],
    })
    .returning();

  await database
    .update(schema.projects)
    .set({ currentGenerationId: gen1!.id })
    .where(eq(schema.projects.id, project.id));

  [otherProject] = await database
    .insert(schema.projects)
    .values({
      userId: otherUser!.id,
      name: "پروژه دوم",
      slug: "second-shop",
      idea: "یک فروشگاه دیگر برای تست تداخل ساب‌دامین.",
      kind: "website",
      template: "web",
      aiProvider: "openai",
      status: "generated",
      spec: baseSpec,
      specApprovedAt: new Date(),
    })
    .returning();

  const [gen2] = await database
    .insert(schema.generationJobs)
    .values({
      projectId: otherProject.id,
      kind: "code",
      provider: "openai",
      model: "gpt-test",
      status: "succeeded",
      files: [{ path: "src/App.tsx", content: appTsx }],
      aiFiles: [{ path: "src/App.tsx", content: appTsx }],
      libraries: [],
    })
    .returning();

  await database
    .update(schema.projects)
    .set({ currentGenerationId: gen2!.id })
    .where(eq(schema.projects.id, otherProject.id));

  await database.insert(schema.projectHostingSubscriptions).values([
    {
      projectId: project.id,
      cycle: "monthly",
      paidToman: 290_000,
      expiresAt: new Date(Date.now() + 30 * 86_400_000),
    },
    {
      projectId: otherProject.id,
      cycle: "monthly",
      paidToman: 290_000,
      expiresAt: new Date(Date.now() + 30 * 86_400_000),
    },
  ]);

  h.sessionUser = owner!;
});

describe("Managed 1-Click Instant Subdomain Publishing (*.idea2app.ir, P3-1)", () => {
  it("validates subdomains, blocks reserved names, and rewrites wildcard hosts in Next.js proxy", () => {
    expect(normalizeSubdomain("  My_Shop 2026! ")).toBe("my-shop-2026");
    expect(validateSubdomain("coffee-house")).toEqual({ ok: true, subdomain: "coffee-house" });
    expect(validateSubdomain("ab").ok).toBe(false);
    expect(validateSubdomain("admin").ok).toBe(false);
    expect(validateSubdomain("www").ok).toBe(false);

    expect(extractSubdomainFromHost("coffee-house.idea2app.ir", "idea2app.ir")).toBe("coffee-house");
    expect(extractSubdomainFromHost("coffee-house.idea2app.ir:443", "idea2app.ir")).toBe("coffee-house");
    expect(extractSubdomainFromHost("www.idea2app.ir", "idea2app.ir")).toBeNull();
    expect(extractSubdomainFromHost("a.b.idea2app.ir", "idea2app.ir")).toBeNull();
    expect(extractSubdomainFromHost("idea2app.ir", "idea2app.ir")).toBeNull();
    expect(extractSubdomainFromHost("coffee-house.example.com", "idea2app.ir")).toBeNull();

    // Next.js 16 proxy rewrites wildcard subdomain requests to /sites/<subdomain>
    const subReq = new NextRequest("https://coffee-house.idea2app.ir/", {
      headers: { host: "coffee-house.idea2app.ir" },
    });
    const subRes = proxy(subReq);
    expect(subRes.headers.get("x-middleware-rewrite")).toBe("https://coffee-house.idea2app.ir/sites/coffee-house");

    // Main platform host passes through without rewriting
    const mainReq = new NextRequest("https://idea2app.ir/dashboard", {
      headers: { host: "idea2app.ir" },
    });
    const mainRes = proxy(mainReq);
    expect(mainRes.headers.get("x-middleware-rewrite")).toBeNull();
  });

  it("publishes instantly without GitHub/Vercel, serves publicly with strict CSP & view count, prevents conflicts, and unpublishes cleanly", async () => {
    // 1. Publish on custom subdomain
    const pubRes = await publishRoute(
      new Request(`http://localhost/api/projects/${project.id}/publish`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ subdomain: "baran-coffee" }),
      }),
      { params: Promise.resolve({ id: project.id }) },
    );

    expect(pubRes.status).toBe(200);
    const pubBody = (await pubRes.json()) as {
      publish: { subdomain: string; status: string; url: string; previewPath: string; bundledBytes: number };
      project: { managedPublish: { subdomain: string; status: string; isOutdated: boolean } | null };
    };
    expect(pubBody.publish.subdomain).toBe("baran-coffee");
    expect(pubBody.publish.status).toBe("live");
    expect(pubBody.publish.url).toBe("https://baran-coffee.idea2app.ir");
    expect(pubBody.publish.previewPath).toBe("/sites/baran-coffee");
    expect(pubBody.publish.bundledBytes).toBeGreaterThan(1000);
    expect(pubBody.project.managedPublish?.isOutdated).toBe(false);

    // 2. Public route serves live compiled HTML with strict security headers & brand favicon
    const siteRes = await publicSiteRoute(new Request("http://localhost/sites/baran-coffee"), {
      params: Promise.resolve({ subdomain: "baran-coffee" }),
    });
    expect(siteRes.status).toBe(200);
    expect(siteRes.headers.get("content-type")).toContain("text/html");
    expect(siteRes.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(siteRes.headers.get("x-content-type-options")).toBe("nosniff");
    const html = await siteRes.text();
    expect(html).toContain("کافه قهوه باران");
    expect(html).toContain('property="og:title"');
    expect(html).toContain("data:image/svg+xml;charset=utf-8,");
    expect(html.match(/<\/script>/gi)).toHaveLength(1);

    // View counter incremented
    const [rowAfterView] = await database
      .select({ viewsCount: schema.managedPublishes.viewsCount })
      .from(schema.managedPublishes)
      .where(eq(schema.managedPublishes.subdomain, "baran-coffee"));
    expect(rowAfterView?.viewsCount).toBe(1);

    // 3. Another user cannot hijack the claimed subdomain (409)
    h.sessionUser = otherUser!;
    const conflictRes = await publishRoute(
      new Request(`http://localhost/api/projects/${otherProject.id}/publish`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ subdomain: "baran-coffee" }),
      }),
      { params: Promise.resolve({ id: otherProject.id }) },
    );
    expect(conflictRes.status).toBe(409);

    // Non-owner cannot unpublish owner's project (404)
    const deniedUnpub = await unpublishRoute(
      new Request(`http://localhost/api/projects/${project.id}/publish`, { method: "DELETE" }),
      { params: Promise.resolve({ id: project.id }) },
    );
    expect(deniedUnpub.status).toBe(404);

    // 4. Owner unpublishes -> public site immediately returns 404
    h.sessionUser = owner!;
    const unpubRes = await unpublishRoute(
      new Request(`http://localhost/api/projects/${project.id}/publish`, { method: "DELETE" }),
      { params: Promise.resolve({ id: project.id }) },
    );
    expect(unpubRes.status).toBe(200);

    const afterUnpub = await publicSiteRoute(new Request("http://localhost/sites/baran-coffee"), {
      params: Promise.resolve({ subdomain: "baran-coffee" }),
    });
    expect(afterUnpub.status).toBe(404);
  });
});
