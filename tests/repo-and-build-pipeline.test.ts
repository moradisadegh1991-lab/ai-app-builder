import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import { friendlyError } from "@/components/friendly-error";
import { encryptSecret } from "@/lib/crypto";
import * as schema from "@/lib/db/schema";
import {
  GITHUB_ACTIONS_DISABLED,
  GITHUB_TOKEN_REJECTED,
  GITHUB_WORKFLOW_SCOPE_MISSING,
  GitHubError,
  GitHubRepoNotFoundError,
  commitSnapshot,
  createRepository,
  dispatchWorkflow,
  extractFailedLogExcerpt,
  sanitizeRepoDescription,
  sanitizeRepoName,
} from "@/lib/integrations/github";
import { pushToGitHub, rebuild, syncBuild } from "@/lib/pipeline";
import { appSpecSchema } from "@/lib/spec";
import { buildWorkflow } from "@/lib/templates/common";
import { renderProject } from "@/lib/templates";

const h = vi.hoisted(() => ({ database: null as unknown }));
vi.mock("@/lib/db", async () => ({
  db: () => h.database,
  schema: await import("@/lib/db/schema"),
}));

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let user: schema.User;

const sampleSpec = appSpecSchema.parse({
  appName: "فروشگاه همراه",
  summary: "فروشگاه آنلاین با سبد خرید و گزارش فروش",
  language: "fa",
  screens: [{ name: "خانه", purpose: "نمایش محصولات", elements: ["لیست"] }],
  features: ["سبد خرید"],
  dataModel: [{ entity: "Product", fields: [{ name: "title", type: "string" }] }],
  needsBackend: false,
  primaryColor: "#087a63",
});

beforeAll(async () => {
  client = new PGlite();
  for (const file of readdirSync("drizzle").filter((f) => /^\d+.*\.sql$/.test(f)).sort()) {
    await client.exec(readFileSync(`drizzle/${file}`, "utf8"));
  }
  database = drizzle(client, { schema });
  h.database = database;
});

afterAll(async () => {
  await client.close();
});

