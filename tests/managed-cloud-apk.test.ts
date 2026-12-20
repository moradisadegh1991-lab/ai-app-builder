import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq, sql } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";
import { DEVELOPER_PLAN, PLANS } from "../src/lib/billing/plans";
import { cloudApkQuotaLimit } from "../src/lib/managed-apk";
import { currentSection, nextAction, workspaceSections } from "../src/components/workspace/model";
import type { ProjectView } from "../src/lib/projects";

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

import { POST as cloudApkRoute } from "../src/app/api/projects/[id]/cloud-apk/route";
import { GET as syncBuildRoute, POST as rebuildRoute } from "../src/app/api/projects/[id]/build/route";
import { GET as downloadApkRoute } from "../src/app/api/projects/[id]/apk/route";
import { admitBuild } from "../src/lib/billing/build-admission";

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let owner: schema.User;
let otherUser: schema.User;
let appProject: schema.Project;
let webProject: schema.Project;

const sampleFiles = [
  { path: "src/App.tsx", content: "export default function App() { return <div>سلام</div>; }\n" },
  { path: ".github/workflows/build-android.yml", content: "name: Build Android APK\n" },
];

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
  vi.unstubAllGlobals();
});

beforeEach(async () => {
  vi.stubEnv("LOCAL_APK_BUILDER_ENABLED", "0");
  await client.exec("DELETE FROM rate_limits; DELETE FROM users;");
  [owner] = await database.insert(schema.users).values({ email: "apk-owner@example.com" }).returning();
  [otherUser] = await database.insert(schema.users).values({ email: "apk-other@example.com" }).returning();

  [appProject] = await database
    .insert(schema.projects)
    .values({
      userId: owner!.id,
      name: "فروشگاه همراه",
      slug: "hamrah-shop",
      idea: "اپلیکیشن فروشگاه موبایل تومانی",
      kind: "app",
      template: "capacitor",
      hosting: "none",
      aiProvider: "openai",
      status: "generated",
      specApprovedAt: new Date(),
    })
    .returning();

  const [gen] = await database
    .insert(schema.generationJobs)
    .values({
      projectId: appProject.id,
      kind: "code",
      provider: "openai",
      model: "gpt-test",
      status: "succeeded",
      files: sampleFiles,
      aiFiles: [sampleFiles[0]!],
      libraries: [],
    })
    .returning();

  await database
    .update(schema.projects)
    .set({ currentGenerationId: gen!.id })
    .where(eq(schema.projects.id, appProject.id));

  [webProject] = await database
    .insert(schema.projects)
    .values({
      userId: owner!.id,
      name: "وب‌سایت شرکتی",
      slug: "corp-site",
      idea: "وب‌سایت معرفی شرکت",
      kind: "website",
      template: "web",
      hosting: "vercel",
      aiProvider: "openai",
      status: "generated",
      specApprovedAt: new Date(),
    })
    .returning();

  const [webGen] = await database
    .insert(schema.generationJobs)
    .values({
      projectId: webProject.id,
      kind: "code",
      provider: "openai",
      model: "gpt-test",
      status: "succeeded",
      files: sampleFiles,
      aiFiles: [sampleFiles[0]!],
      libraries: [],
    })
    .returning();

  await database
    .update(schema.projects)
    .set({ currentGenerationId: webGen!.id })
    .where(eq(schema.projects.id, webProject.id));
});

