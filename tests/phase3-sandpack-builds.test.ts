import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildSandpackFiles,
  DEFAULT_SANDPACK_BUNDLER_URL,
  resolveSandpackBundlerUrl,
  SANDPACK_EXTERNAL_RESOURCES,
} from "@/components/preview/LivePreview";
import { scanProjectFiles, SecurityGateError } from "@/security/scanner";
import {
  APP_BUILDS_CONCURRENCY,
  APP_BUILDS_QUEUE_NAME,
  buildDockerRunCommand,
  getPlanBuildPriority,
  processBuildJob,
} from "@/workers/buildWorker";

const CLEAN_PERSIAN_TEMPLATE: Record<string, string> = {
  "index.html": `<!doctype html>
<html lang="fa" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <title>فروشگاه آنلاین</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>`,
  "src/App.tsx": `export default function App() {
  return (
    <main dir="rtl" className="min-h-screen bg-slate-50 p-6 text-start">
      <h1 className="text-2xl font-bold text-slate-900">فروشگاه آنلاین نمونه</h1>
      <p className="mt-2 text-slate-600">ارسال سریع به سراسر کشور با پرداخت امن.</p>
    </main>
  );
}`,
  "supabase/migrations/001_orders.sql": `CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  total_toman bigint NOT NULL
);
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY orders_owner ON public.orders FOR SELECT USING (auth.uid() = user_id);`,
};

describe("Phase 3: Pre-Publish Security Gate (scanner.ts)", () => {
  it("passes a clean Persian React template with SQL RLS in under 1 second", () => {
    const result = scanProjectFiles(CLEAN_PERSIAN_TEMPLATE);
    expect(result.ok).toBe(true);
    expect(result.blocked).toBe(false);
    expect(result.findings).toHaveLength(0);
    expect(result.durationMs).toBeLessThan(1000);
  });

  it("blocks hardcoded secrets (sk-test123, aa-, pk_live_, SERVICE_ROLE_KEY, Zarinpal merchant ID) in client files", () => {
    const result = scanProjectFiles({
      "src/config.ts": [
        `export const OPENAI_KEY = "sk-test123";`,
        `export const AVALAI_KEY = "aa-secret999";`,
        `export const STRIPE_KEY = "pk_live_abcdef123456";`,
        `export const ADMIN_KEY = process.env.SERVICE_ROLE_KEY;`,
        `export const ZARINPAL_MERCHANT_ID = "123e4567-e89b-12d3-a456-426614174000";`,
      ].join("\n"),
    });

    expect(result.ok).toBe(false);
    expect(result.blocked).toBe(true);
    const rules = new Set(result.findings.map((f) => f.rule));
    expect(rules.has("secret-sk-key")).toBe(true);
    expect(rules.has("secret-aa-key")).toBe(true);
    expect(rules.has("secret-pk-live")).toBe(true);
    expect(rules.has("secret-service-role")).toBe(true);
    expect(rules.has("secret-zarinpal-merchant")).toBe(true);
  });

  it("blocks unsafe eval(), new Function(), and unsanitized dangerouslySetInnerHTML", () => {
    const result = scanProjectFiles({
      "src/Unsafe.tsx": `
        export function Unsafe({ html, expr }: { html: string; expr: string }) {
          const x = eval(expr);
          const fn = new Function("return " + expr);
          return <div dangerouslySetInnerHTML={{ __html: html }}>{String(x) + String(fn)}</div>;
        }
      `,
    });

    expect(result.blocked).toBe(true);
    const rules = new Set(result.findings.map((f) => f.rule));
    expect(rules.has("unsafe-eval")).toBe(true);
    expect(rules.has("unsafe-new-function")).toBe(true);
    expect(rules.has("unsafe-dangerous-html")).toBe(true);
  });

  it("allows dangerouslySetInnerHTML when sanitized with DOMPurify.sanitize", () => {
    const result = scanProjectFiles({
      "src/Safe.tsx": `
        import DOMPurify from "dompurify";
        export function Safe({ html }: { html: string }) {
          return <div dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html) }} />;
        }
      `,
    });

    expect(result.ok).toBe(true);
    expect(result.findings).toHaveLength(0);
  });

  it("blocks SQL migrations creating user tables without ENABLE ROW LEVEL SECURITY", () => {
    const result = scanProjectFiles({
      ...CLEAN_PERSIAN_TEMPLATE,
      "drizzle/002_customers.sql": `
        CREATE TABLE IF NOT EXISTS public.customers (
          id uuid PRIMARY KEY,
          phone text NOT NULL
        );
      `,
    });

    expect(result.blocked).toBe(true);
    expect(result.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          severity: "block",
          rule: "sql-missing-rls",
          file: "drizzle/002_customers.sql",
        }),
      ]),
    );
  });
});

