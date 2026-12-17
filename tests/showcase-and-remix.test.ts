import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";
import { HttpError } from "../src/lib/http";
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
    if (!h.sessionUser) throw new HttpError(401, "ابتدا وارد شوید.");
    return h.sessionUser;
  },
}));

import {
  DELETE as unpublishRoute,
  PATCH as showcaseToggleRoute,
  POST as publishRoute,
} from "../src/app/api/projects/[id]/publish/route";
import { GET as publicShowcaseRoute } from "../src/app/api/showcase/route";
import { GET as showcasePreviewRoute } from "../src/app/api/showcase/preview/[id]/route";
import { POST as showcaseRemixRoute } from "../src/app/api/showcase/remix/route";
import { GET as publicSiteRoute } from "../src/app/sites/[subdomain]/route";

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let creator: schema.User;
let remixer: schema.User;
let project: schema.Project;

const baseSpec = appSpecSchema.parse({
  appName: "کافه صبحانه آریا",
  summary: "منوی دیجیتال کافه با سفارش آنلاین و رزرو میز.",
  language: "fa",
  primaryColor: "#c2410c",
  designStyle: "warm-friendly",
  screens: [{ name: "منو", purpose: "نمایش منو", elements: ["ثبت سفارش"] }],
  features: ["منوی QR", "رزرو میز"],
});