function installMockGitHubFetch(options: { runStatus?: string; runConclusion?: string | null; failDownload?: boolean } = {}) {
  const calls: { method: string; url: string; auth: string | null }[] = [];
  let commitCounter = 0;

  const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    const method = (init?.method ?? "GET").toUpperCase();
    const headers = new Headers(init?.headers);
    calls.push({ method, url, auth: headers.get("authorization") });

    // Create repo in org or user account
    if (method === "POST" && (url.includes("/orgs/idea2app-builds/repos") || url.endsWith("/user/repos"))) {
      const body = JSON.parse(String(init?.body ?? "{}"));
      return new Response(
        JSON.stringify({
          id: 9001,
          name: body.name,
          owner: { login: "idea2app-builds" },
          html_url: `https://github.com/idea2app-builds/${body.name}`,
          default_branch: "main",
        }),
        { status: 201 },
      );
    }

    // Branch ref
    if (method === "GET" && url.includes("/git/ref/heads/main")) {
      return new Response(JSON.stringify({ object: { sha: "0000000000000000000000000000000000000001" } }), { status: 200 });
    }

    // Git tree
    if (method === "POST" && url.includes("/git/trees")) {
      return new Response(JSON.stringify({ sha: "tree-sha-1" }), { status: 201 });
    }

    // Git commit
    if (method === "POST" && url.includes("/git/commits")) {
      commitCounter += 1;
      return new Response(
        JSON.stringify({ sha: `abcdef${String(commitCounter).padStart(34, "0")}` }),
        { status: 201 },
      );
    }

    // Update branch ref
    if (method === "PATCH" && url.includes("/git/refs/heads/main")) {
      return new Response(JSON.stringify({ ref: "refs/heads/main" }), { status: 200 });
    }

    // Workflow runs lookup
    if (method === "GET" && url.includes("/actions/workflows/build-android.yml/runs")) {
      return new Response(
        JSON.stringify({
          workflow_runs: [
            {
              id: 777001,
              run_number: 7,
              html_url: "https://github.com/idea2app-builds/secret-private-repo/actions/runs/777001",
              status: options.runStatus ?? "completed",
              conclusion: options.runConclusion === undefined ? "success" : options.runConclusion,
              head_sha: `abcdef${String(commitCounter).padStart(34, "0")}`,
              path: ".github/workflows/build-android.yml",
              event: "push",
              created_at: new Date().toISOString(),
            },
          ],
        }),
        { status: 200 },
      );
    }

    // Release APK lookup
    if (method === "GET" && url.includes("/releases/tags/build-7")) {
      return new Response(
        JSON.stringify({
          assets: [{ id: 55501, name: "hamrah-shop-build-7.apk", size: 8_400_000 }],
        }),
        { status: 200 },
      );
    }

    // Artifacts lookup
    if (method === "GET" && url.includes("/actions/runs/777001/artifacts")) {
      return new Response(
        JSON.stringify({
          artifacts: [{ id: 66601, name: "android-apk", size_in_bytes: 8_500_000, expired: false }],
        }),
        { status: 200 },
      );
    }

    // Release asset signed download redirect
    if (method === "GET" && url.includes("/releases/assets/55501")) {
      if (options.failDownload) return new Response("not found", { status: 404 });
      return new Response(null, {
        status: 302,
        headers: { location: "https://objects.githubusercontent.com/signed-managed-apk-55501" },
      });
    }

    return new Response(JSON.stringify({ message: `Unhandled mock GitHub URL: ${method} ${url}` }), { status: 404 });
  });

  vi.stubGlobal("fetch", mockFetch);
  return { calls, mockFetch };
}

