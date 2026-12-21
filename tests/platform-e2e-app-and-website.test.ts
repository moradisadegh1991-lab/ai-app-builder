import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import * as schema from "../src/lib/db/schema";
import { enqueueFreshCodeRun, enqueueWorkflow, IDEAYAR_BOUNDED_FLASH_OVERRIDES } from "../src/lib/workflows/queue";
import { workOne } from "../src/lib/workflows/worker";
import { PRIMARY_DEVELOPER_EMAIL } from "../src/lib/platform/config";
import { appSpecSchema } from "../src/lib/spec";
import { buildLivePreviewHtml } from "../src/lib/preview/bundle";
import { loadLiveManagedSite, publishProjectToManagedSubdomain } from "../src/lib/managed-hosting";
import { computeProjectDiff } from "../src/lib/diff";

const h = vi.hoisted(() => ({ database: null as unknown }));
vi.mock("../src/lib/db", async () => ({
  db: () => h.database,
  schema: await import("../src/lib/db/schema"),
}));

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let devUser: schema.User;

function createTarGzWithSingleFile(entryName: string, content: Buffer): Buffer {
  const header = Buffer.alloc(512, 0);
  header.write(entryName, 0, Math.min(100, entryName.length), "utf8");
  header.write("0000644\0", 100, 8, "ascii");
  header.write("0000000\0", 108, 8, "ascii");
  header.write("0000000\0", 116, 8, "ascii");
  header.write(`${content.length.toString(8).padStart(11, "0")}\0`, 124, 12, "ascii");
  header.write("00000000000\0", 136, 12, "ascii");
  header.write("        ", 148, 8, "ascii");
  header.write("0", 156, 1, "ascii");
  header.write("ustar\0", 257, 6, "ascii");
  header.write("00", 263, 2, "ascii");
  let sum = 0;
  for (let i = 0; i < 512; i++) sum += header[i]!;
  header.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148, 8, "ascii");

  const padLen = (512 - (content.length % 512)) % 512;
  const tar = Buffer.concat([header, content, Buffer.alloc(padLen, 0), Buffer.alloc(1024, 0)]);
  return gzipSync(tar);
}