beforeEach(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.stubEnv("ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("FREE_BUILDS_PER_30_DAYS", "5");

  await client.exec("TRUNCATE users, projects, generation_jobs, build_jobs, integrations, build_admissions CASCADE");
  const [createdUser] = await database
    .insert(schema.users)
    .values({ email: "builder@example.com", name: "سازنده" })
    .returning();
  user = createdUser!;

  await database.insert(schema.integrations).values({
    userId: user.id,
    provider: "github",
    encryptedSecret: encryptSecret("gho_valid_user_token"),
    secretHint: "gho_...oken",
    metadata: { login: "sadegh-dev" },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Hardened Repository Creation & Build Startup Engine", () => {
  it("sanitizes repo names and multi-line descriptions with control characters and distinguishes 422 errors", async () => {
    expect(sanitizeRepoName("  My--App! فارسی 123 ")).toBe("my--app-123");
    expect(sanitizeRepoName("!!!")).toBe("idea2app");
    expect(sanitizeRepoDescription("خط اول\nخط دوم\r\n\tتوضیح")).toBe("خط اول خط دوم توضیح");

    const bodies: Array<{ name: string; description: string }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}"));
        bodies.push(body);
        if (bodies.length === 1) {
          return new Response(
            JSON.stringify({ message: "Repository creation failed.", errors: [{ message: "name already exists on this account" }] }),
            { status: 422 },
          );
        }
        return new Response(
          JSON.stringify({
            id: 42,
            name: body.name,
            owner: { login: "sadegh-dev" },
            html_url: `https://github.com/sadegh-dev/${body.name}`,
            default_branch: "master",
          }),
          { status: 201 },
        );
      }),
    );

    const repo = await createRepository("tok", "my-app", "خط اول\nخط دوم\tتوضیحات");
    expect(bodies).toHaveLength(2);
    expect(bodies[0]!.description).toBe("خط اول خط دوم توضیحات");
    expect(bodies[0]!.description).not.toMatch(/[\r\n\t]/);
    expect(repo.defaultBranch).toBe("master");
    expect(repo.name).toMatch(/^my-app-[a-z0-9]{4}$/);
  });

  it("classifies missing workflow scope, disabled Actions, and retries transient 502 responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () =>
        new Response(
          JSON.stringify({
            message: "refusing to allow an OAuth App to create or update workflow `.github/workflows/build-android.yml` without `workflow` scope",
          }),
          { status: 422 },
        ),
      ),
    );
    const scopeErr = await createRepository("tok", "app", "desc").catch((e) => e);
    expect(scopeErr).toBeInstanceOf(GitHubError);
    expect(scopeErr.message).toBe(GITHUB_WORKFLOW_SCOPE_MISSING);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => new Response(JSON.stringify({ message: "Actions is disabled on this repository" }), { status: 403 })),
    );
    const actionsErr = await dispatchWorkflow("tok", "o", "r", "build-android.yml", "main").catch((e) => e);
    expect(actionsErr).toBeInstanceOf(GitHubError);
    expect(actionsErr.message).toBe(GITHUB_ACTIONS_DISABLED);

    // Transient 502 recovers automatically on retry
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls++;
        if (calls === 1) return new Response("Bad Gateway", { status: 502 });
        return new Response(
          JSON.stringify({ id: 1, name: "ok", owner: { login: "o" }, html_url: "https://github.com/o/ok", default_branch: "main" }),
          { status: 201 },
        );
      }),
    );
    const recovered = await createRepository("tok", "ok", "desc");
    expect(calls).toBe(2);
    expect(recovered.name).toBe("ok");
  });

  it("auto-discovers master default branch, bootstraps empty 409 repos, and retries non-fast-forward 422 in commitSnapshot", async () => {
    // 1. Default branch is "master" instead of "main" + non-fast-forward 422 recovery
    let refAttempts = 0;
    let patchAttempts = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();
        if (method === "GET" && url.endsWith("/git/ref/heads/main")) {
          return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
        }
        if (method === "GET" && url.endsWith("/repos/sadegh/demo")) {
          return new Response(
            JSON.stringify({ id: 1, name: "demo", owner: { login: "sadegh" }, html_url: "https://github.com/sadegh/demo", default_branch: "master" }),
            { status: 200 },
          );
        }
        if (method === "GET" && url.endsWith("/git/ref/heads/master")) {
          refAttempts++;
          return new Response(JSON.stringify({ object: { sha: `parent-sha-${refAttempts}` } }), { status: 200 });
        }
        if (method === "POST" && url.endsWith("/git/trees")) {
          return new Response(JSON.stringify({ sha: "tree-sha-1" }), { status: 201 });
        }
        if (method === "POST" && url.endsWith("/git/commits")) {
          return new Response(JSON.stringify({ sha: `commit-sha-${refAttempts}` }), { status: 201 });
        }
        if (method === "PATCH" && url.endsWith("/git/refs/heads/master")) {
          patchAttempts++;
          if (patchAttempts === 1) {
            return new Response(JSON.stringify({ message: "Update is not a fast forward" }), { status: 422 });
          }
          return new Response(JSON.stringify({ ref: "refs/heads/master" }), { status: 200 });
        }
        return new Response("unhandled", { status: 404 });
      }),
    );

    const sha = await commitSnapshot("tok", { owner: "sadegh", name: "demo", branch: "main" }, [{ path: "/src/App.tsx", content: "export default function App() { return null; }" }], "init");
    expect(sha).toBe("commit-sha-2");
    expect(patchAttempts).toBe(2);

    // 2. Empty repository (409) bootstraps automatically via Contents API
    let bootstrapped = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();
        if (method === "GET" && url.includes("/git/ref/heads/main")) {
          return new Response(JSON.stringify({ message: "Git Repository is empty." }), { status: 409 });
        }
        if (method === "PUT" && url.includes("/contents/.gitkeep")) {
          bootstrapped = true;
          return new Response(JSON.stringify({ commit: { sha: "boot-sha" } }), { status: 201 });
        }
        if (method === "POST" && url.endsWith("/git/trees")) return new Response(JSON.stringify({ sha: "t1" }), { status: 201 });
        if (method === "POST" && url.endsWith("/git/commits")) return new Response(JSON.stringify({ sha: "c1" }), { status: 201 });
        if (method === "PATCH" && url.endsWith("/git/refs/heads/main")) return new Response(JSON.stringify({ ok: true }), { status: 200 });
        return new Response("unhandled", { status: 404 });
      }),
    );
    const bootCommit = await commitSnapshot("tok", { owner: "sadegh", name: "empty", branch: "main" }, [{ path: "README.md", content: "# hi" }], "init");
    expect(bootstrapped).toBe(true);
    expect(bootCommit).toBe("c1");

    // 3. Deleted repo raises GitHubRepoNotFoundError
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response(JSON.stringify({ message: "Not Found" }), { status: 404 })));
    await expect(commitSnapshot("tok", { owner: "sadegh", name: "gone", branch: "main" }, [{ path: "README.md", content: "x" }], "init")).rejects.toBeInstanceOf(GitHubRepoNotFoundError);
  });

  it("auto-recreates deleted GitHub repo on pushToGitHub, prevents duplicate active pushes, and nudges stuck waiting builds", async () => {
    const rendered = renderProject({
      template: "capacitor",
      slug: "hamrah-shop",
      spec: sampleSpec,
      aiFiles: [{ path: "src/App.tsx", content: "export default function App() { return <main>فروشگاه</main>; }" }],
      requestedLibraries: [],
    });

    const [project] = await database
      .insert(schema.projects)
      .values({
        userId: user.id,
        name: "فروشگاه همراه",
        slug: "hamrah-shop",
        idea: "فروشگاه آنلاین\nبا سبد خرید",
        aiProvider: "openai",
        kind: "app",
        template: "capacitor",
        status: "generated",
        spec: sampleSpec,
        specApprovedAt: new Date(),
        // Simulate a stale repo that was deleted on GitHub
        githubOwner: "sadegh-dev",
        githubRepo: "old-deleted-repo",
        githubRepoId: 111,
      })
      .returning();

    const [gen] = await database
      .insert(schema.generationJobs)
      .values({
        projectId: project!.id,
        kind: "code",
        provider: "openai",
        model: "Gemini-2.5-Flash",
        status: "succeeded",
        files: rendered.files,
        aiFiles: rendered.aiFiles,
        libraries: [],
        warnings: [],
        notes: "ok",
      })
      .returning();

    await database
      .update(schema.projects)
      .set({ currentGenerationId: gen!.id })
      .where(eq(schema.projects.id, project!.id));

    const updatedProject = (await database.select().from(schema.projects).where(eq(schema.projects.id, project!.id)))[0]!;

    let recreatedCalled = false;
    let dispatchCount = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();
        // Old repo was deleted on GitHub
        if (url.includes("/repos/sadegh-dev/old-deleted-repo")) {
          return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
        }
        // Create replacement repo
        if (method === "POST" && url.endsWith("/user/repos")) {
          recreatedCalled = true;
          const body = JSON.parse(String(init?.body ?? "{}"));
          return new Response(
            JSON.stringify({
              id: 222,
              name: body.name,
              owner: { login: "sadegh-dev" },
              html_url: `https://github.com/sadegh-dev/${body.name}`,
              default_branch: "main",
            }),
            { status: 201 },
          );
        }
        if (method === "GET" && url.includes("/repos/sadegh-dev/hamrah-shop/git/ref/heads/main")) {
          return new Response(JSON.stringify({ object: { sha: "base-sha" } }), { status: 200 });
        }
        if (method === "POST" && url.includes("/git/trees")) return new Response(JSON.stringify({ sha: "t-new" }), { status: 201 });
        if (method === "POST" && url.includes("/git/commits")) return new Response(JSON.stringify({ sha: "c-new-sha" }), { status: 201 });
        if (method === "PATCH" && url.includes("/git/refs/heads/main")) return new Response(JSON.stringify({ ok: true }), { status: 200 });
        if (method === "GET" && url.includes("/actions/workflows/build-android.yml/runs")) {
          return new Response(JSON.stringify({ workflow_runs: [] }), { status: 200 });
        }
        if (method === "POST" && url.includes("/actions/workflows/build-android.yml/dispatches")) {
          dispatchCount++;
          return new Response(null, { status: 204 });
        }
        return new Response("unhandled", { status: 404 });
      }),
    );

    // 1. pushToGitHub detects deleted repo, recreates it, and commits cleanly
    const pushed = await pushToGitHub(user, updatedProject);
    expect(recreatedCalled).toBe(true);
    expect(pushed.githubRepo).toBe("hamrah-shop");
    expect(pushed.githubRepoId).toBe(222);
    expect(pushed.lastCommitSha).toBe("c-new-sha");

    // 2. Duplicate push / rebuild while build is still waiting is rejected with 409
    await expect(pushToGitHub(user, pushed)).rejects.toMatchObject({ status: 409 });
    await expect(rebuild(user, pushed)).rejects.toMatchObject({ status: 409 });

    // 3. Age the waiting build by 30 seconds -> syncBuild automatically dispatches workflow_dispatch once!
    const oldTime = new Date(Date.now() - 35_000);
    await database
      .update(schema.buildJobs)
      .set({ createdAt: oldTime, updatedAt: oldTime })
      .where(eq(schema.buildJobs.projectId, pushed.id));

    await syncBuild(user, pushed);
    expect(dispatchCount).toBe(1);

    // Polling immediately again must NOT spam dispatch
    await syncBuild(user, pushed);
    expect(dispatchCount).toBe(1);
  });

  it("generates hardened CI workflows and build scripts and extracts high-signal failure logs + friendly errors", () => {
    const androidWf = buildWorkflow("capacitor", "demo-app");
    expect(androidWf).toContain("branches: [main, master]");
    expect(androidWf).toContain("actions/cache@v4");
    expect(androidWf).toContain("~/.gradle/caches");
    expect(androidWf).toContain("gh release upload \"$TAG\" \"$APK\" --clobber");

    const webWf = buildWorkflow("web", "demo-site");
    expect(webWf).toContain("branches: [main, master]");
    expect(webWf).toContain("actions/cache@v4");

    const capRendered = renderProject({
      template: "capacitor",
      slug: "demo-app",
      spec: sampleSpec,
      aiFiles: [{ path: "src/App.tsx", content: "export default function App() { return <main>ok</main>; }" }],
      requestedLibraries: [],
    });
    const ciScript = capRendered.files.find((f) => f.path === "scripts/ci-build.sh")!.content;
    expect(ciScript).toContain("--legacy-peer-deps");
    expect(ciScript).toContain("GRADLE_OPTS");

    const noisyLog = [
      "2026-12-08T10:00:01Z Installing dependencies...",
      "2026-12-08T10:00:02Z src/App.tsx(14,5): error TS2339: Property 'foo' does not exist on type 'Product'.",
      ...Array.from({ length: 200 }, (_, i) => `2026-12-08T10:00:03Z cleanup line ${i}`),
    ].join("\n");
    const excerpt = extractFailedLogExcerpt(noisyLog, 40);
    expect(excerpt).toContain("error TS2339");
    expect(excerpt).toContain("cleanup line 199");

    expect(friendlyError(GITHUB_TOKEN_REJECTED)).toContain("اتصال دوباره");
    expect(friendlyError(GITHUB_WORKFLOW_SCOPE_MISSING)).toContain("GitHub");
    expect(friendlyError(GITHUB_ACTIONS_DISABLED)).toContain("GitHub Actions");
    expect(friendlyError("سهمیه ساخت رایگان در ۳۰ روز گذشته کامل شده است.")).toContain("سهمیه ساخت رایگان");
    expect(friendlyError("یک بیلد GitHub برای همین نسخه هم‌اکنون در حال اجرا است.")).toContain("در حال اجرا");
  });
});