describe("Phase 3: Self-Hosted Sandpack Preview Helpers", () => {
  it("defaults bundlerURL to https://bundler.idea2app.ir and includes Tailwind + Vazirmatn externalResources", () => {
    expect(resolveSandpackBundlerUrl(undefined)).toBe(DEFAULT_SANDPACK_BUNDLER_URL);
    expect(resolveSandpackBundlerUrl("https://custom-bundler.idea2app.ir/")).toBe(
      "https://custom-bundler.idea2app.ir",
    );
    expect(SANDPACK_EXTERNAL_RESOURCES.some((r) => r.includes("tailwindcss"))).toBe(true);
    expect(SANDPACK_EXTERNAL_RESOURCES.some((r) => r.toLowerCase().includes("vazirmatn"))).toBe(true);
  });

  it("normalizes project files to Sandpack leading-slash paths and adds RTL index.html fallback", () => {
    const files = buildSandpackFiles([{ path: "src/App.tsx", content: "export default () => <div />;" }]);
    expect(files["/src/App.tsx"]).toBe("export default () => <div />;");
    expect(String(files["/index.html"])).toContain('lang="fa" dir="rtl"');
  });
});

describe("Phase 3: Isolated Ephemeral Build Worker (buildWorker.ts)", () => {
  let tmpRoot: string;

  beforeEach(async () => {
    tmpRoot = await mkdtemp(path.join(os.tmpdir(), "ideaapp-phase3-builds-"));
  });

  afterEach(async () => {
    await rm(tmpRoot, { recursive: true, force: true });
  });

  it("assigns higher queue priority (lower number) to agency over pro, starter, and free", () => {
    expect(APP_BUILDS_QUEUE_NAME).toBe("app-builds");
    expect(APP_BUILDS_CONCURRENCY).toBe(3);
    expect(getPlanBuildPriority("agency")).toBeLessThan(getPlanBuildPriority("pro"));
    expect(getPlanBuildPriority("pro")).toBeLessThan(getPlanBuildPriority("starter"));
    expect(getPlanBuildPriority("starter")).toBeLessThan(getPlanBuildPriority("free"));
  });

  it("builds ephemeral docker command with strict resource limits, UID 1000, NODE_OPTIONS, and shared pnpm-store", () => {
    const cmd = buildDockerRunCommand({
      buildDir: "/tmp/builds/proj1-job1",
      pnpmStoreDir: "/var/lib/pnpm-store",
      builderImage: "idea2app-builder:latest",
    });

    expect(cmd.command).toBe("docker");
    expect(cmd.args).toContain("--rm");
    expect(cmd.args).toContain("--memory=2g");
    expect(cmd.args).toContain("--cpus=2.0");
    expect(cmd.args).toContain("--pids-limit=128");
    expect(cmd.args).toContain("--user=1000:1000");
    expect(cmd.args).toContain("NODE_OPTIONS=--max-old-space-size=1536");
    expect(cmd.args).toContain("/var/lib/pnpm-store:/pnpm-store");
    expect(cmd.args[cmd.args.length - 1]).toContain("pnpm install --store-dir=/pnpm-store --prefer-offline");
  });

  it("injects Free-plan RTL badge, uploads only dist/ to S3 sites/{projectId}/, and deletes temp dir in finally", async () => {
    const uploaded: Array<{ key: string; body: string; contentType: string }> = [];
    let observedIndexHtml = "";
    let observedBuildDir = "";

    const result = await processBuildJob(
      {
        projectId: "proj-free-1",
        jobId: "job-101",
        slug: "my-persian-shop",
        planCode: "free",
        filesJson: CLEAN_PERSIAN_TEMPLATE,
        updateProjectRecord: false,
      },
      {
        tmpRoot,
        runDockerBuild: async (_cmd, buildDir) => {
          observedBuildDir = buildDir;
          observedIndexHtml = await readFile(path.join(buildDir, "index.html"), "utf8");
          // Simulate Vite producing dist/ alongside node_modules/
          await mkdir(path.join(buildDir, "node_modules", "react"), { recursive: true });
          await writeFile(path.join(buildDir, "node_modules", "react", "index.js"), "module.exports = {};");
          await mkdir(path.join(buildDir, "dist", "assets"), { recursive: true });
          await writeFile(path.join(buildDir, "dist", "index.html"), observedIndexHtml);
          await writeFile(path.join(buildDir, "dist", "assets", "app.js"), "console.log('ok');");
        },
        uploadDistObject: async ({ key, body, contentType }) => {
          uploaded.push({ key, body: body.toString("utf8"), contentType });
        },
      },
    );

    expect(result.injectedFreeBadge).toBe(true);
    expect(observedIndexHtml).toContain("ساخته‌شده با idea2app — مشابهش را بساز");
    expect(observedIndexHtml).toContain("https://idea2app.ir/remix/my-persian-shop");

    // Verify ONLY dist/ files were uploaded under sites/{projectId}/ (no node_modules or src)
    const keys = uploaded.map((u) => u.key).sort();
    expect(keys).toEqual([
      "sites/proj-free-1/assets/app.js",
      "sites/proj-free-1/index.html",
    ]);

    // Verify finally block removed buildDir (including node_modules)
    await expect(access(observedBuildDir)).rejects.toThrow();
  });

  it("does NOT inject Free-plan badge for paid plans (pro/agency)", async () => {
    let observedIndexHtml = "";
    await processBuildJob(
      {
        projectId: "proj-pro-1",
        jobId: "job-102",
        slug: "paid-brand",
        planCode: "pro",
        filesJson: CLEAN_PERSIAN_TEMPLATE,
        updateProjectRecord: false,
      },
      {
        tmpRoot,
        runDockerBuild: async (_cmd, buildDir) => {
          observedIndexHtml = await readFile(path.join(buildDir, "index.html"), "utf8");
          await mkdir(path.join(buildDir, "dist"), { recursive: true });
          await writeFile(path.join(buildDir, "dist", "index.html"), observedIndexHtml);
        },
        uploadDistObject: async () => {},
      },
    );

    expect(observedIndexHtml).not.toContain("ساخته‌شده با idea2app");
  });

  it("blocks unsafe builds at the Security Gate BEFORE running Docker and still cleans up temp dir", async () => {
    let dockerInvoked = false;
    const expectedBuildDir = path.join(tmpRoot, "proj-unsafe-job-103");

    await expect(
      processBuildJob(
        {
          projectId: "proj-unsafe",
          jobId: "job-103",
          slug: "unsafe-app",
          planCode: "starter",
          filesJson: {
            ...CLEAN_PERSIAN_TEMPLATE,
            "src/leak.ts": `export const key = "sk-test123";`,
          },
          updateProjectRecord: false,
        },
        {
          tmpRoot,
          runDockerBuild: async () => {
            dockerInvoked = true;
          },
          uploadDistObject: async () => {},
        },
      ),
    ).rejects.toThrow(SecurityGateError);

    expect(dockerInvoked).toBe(false);
    await expect(access(expectedBuildDir)).rejects.toThrow();
  });

  it("removes temp build directory in finally even when Docker build fails", async () => {
    let observedBuildDir = "";

    await expect(
      processBuildJob(
        {
          projectId: "proj-fail",
          jobId: "job-104",
          slug: "failing-app",
          planCode: "free",
          filesJson: CLEAN_PERSIAN_TEMPLATE,
          updateProjectRecord: false,
        },
        {
          tmpRoot,
          runDockerBuild: async (_cmd, buildDir) => {
            observedBuildDir = buildDir;
            await mkdir(path.join(buildDir, "node_modules"), { recursive: true });
            throw new Error("Simulated Vite build failure");
          },
          uploadDistObject: async () => {},
        },
      ),
    ).rejects.toThrow("Simulated Vite build failure");

    expect(observedBuildDir).not.toBe("");
    await expect(access(observedBuildDir)).rejects.toThrow();
  });
});