function mockArvanResponse(model: string, payload: unknown) {
  return new Response(
    JSON.stringify({
      model,
      choices: [{ message: { content: JSON.stringify(payload) }, finish_reason: "stop" }],
      usage: { prompt_tokens: 4200, completion_tokens: 2600 },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

const mobileAppSpec = appSpecSchema.parse({
  appName: "ایده‌یار موبایل",
  summary: "اپلیکیشن اندروید ثبت و پیگیری ایده‌ها با دوربین، تاریخ شمسی و ماژول‌های کسب‌وکار",
  language: "fa",
  primaryColor: "#4f46e5",
  designStyle: "modern-vibrant",
  needsBackend: false,
  screens: [
    { name: "داشبورد", purpose: "نمای کلی آمار", elements: ["کارت آمار", "دکمه ثبت"] },
    { name: "لیست ایده‌ها", purpose: "جستجو و فیلتر", elements: ["جستجو", "فیلتر"] },
    { name: "جزئیات ایده", purpose: "چک‌لیست قدم‌ها", elements: ["چک‌لیست"] },
    { name: "ثبت ایده", purpose: "فرم ثبت با عکس", elements: ["عنوان", "دوربین"] },
  ],
  features: [
    "ثبت سریع ایده",
    "چک‌لیست قدم‌ها",
    "عکاسی ضمیمه",
    "جستجوی زنده",
    "فیلتر وضعیت",
    "تاریخ شمسی",
  ],
  dataModel: [
    {
      entity: "Idea",
      fields: [
        { name: "id", type: "string" },
        { name: "title", type: "string" },
        { name: "status", type: "string" },
      ],
    },
  ],
  businessModules: ["telegram-bale-alerts", "payment-gateway", "seo-pack", "otp-admin"],
});

const websiteSpec = appSpecSchema.parse({
  appName: "فروشگاه آنلاین نگارستان",
  summary: "وب‌سایت فروشگاهی فول‌استک با سبد خرید، پرداخت، پنل مدیریت و گزارش سفارش‌ها",
  language: "fa",
  primaryColor: "#0f766e",
  designStyle: "clean-minimal",
  needsBackend: true,
  screens: [
    { name: "خانه", purpose: "ویترین محصولات", elements: ["بنر", "کارت محصول"] },
    { name: "کاتالوگ", purpose: "فیلتر و جستجو", elements: ["فیلتر دسته", "جستجو"] },
    { name: "سبد خرید", purpose: "تکمیل سفارش", elements: ["خلاصه سبد", "دکمه پرداخت"] },
    { name: "پیگیری سفارش", purpose: "وضعیت ارسال", elements: ["کد پیگیری"] },
  ],
  features: [
    "نمایش محصولات با قیمت تومانی",
    "سبد خرید تعاملی",
    "ثبت سفارش در سرور",
    "فیلتر و جستجو",
    "پیگیری وضعیت سفارش",
    "اعلان تلگرام و سئو",
  ],
  dataModel: [
    {
      entity: "Product",
      fields: [
        { name: "id", type: "string" },
        { name: "title", type: "string" },
        { name: "price", type: "number" },
      ],
    },
  ],
  businessModules: ["telegram-bale-alerts", "payment-gateway", "seo-pack", "otp-admin"],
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
  await client.exec("DELETE FROM ai_tariffs; DELETE FROM rate_limits; DELETE FROM users;");
  [devUser] = await database.insert(schema.users).values({ email: PRIMARY_DEVELOPER_EMAIL }).returning();
  vi.stubEnv("AI_GATEWAY_KIND", "arvan");
  vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
  vi.stubEnv("AI_GATEWAY_API_KEY", "fake-arvan-e2e-key");
  vi.stubEnv("APP_URL", "https://idea2app.ir");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Platform E2E: complete Mobile App (Capacitor) & Full-Stack Website lifecycles", () => {
  it("completes all stages of building a Capacitor Android App (spec -> code -> preview with @capacitor/core+zod -> Android splash/v24 assets -> click-to-edit -> diff)", async () => {
    const [project] = await database
      .insert(schema.projects)
      .values({
        userId: devUser.id,
        name: "ایده‌یار موبایل",
        slug: "ideayar-mobile-e2e",
        idea: "اپ اندروید مدیریت ایده‌ها",
        aiProvider: "openai",
        kind: "app",
        template: "capacitor",
        needsCloud: false,
        status: "draft",
      })
      .returning();

    let stageCall = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_u: unknown, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as { model: string; messages: { content: string }[] };
        stageCall++;
        const allText = body.messages.map((m) => m.content).join("\n");
        if (stageCall === 1) {
          return mockArvanResponse(body.model, mobileAppSpec);
        }
        if (allText.includes("تغییر عنوان دکمه ثبت")) {
          return mockArvanResponse(body.model, {
            files: [
              {
                path: "src/App.tsx",
                content: `import { useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";
import { z } from "zod";
import { Layout, StatCard } from "./components/Layout";
import { INITIAL_IDEAS } from "./data/seed";
import type { Idea, ScreenId } from "./types";

const ideaSchema = z.object({ title: z.string().min(2) });

export default function App() {
  const [ideas, setIdeas] = useState<Idea[]>(INITIAL_IDEAS);
  const [active, setActive] = useState<ScreenId>("screen-1");
  const [title, setTitle] = useState("");
  const isNative = Capacitor.isNativePlatform();

  async function captureSample() {
    if (!isNative) return;
    await Camera.getPhoto({ resultType: CameraResultType.DataUrl, source: CameraSource.Prompt });
  }

  function addIdea() {
    const parsed = ideaSchema.safeParse({ title: title.trim() });
    if (!parsed.success) return;
    setIdeas((prev) => [{ id: String(Date.now()), title: parsed.data.title, status: "جدید" }, ...prev]);
    setTitle("");
  }

  return (
    <Layout activeScreen={active} onSelectScreen={setActive}>
      <StatCard label="کل ایده‌ها" value={ideas.length} />
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان ایده" />
      <button type="button" onClick={addIdea}>ثبت فوری ایده</button>
      <button type="button" onClick={() => void captureSample()}>عکس</button>
    </Layout>
  );
}
`,
              },
            ],
            libraries: ["@capacitor/camera", "zod"],
            notes: "عنوان دکمه ثبت به‌روزرسانی شد",
          });
        }
        return mockArvanResponse(body.model, {
          files: [
            {
              path: "src/App.tsx",
              content: `import { useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";
import { z } from "zod";
import { Layout, StatCard } from "./components/Layout";
import { INITIAL_IDEAS } from "./data/seed";
import type { Idea, ScreenId } from "./types";

const ideaSchema = z.object({ title: z.string().min(2) });

export default function App() {
  const [ideas, setIdeas] = useState<Idea[]>(INITIAL_IDEAS);
  const [active, setActive] = useState<ScreenId>("screen-1");
  const [title, setTitle] = useState("");
  const isNative = Capacitor.isNativePlatform();

  async function captureSample() {
    if (!isNative) return;
    await Camera.getPhoto({ resultType: CameraResultType.DataUrl, source: CameraSource.Prompt });
  }

  function addIdea() {
    const parsed = ideaSchema.safeParse({ title: title.trim() });
    if (!parsed.success) return;
    setIdeas((prev) => [{ id: String(Date.now()), title: parsed.data.title, status: "جدید" }, ...prev]);
    setTitle("");
  }

  return (
    <Layout activeScreen={active} onSelectScreen={setActive}>
      <StatCard label="کل ایده‌ها" value={ideas.length} />
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان ایده" />
      <button type="button" onClick={addIdea}>ثبت ایده</button>
      <button type="button" onClick={() => void captureSample()}>عکس</button>
    </Layout>
  );
}
`,
            },
          ],
          libraries: ["@capacitor/camera", "zod"],
          notes: "اپلیکیشن موبایل ایده‌یار ساخته شد",
        });
      }),
    );

    // Stage 1: Spec generation
    const specRunId = await enqueueWorkflow(devUser, project!, { kind: "spec", provider: "openai" });
    expect(await workOne(undefined, { runId: specRunId })).toBe(true);
    const [afterSpec] = await database.select().from(schema.projects).where(eq(schema.projects.id, project!.id));
    expect(afterSpec?.status).toBe("spec_ready");

    // Approve Spec
    const [approved] = await database
      .update(schema.projects)
      .set({ status: "spec_approved", specApprovedAt: new Date(), updatedAt: new Date() })
      .where(eq(schema.projects.id, project!.id))
      .returning();

    // Stage 2: Fresh bounded code generation (Flash + 60k cap + 1 call)
    const codeRunId = await enqueueFreshCodeRun(devUser, approved!, {
      runOverrides: IDEAYAR_BOUNDED_FLASH_OVERRIDES,
    });
    expect(await workOne(undefined, { runId: codeRunId })).toBe(true);

    const [gen1] = await database.select().from(schema.generationJobs).where(eq(schema.generationJobs.id, codeRunId));
    expect(gen1?.status).toBe("succeeded");
    const files1 = gen1!.files!;
    const byPath1 = new Map(files1.map((f) => [f.path, f.content]));

    // Verify template hardening (try/catch in storage.ts + 204-safe api.ts + permissions)
    expect(byPath1.get("src/lib/storage.ts")).toContain("catch");
    expect(byPath1.get("src/lib/api.ts")).toContain("response.status === 204");
    expect(byPath1.get("android-permissions.txt")).toContain("android.permission.CAMERA");

    // Stage 3: Sandboxed Live Preview compiles @capacitor/core, @capacitor/camera (CameraSource), and zod cleanly!
    const preview = await buildLivePreviewHtml({
      files: files1,
      spec: approved!.spec,
      template: "capacitor",
      slug: approved!.slug,
    });
    expect(preview.ok).toBe(true);
    expect(preview.html).toContain("--color-primary");

    // Stage 4: Android assets script eliminates duplicate res/drawable/splash, updates drawable-v24 foreground, and preserves custom assets + other folders!
    const dir = mkdtempSync(path.join(tmpdir(), "idea2app-e2e-android-"));
    try {
      const scriptPath = path.join(dir, "scripts", "apply-android-assets.mjs");
      mkdirSync(path.dirname(scriptPath), { recursive: true });
      writeFileSync(scriptPath, byPath1.get("scripts/apply-android-assets.mjs")!, "utf8");

      const defaultSplashBytes = Buffer.from("FAKE_DEFAULT_CAPACITOR_SPLASH_PNG");
      const archivePath = path.join(dir, "node_modules", "@capacitor", "cli", "assets", "android-template.tar.gz");
      mkdirSync(path.dirname(archivePath), { recursive: true });
      writeFileSync(archivePath, createTarGzWithSingleFile("app/src/main/res/drawable/splash.png", defaultSplashBytes));

      const resDir = path.join(dir, "android", "app", "src", "main", "res");
      mkdirSync(path.join(resDir, "drawable"), { recursive: true });
      mkdirSync(path.join(resDir, "drawable-port-hdpi"), { recursive: true });
      mkdirSync(path.join(resDir, "drawable-v24"), { recursive: true });
      writeFileSync(path.join(resDir, "drawable", "splash.png"), defaultSplashBytes);
      writeFileSync(path.join(resDir, "drawable-port-hdpi", "splash.png"), Buffer.from("PORT_SPLASH"));
      writeFileSync(path.join(resDir, "drawable-v24", "ic_launcher_foreground.xml"), "<vector />", "utf8");

      // Run 1: default Capacitor splash.png is replaced cleanly with splash.xml
      execFileSync(process.execPath, [scriptPath], { cwd: dir });
      expect(existsSync(path.join(resDir, "drawable", "splash.png"))).toBe(false);
      expect(existsSync(path.join(resDir, "drawable", "splash.xml"))).toBe(true);
      expect(existsSync(path.join(resDir, "drawable-port-hdpi", "splash.png"))).toBe(true);
      expect(readFileSync(path.join(resDir, "drawable-v24", "ic_launcher_foreground.xml"), "utf8")).toContain(
        'android:viewportWidth="108"',
      );

      // Run 2: custom splash.png is NEVER deleted; splash.xml is skipped/removed so only 1 splash remains
      const customSplash = Buffer.from("USER_CUSTOM_SPLASH_IMAGE_BYTES");
      writeFileSync(path.join(resDir, "drawable", "splash.png"), customSplash);
      execFileSync(process.execPath, [scriptPath], { cwd: dir });
      expect(readFileSync(path.join(resDir, "drawable", "splash.png")).equals(customSplash)).toBe(true);
      expect(existsSync(path.join(resDir, "drawable", "splash.xml"))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }

    // Stage 5: Click-to-Edit iteration + Diff summary
    const [freshProj] = await database.select().from(schema.projects).where(eq(schema.projects.id, project!.id));
    const editRunId = await enqueueWorkflow(devUser, freshProj!, {
      kind: "edit",
      provider: "openai",
      instruction: "تغییر عنوان دکمه ثبت به ثبت فوری ایده",
      editTarget: {
        tag: "button",
        label: "دکمه ثبت ایده",
        text: "ثبت ایده",
        selector: "main > button",
        sectionHint: "فرم ثبت ایده",
        classes: "",
      },
    });
    expect(await workOne(undefined, { runId: editRunId })).toBe(true);

    const [gen2] = await database.select().from(schema.generationJobs).where(eq(schema.generationJobs.id, editRunId));
    expect(gen2?.status).toBe("succeeded");
    const diff = computeProjectDiff(gen1!.aiFiles!, gen2!.aiFiles!);
    expect(diff.summary.modifiedFiles).toBe(1);
    expect(diff.files[0]?.path).toBe("src/App.tsx");
  });

  it("completes all stages of building a Full-Stack Responsive Website (spec -> sliced parallel frontend+backend -> mobile nav -> live preview -> 1-click managed publish)", async () => {
    const [project] = await database
      .insert(schema.projects)
      .values({
        userId: devUser.id,
        name: "فروشگاه آنلاین نگارستان",
        slug: "negarestan-shop-e2e",
        idea: "سایت فروشگاهی فول‌استک",
        aiProvider: "openai",
        kind: "website",
        template: "web",
        needsCloud: true,
        status: "spec_approved",
        spec: websiteSpec,
        specApprovedAt: new Date("2026-12-06T12:00:00Z"),
      })
      .returning();

    vi.stubGlobal(
      "fetch",
      vi.fn(async (_u: unknown, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          model: string;
          messages: { role: string; content: string }[];
        };
        const sys = body.messages.find((m) => m.role === "system")?.content ?? "";
        if (sys.includes("API & Database Contract Architect")) {
          return mockArvanResponse(body.model, {
            summary: "معماری فروشگاه نگارستان",
            modules: [{ name: "products", responsibility: "مدیریت محصولات" }],
            api: [{ method: "GET", path: "/api/products", request: "", response: "{ items: Product[] }" }],
            tables: [{ name: "products", columns: ["id text primary key", "title text not null", "price integer not null"] }],
            acceptance: ["فهرست محصولات بارگذاری شود"],
            journeys: [],
          });
        }
        if (sys.includes("PHASE 2 OF 2")) {
          return mockArvanResponse(body.model, {
            files: [
              {
                path: "src/App.tsx",
                content: `import { useEffect, useState } from "react";
import { Layout, StatCard } from "./components/Layout";
import { INITIAL_PRODUCTS } from "./data/seed";
import { API_AVAILABLE, apiFetch } from "./lib/api";
import { formatToman } from "./lib/fa";
import type { Product, ScreenId } from "./types";

export default function App() {
  const [products, setProducts] = useState<Product[]>(INITIAL_PRODUCTS);
  const [active, setActive] = useState<ScreenId>("screen-1");

  useEffect(() => {
    if (!API_AVAILABLE) return;
    apiFetch<{ items: Product[] }>("/api/products")
      .then((res) => { if (res?.items?.length) setProducts(res.items); })
      .catch(() => {});
  }, []);

  return (
    <Layout activeScreen={active} onSelectScreen={setActive}>
      <StatCard label="تعداد محصولات" value={products.length} />
      <ul>{products.map((p) => <li key={p.id}>{p.title} — {formatToman(p.price)}</li>)}</ul>
    </Layout>
  );
}
`,
              },
            ],
            libraries: [],
            notes: "فرانت‌اند سایت فروشگاهی آماده شد",
          });
        }
        // Backend specialist
        return mockArvanResponse(body.model, {
          files: [
            {
              path: "server/app.ts",
              content: `import { createApi } from "./base";
import { sql } from "./db";

export const app = createApi();
app.get("/products", async (c) => {
  const rows = await sql\`select id, title, price from products order by id desc\`;
  return c.json({ items: rows });
});
`,
            },
            {
              path: "db/schema.sql",
              content: `CREATE TABLE IF NOT EXISTS products (id text primary key, title text not null, price integer not null);\nALTER TABLE products ENABLE ROW LEVEL SECURITY;\n`,
            },
          ],
          libraries: [],
          notes: "بک‌اند Hono و اسکیما آماده شد",
        });
      }),
    );

    const runId = await enqueueFreshCodeRun(devUser, project!);
    // Run with slice: true (like serverless/cron worker): tick 1 = architecture, tick 2 = deterministic foundation + parallel frontend & backend!
    expect(await workOne(undefined, { runId, slice: true })).toBe(true);
    const [midRun] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId));
    expect(midRun?.status).toBe("queued");

    expect(await workOne(undefined, { runId, slice: true })).toBe(true);
    const [doneRun] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId));
    expect(doneRun?.status).toBe("succeeded");

    const [gen] = await database.select().from(schema.generationJobs).where(eq(schema.generationJobs.id, runId));
    const byPath = new Map(gen!.files!.map((f) => [f.path, f.content]));

    // Verify website Layout includes responsive mobile nav strip (Fix #6)
    expect(byPath.get("src/components/Layout.tsx")).toContain("ناوبری موبایل");
    expect(byPath.get("src/components/Layout.tsx")).toContain("md:hidden");
    expect(byPath.has("server/app.ts")).toBe(true);
    expect(byPath.has("db/schema.sql")).toBe(true);
    expect(byPath.has("vercel.json")).toBe(true);

    // Verify Live Preview works seamlessly for full-stack website (falls back cleanly to starter data)
    const preview = await buildLivePreviewHtml({
      files: gen!.files!,
      spec: project!.spec,
      template: "web",
      slug: project!.slug,
    });
    expect(preview.ok).toBe(true);
    expect(preview.html).toContain("فروشگاه آنلاین نگارستان");

    // Verify 1-click Managed Subdomain Publish
    const [updatedProject] = await database.select().from(schema.projects).where(eq(schema.projects.id, project!.id));
    const published = await publishProjectToManagedSubdomain(updatedProject!, gen!, "negarestan-e2e");
    expect(published.subdomain).toBe("negarestan-e2e");
    expect(published.bundledBytes).toBeGreaterThan(10_000);

    const liveSite = await loadLiveManagedSite("negarestan-e2e");
    expect(liveSite?.status).toBe("live");
    expect(liveSite?.html).toContain('rel="icon"');
    expect(liveSite?.html).toContain('property="og:title"');
  });
});