describe("Managed Cloud APK Builds (P3-2)", () => {
  it("resolves per-plan cloud APK quotas and respects env overrides", () => {
    expect(cloudApkQuotaLimit(PLANS.free, false)).toBe(2);
    expect(cloudApkQuotaLimit(PLANS.plus, false)).toBe(15);
    expect(cloudApkQuotaLimit(PLANS.pro, false)).toBe(60);
    expect(cloudApkQuotaLimit(PLANS.max, false)).toBe(200);
    expect(cloudApkQuotaLimit(DEVELOPER_PLAN, true)).toBeNull();

    vi.stubEnv("MANAGED_APK_QUOTA_FREE", "0");
    vi.stubEnv("MANAGED_APK_QUOTA_PLUS", "25");
    expect(cloudApkQuotaLimit(PLANS.free, false)).toBe(0);
    expect(cloudApkQuotaLimit(PLANS.plus, false)).toBe(25);
    expect(cloudApkQuotaLimit(DEVELOPER_PLAN, true)).toBeNull();
  });

  it("builds, syncs, and downloads an APK without any personal GitHub integration and redacts private builder URLs", async () => {
    vi.stubEnv("MANAGED_APK_GITHUB_TOKEN", "ghp_platform_secret_token");
    vi.stubEnv("MANAGED_APK_GITHUB_ORG", "idea2app-builds");
    vi.stubEnv("FREE_BUILDS_PER_30_DAYS", "1");
    h.sessionUser = owner;

    const { calls } = installMockGitHubFetch();

    // 1. Trigger 1-click Managed Cloud APK build with ZERO personal GitHub integration
    const startRes = await cloudApkRoute(
      new Request(`http://localhost/api/projects/${appProject.id}/cloud-apk`, { method: "POST" }),
      { params: Promise.resolve({ id: appProject.id }) },
    );
    expect(startRes.status).toBe(202);
    const startBody = await startRes.json();

    expect(startBody.project.repo).toBeNull();
    expect(startBody.project.build.provider).toBe("managed");
    expect(startBody.project.build.status).toBe("waiting");
    expect(startBody.project.build.runUrl).toBeNull();
    expect(startBody.project.build.isOutdated).toBe(false);
    expect(startBody.project.cloudApk.used).toBe(1);
    expect(startBody.project.cloudApk.limit).toBe(2);
    expect(startBody.project.cloudApk.remaining).toBe(1);

    // Verify GitHub API was called with platform token (never user token) under platform org
    expect(calls.some((c) => c.url.includes("/orgs/idea2app-builds/repos") && c.auth === "Bearer ghp_platform_secret_token")).toBe(true);

    // 2. Reject duplicate concurrent build while waiting (must NOT consume a 2nd quota slot)
    const dupRes = await cloudApkRoute(
      new Request(`http://localhost/api/projects/${appProject.id}/cloud-apk`, { method: "POST" }),
      { params: Promise.resolve({ id: appProject.id }) },
    );
    expect(dupRes.status).toBe(409);

    // 3. Poll /build to sync completion and release APK metadata
    const syncRes = await syncBuildRoute(
      new Request(`http://localhost/api/projects/${appProject.id}/build`),
      { params: Promise.resolve({ id: appProject.id }) },
    );
    expect(syncRes.status).toBe(200);
    const syncBody = await syncRes.json();
    expect(syncBody.project.build.status).toBe("completed");
    expect(syncBody.project.build.conclusion).toBe("success");
    expect(syncBody.project.build.downloadable).toBe(true);
    expect(syncBody.project.build.apkName).toBe("hamrah-shop-build-7.apk");
    // Private platform builder run URL MUST stay hidden from the user
    expect(syncBody.project.build.runUrl).toBeNull();
    expect(syncBody.project.cloudApk.used).toBe(1);

    // 4. Download APK directly via /apk — redirects to signed URL without leaking platform token
    const dlRes = await downloadApkRoute(
      new Request(`http://localhost/api/projects/${appProject.id}/apk`),
      { params: Promise.resolve({ id: appProject.id }) },
    );
    expect(dlRes.status).toBe(302);
    expect(dlRes.headers.get("location")).toBe("https://objects.githubusercontent.com/signed-managed-apk-55501");

    // 5. Managed cloud APK builds MUST NOT consume the user's personal GitHub FREE_BUILDS_PER_30_DAYS quota
    await expect(admitBuild(owner.id, appProject.id, "capacitor", "push")).resolves.toBeTypeOf("string");

    // 6. When a newer code generation becomes active, build is flagged outdated
    const [gen2] = await database
      .insert(schema.generationJobs)
      .values({
        projectId: appProject.id,
        kind: "edit",
        provider: "openai",
        model: "gpt-test",
        status: "succeeded",
        files: sampleFiles,
        aiFiles: [sampleFiles[0]!],
        libraries: [],
      })
      .returning();
    await database
      .update(schema.projects)
      .set({ currentGenerationId: gen2!.id })
      .where(eq(schema.projects.id, appProject.id));

    // Rebuild via /build POST reuses managed builder and consumes 2nd quota slot
    const rebuildRes = await rebuildRoute(
      new Request(`http://localhost/api/projects/${appProject.id}/build`, { method: "POST" }),
      { params: Promise.resolve({ id: appProject.id }) },
    );
    expect(rebuildRes.status).toBe(200);
    const rebuildBody = await rebuildRes.json();
    expect(rebuildBody.project.build.provider).toBe("managed");
    expect(rebuildBody.project.build.generationId).toBe(gen2!.id);
    expect(rebuildBody.project.build.isOutdated).toBe(false);
    expect(rebuildBody.project.cloudApk.used).toBe(2);
    expect(rebuildBody.project.cloudApk.remaining).toBe(0);
  });

  it("enforces per-plan quotas atomically and unlocks higher quota upon plan upgrade", async () => {
    vi.stubEnv("MANAGED_APK_GITHUB_TOKEN", "ghp_platform_secret_token");
    vi.stubEnv("MANAGED_APK_QUOTA_FREE", "1");
    h.sessionUser = owner;
    installMockGitHubFetch();

    // 1st build succeeds on Free plan (limit = 1)
    const first = await cloudApkRoute(
      new Request(`http://localhost/api/projects/${appProject.id}/cloud-apk`, { method: "POST" }),
      { params: Promise.resolve({ id: appProject.id }) },
    );
    expect(first.status).toBe(202);

    // Mark build completed so concurrency guard doesn't block before quota check
    await database.execute(sql`update build_jobs set status = 'completed', conclusion = 'success'`);

    // 2nd build hits 429 quota limit
    const second = await cloudApkRoute(
      new Request(`http://localhost/api/projects/${appProject.id}/cloud-apk`, { method: "POST" }),
      { params: Promise.resolve({ id: appProject.id }) },
    );
    expect(second.status).toBe(429);

    // Upgrade owner to Plus plan (15 builds / 30 days) -> immediately unlocked!
    await database.insert(schema.subscriptions).values({
      userId: owner.id,
      plan: "plus",
      currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60_000),
    });

    const third = await cloudApkRoute(
      new Request(`http://localhost/api/projects/${appProject.id}/cloud-apk`, { method: "POST" }),
      { params: Promise.resolve({ id: appProject.id }) },
    );
    expect(third.status).toBe(202);
    const thirdBody = await third.json();
    expect(thirdBody.project.cloudApk.planId).toBe("plus");
    expect(thirdBody.project.cloudApk.used).toBe(2);
    expect(thirdBody.project.cloudApk.limit).toBe(15);
    expect(thirdBody.project.cloudApk.remaining).toBe(13);
  });

  it("enforces security & precondition guards without burning quota", async () => {
    h.sessionUser = owner;

    // 1. Unconfigured builder -> 503
    vi.stubEnv("MANAGED_APK_GITHUB_TOKEN", "");
    const unconfigured = await cloudApkRoute(
      new Request(`http://localhost/api/projects/${appProject.id}/cloud-apk`, { method: "POST" }),
      { params: Promise.resolve({ id: appProject.id }) },
    );
    expect(unconfigured.status).toBe(503);

    // 2. Website project -> 400
    vi.stubEnv("MANAGED_APK_GITHUB_TOKEN", "ghp_platform_secret_token");
    const webRes = await cloudApkRoute(
      new Request(`http://localhost/api/projects/${webProject.id}/cloud-apk`, { method: "POST" }),
      { params: Promise.resolve({ id: webProject.id }) },
    );
    expect(webRes.status).toBe(400);

    // 3. Unauthorized user -> 404
    h.sessionUser = otherUser;
    const otherRes = await cloudApkRoute(
      new Request(`http://localhost/api/projects/${appProject.id}/cloud-apk`, { method: "POST" }),
      { params: Promise.resolve({ id: appProject.id }) },
    );
    expect(otherRes.status).toBe(404);

    // Verify ZERO quota admissions were recorded across all rejected requests
    const rows = await database.select().from(schema.managedApkAdmissions);
    expect(rows).toHaveLength(0);
  });

  it("guides Android app users without GitHub directly to Managed Cloud APK in workspace model", () => {
    const appBase = {
      id: "p-app",
      name: "اپ فروشگاه",
      kind: "app",
      template: "capacitor",
      hosting: "none",
      vpsProvider: null,
      status: "generated",
      spec: {},
      specApprovedAt: "2026-12-05T00:00:00Z",
      generation: { kind: "code", files: [{ path: "src/App.tsx", content: "" }] },
      build: null,
      cloudApk: {
        configured: true,
        supported: true,
        planId: "free",
        planName: "رایگان",
        used: 0,
        limit: 2,
        remaining: 2,
        resetsAt: null,
      },
      deployment: null,
      vps: null,
      repo: null,
      workflow: null,
      cost: { pricedCalls: 0, unpricedCalls: 0, heldCalls: 0, estimatedToman: 0 },
    } as unknown as ProjectView;

    // Without GitHub, recommends 1-click server/cloud APK instead of blocking on GitHub
    const step1 = nextAction(appBase, false);
    expect(step1.section).toBe("build");
    expect(step1.title).toContain("ساخت مستقیم APK");

    // Once managed build succeeds and is current, build section is done and nextAction recommends APK install
    const built = {
      ...appBase,
      build: {
        id: "b1",
        provider: "managed",
        generationId: "g1",
        isOutdated: false,
        status: "completed",
        conclusion: "success",
        downloadable: true,
        commitSha: "abcdef1",
        createdAt: new Date().toISOString(),
      },
    } as unknown as ProjectView;
    expect(workspaceSections(built, false).find((s) => s.id === "build")!.state).toBe("done");
    expect(currentSection(built)).toBe("overview");
    expect(nextAction(built, false).title).toBe("نصب APK روی گوشی");

    // When code changed after managed build, marks build outdated and prompts rebuild
    const outdated = {
      ...built,
      build: { ...built.build!, isOutdated: true },
    } as unknown as ProjectView;
    expect(workspaceSections(outdated, false).find((s) => s.id === "build")!.state).not.toBe("done");
    expect(nextAction(outdated, false).title).toBe("ساخت APK از نسخهٔ جدید");
  });
});