const appTsx = `export default function App() {
  return <main className="p-6"><h1>کافه صبحانه آریا</h1><button>ثبت سفارش</button></main>;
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

afterEach(() => {
  vi.unstubAllEnvs();
});

beforeEach(async () => {
  await client.exec("DELETE FROM rate_limits; DELETE FROM users;");
  [creator] = await database
    .insert(schema.users)
    .values({ email: "creator-secret@example.com", name: "آریا محمدی" })
    .returning();
  [remixer] = await database
    .insert(schema.users)
    .values({ email: "remixer@example.com", name: "سارا رضایی" })
    .returning();

  [project] = await database
    .insert(schema.projects)
    .values({
      userId: creator!.id,
      name: "کافه صبحانه آریا",
      slug: "aria-cafe",
      idea: "منوی دیجیتال کافه صبحانه با سفارش آنلاین و رزرو میز در تهران.",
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
      files: [{ path: "src/App.tsx", content: appTsx }],
      aiFiles: [{ path: "src/App.tsx", content: appTsx }],
      libraries: [],
    })
    .returning();

  await database
    .update(schema.projects)
    .set({ currentGenerationId: gen!.id })
    .where(eq(schema.projects.id, project.id));

  await database.insert(schema.projectHostingSubscriptions).values({
    projectId: project.id,
    cycle: "monthly",
    paidToman: 290_000,
    expiresAt: new Date(Date.now() + 30 * 86_400_000),
  });
});

describe("Public Showcase Gallery & Social Remix PLG Loop (P3-4)", () => {
  it("lists curated official showcases, filters by category/kind/query, and serves CSP-hardened public previews", async () => {
    const res = await publicShowcaseRoute(new Request("http://localhost/api/showcase"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.items.length).toBeGreaterThanOrEqual(6);
    expect(body.stats.communityCount).toBe(0);

    // Filter by mobile app kind
    const mobileRes = await publicShowcaseRoute(new Request("http://localhost/api/showcase?kind=app"));
    const mobileBody = await mobileRes.json();
    expect(mobileBody.items.length).toBeGreaterThanOrEqual(1);
    expect(mobileBody.items.every((i: { kind: string }) => i.kind === "app")).toBe(true);

    // Public zero-auth interactive preview for starter-kit showcase
    const previewRes = await showcasePreviewRoute(
      new Request("http://localhost/api/showcase/preview/toman-shop"),
      { params: Promise.resolve({ id: "toman-shop" }) },
    );
    expect(previewRes.status).toBe(200);
    expect(previewRes.headers.get("content-security-policy")).toContain("default-src 'none'");
    const previewHtml = await previewRes.text();
    expect(previewHtml).toContain("<!doctype html>");

    // Unknown starter kit returns 404
    const notFoundPreview = await showcasePreviewRoute(
      new Request("http://localhost/api/showcase/preview/non-existent"),
      { params: Promise.resolve({ id: "non-existent" }) },
    );
    expect(notFoundPreview.status).toBe(404);
  });

  it("supports opt-in community showcase publishing, 1-click social remixing, PLG badge, and privacy enforcement", async () => {
    h.sessionUser = creator;

    // 1. Cannot opt in before publishing live
    const beforePubToggle = await showcaseToggleRoute(
      new Request(`http://localhost/api/projects/${project.id}/publish`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ enabled: true, category: "commerce" }),
      }),
      { params: Promise.resolve({ id: project.id }) },
    );
    expect(beforePubToggle.status).toBe(400);

    // 2. Publish live (still private to showcase by default!)
    const pubRes = await publishRoute(
      new Request(`http://localhost/api/projects/${project.id}/publish`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ subdomain: "aria-cafe" }),
      }),
      { params: Promise.resolve({ id: project.id }) },
    );
    expect(pubRes.status).toBe(200);

    // Verify published site includes organic PLG badge and still keeps exactly 1 </script>
    const liveSite = await publicSiteRoute(new Request("https://aria-cafe.idea2app.ir/"), {
      params: Promise.resolve({ subdomain: "aria-cafe" }),
    });
    expect(liveSite.status).toBe(200);
    const liveHtml = await liveSite.text();
    expect(liveHtml).toContain("/showcase");
    expect(liveHtml).toContain("شبیه این بساز");
    expect(liveHtml.match(/<\/script>/gi)).toHaveLength(1);

    // Before opt-in, remixer CANNOT clone the private site (404)
    h.sessionUser = remixer;
    const privateRemix = await showcaseRemixRoute(
      new Request("http://localhost/api/showcase/remix", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sourceType: "community", sourceId: "aria-cafe" }),
      }),
    );
    expect(privateRemix.status).toBe(404);

    // 3. Creator opts into Public Showcase Gallery
    h.sessionUser = creator;
    const enableRes = await showcaseToggleRoute(
      new Request(`http://localhost/api/projects/${project.id}/publish`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          enabled: true,
          category: "commerce",
          tagline: "منوی دیجیتال کافه با سفارش سریع سر میز",
        }),
      }),
      { params: Promise.resolve({ id: project.id }) },
    );
    expect(enableRes.status).toBe(200);
    const enableBody = await enableRes.json();
    expect(enableBody.project.managedPublish.showcaseEnabled).toBe(true);

    // Appears in public showcase catalog without exposing creator email
    const listRes = await publicShowcaseRoute(new Request("http://localhost/api/showcase?category=commerce"));
    const listBody = await listRes.json();
    const entry = listBody.items.find((i: { sourceId: string }) => i.sourceId === "aria-cafe");
    expect(entry).toBeDefined();
    expect(entry.sourceType).toBe("community");
    expect(entry.creatorLabel).toBe("آریا محمدی");
    expect(JSON.stringify(entry)).not.toContain("creator-secret@example.com");

    // 4. Another user clicks "شبیه این بساز" -> clones project instantaneously & increments remixCount
    h.sessionUser = remixer;
    const remixRes = await showcaseRemixRoute(
      new Request("http://localhost/api/showcase/remix", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          sourceType: "community",
          sourceId: "aria-cafe",
          customName: "کافه سارا",
        }),
      }),
    );
    expect(remixRes.status).toBe(201);
    const remixBody = await remixRes.json();
    expect(remixBody.remixed).toBe(true);
    expect(remixBody.redirectUrl).toBe(`/projects/${remixBody.id}`);

    // Verify cloned project belongs to remixer with code ready
    const [cloned] = await database
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.id, remixBody.id))
      .limit(1);
    expect(cloned?.userId).toBe(remixer.id);
    expect(cloned?.name).toBe("کافه سارا");
    expect(cloned?.status).toBe("generated");
    expect(cloned?.currentGenerationId).toBeTruthy();

    // Source showcase remixCount incremented to 1
    const [pubRow] = await database
      .select()
      .from(schema.managedPublishes)
      .where(eq(schema.managedPublishes.subdomain, "aria-cafe"))
      .limit(1);
    expect(pubRow?.remixCount).toBe(1);

    // 5. Remixer can also remix an official Starter Kit (2nd project on free plan -> succeeds, 3rd hits 403 maxProjects=2)
    const kitRemixRes = await showcaseRemixRoute(
      new Request("http://localhost/api/showcase/remix", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sourceType: "starter-kit", sourceId: "clinic-booking" }),
      }),
    );
    expect(kitRemixRes.status).toBe(201);

    const overLimitRes = await showcaseRemixRoute(
      new Request("http://localhost/api/showcase/remix", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sourceType: "starter-kit", sourceId: "toman-shop" }),
      }),
    );
    expect(overLimitRes.status).toBe(403);

    // 6. When creator unpublishes, community item disappears from showcase immediately
    h.sessionUser = creator;
    await unpublishRoute(
      new Request(`http://localhost/api/projects/${project.id}/publish`, { method: "DELETE" }),
      { params: Promise.resolve({ id: project.id }) },
    );
    const afterUnpub = await publicShowcaseRoute(new Request("http://localhost/api/showcase"));
    const afterUnpubBody = await afterUnpub.json();
    expect(afterUnpubBody.items.some((i: { sourceId: string }) => i.sourceId === "aria-cafe")).toBe(false);

    // Re-enabling showcase while unpublished must be rejected with 400
    const reEnableWhileUnpub = await showcaseToggleRoute(
      new Request(`http://localhost/api/projects/${project.id}/publish`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ enabled: true }),
      }),
      { params: Promise.resolve({ id: project.id }) },
    );
    expect(reEnableWhileUnpub.status).toBe(400);

    // Malformed JSON on PATCH cleanly returns 400
    const badJsonPatch = await showcaseToggleRoute(
      new Request(`http://localhost/api/projects/${project.id}/publish`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: "{bad-json",
      }),
      { params: Promise.resolve({ id: project.id }) },
    );
    expect(badJsonPatch.status).toBe(400);

    // Non-owner cannot toggle showcase on creator's project (404)
    h.sessionUser = remixer;
    const foreignToggle = await showcaseToggleRoute(
      new Request(`http://localhost/api/projects/${project.id}/publish`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ enabled: true }),
      }),
      { params: Promise.resolve({ id: project.id }) },
    );
    expect(foreignToggle.status).toBe(404);

    // Unauthenticated remix returns 401
    h.sessionUser = null;
    const unauthRemix = await showcaseRemixRoute(
      new Request("http://localhost/api/showcase/remix", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sourceType: "starter-kit", sourceId: "toman-shop" }),
      }),
    );
    expect(unauthRemix.status).toBe(401);
  });
});
