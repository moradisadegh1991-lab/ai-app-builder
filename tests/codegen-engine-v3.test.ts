import { beforeEach, describe, expect, it, vi } from "vitest";
import { CompletionTruncatedError } from "@/lib/ai/errors";
import { salvageCompletedFilesFromTruncatedJson } from "@/lib/ai/json";
import { codeOutputSchema } from "@/lib/ai/prompts";
import { buildDeterministicFrontendFoundation } from "@/lib/agents/frontend-foundation";
import { ARCHITECTURE_MAX_OUTPUT_TOKENS, runAgents, type AgentContext } from "@/lib/agents/orchestrator";
import {
  buildProjectSymbolManifest,
  extractErrorSnippets,
  healAndVerifyProject,
  verifyWebBundle,
} from "@/lib/agents/verifier";
import type { schema } from "@/lib/db";
import { appSpecSchema } from "@/lib/spec";
import { templateLockedPaths } from "@/lib/templates";

const { model } = vi.hoisted(() => ({ model: vi.fn() }));
vi.mock("@/lib/ai", () => ({ generateStructured: model }));

const sampleSpec = appSpecSchema.parse({
  appName: "دستیار فروشگاه",
  summary: "مدیریت محصولات و سفارش‌های روزانه فروشگاه",
  language: "fa",
  screens: [
    { name: "داشبورد", purpose: "نمای کلی فروش", elements: ["کارت آمار", "لیست سفارش"] },
    { name: "محصولات", purpose: "فهرست محصولات", elements: ["جست‌وجو", "افزودن محصول"] },
  ],
  features: ["ثبت محصول", "پیگیری سفارش"],
  dataModel: [
    {
      entity: "Order",
      fields: [
        { name: "id", type: "string" },
        { name: "customerName", type: "string" },
        { name: "phone", type: "string" },
        { name: "email", type: "string" },
        { name: "totalAmount", type: "number" },
        { name: "rating", type: "number" },
        { name: "createdAt", type: "number" },
      ],
    },
  ],
  needsBackend: false,
  primaryColor: "#087a63",
});

const fullstackSpec = appSpecSchema.parse({
  ...sampleSpec,
  needsBackend: true,
});

function createContext(spec = sampleSpec, overrides: Partial<AgentContext> = {}): AgentContext {
  const cache = new Map<string, unknown>();
  return {
    runId: "run-v3",
    userId: "user-v3",
    project: {
      id: "proj-v3",
      kind: "website",
      template: "web",
      slug: "shop-v3",
      spec,
      specApprovedAt: new Date(),
      attachments: null,
    } as schema.Project,
    input: { kind: "code", provider: "openai" },
    signal: new AbortController().signal,
    store: {
      step: async (key, _role, _input, action) => {
        if (cache.has(key)) return cache.get(key) as never;
        const result = await action();
        cache.set(key, result);
        return result;
      },
      evaluation: vi.fn(),
    },
    verify: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("AI Code Generation Engine v3", () => {
  it("salvages all completed files and detects truncatedPath from a cut-off JSON stream", () => {
    const truncated = `{"libraries":["lucide-react"],"files":[
      {"path":"src/components/Badge.tsx","content":"export function Badge({ text }: { text: string }) { return <span>{text}</span>; }"},
      {"path":"src/screens/Home.tsx","content":"export function Home() { return <div>خانه</div>; }"},
      {"path":"src/App.tsx","content":"import { Home } from \\"./screens/Home\\";\\nexport default function App() { return <Home`;

    const salvaged = salvageCompletedFilesFromTruncatedJson(truncated);
    expect(salvaged.libraries).toEqual(["lucide-react"]);
    expect(salvaged.files.map((f) => f.path)).toEqual([
      "src/components/Badge.tsx",
      "src/screens/Home.tsx",
    ]);
    expect(salvaged.truncatedPath).toBe("src/App.tsx");
  });

  it("normalizes alternative codeOutputSchema envelopes, file maps, and strips accidental markdown fences", () => {
    const wrapped = codeOutputSchema.parse({
      result: {
        files: {
          "src/App.tsx": "```tsx\nexport default function App() { return <main>سلام</main>; }\n```",
        },
        libraries: ["lucide-react"],
        notes: "ساخته شد",
      },
    });

    expect(wrapped.files).toHaveLength(1);
    expect(wrapped.files[0]!.path).toBe("src/App.tsx");
    expect(wrapped.files[0]!.content).toBe("export default function App() { return <main>سلام</main>; }");
    expect(wrapped.libraries).toEqual(["lucide-react"]);
  });

  it("auto-heals template helper aliases, missing React hooks, default<->named mismatches, case mismatches, bare src/ imports, and phantom CSS", () => {
    const locked = new Set(templateLockedPaths("web", "heal-v3", sampleSpec, []));
    const result = healAndVerifyProject({
      template: "web",
      slug: "heal-v3",
      spec: sampleSpec,
      aiFiles: [
        {
          path: "src/components/OrderCard.tsx",
          content: `export function OrderCard({ title, price }: { title: string; price: number }) {
  return <div>{title}: {price}</div>;
}`,
        },
        {
          path: "src/components/HeroBanner.tsx",
          content: `export default function HeroBanner({ label }: { label: string }) {
  return <header>{label}</header>;
}`,
        },
        {
          path: "src/App.tsx",
          content: `import "./App.css";
import { formatPrice, formatDate, toPersianDigits } from "./lib/fa";
import { getJSON, setJSON } from "src/lib/storage";
import OrderCard from "./components/ordercard";
import { HeroBanner } from "./components/HeroBanner";

export default function App() {
  const [count, setCount] = useState<number>(() => getJSON("c", 1));
  useEffect(() => {
    setJSON("c", count);
  }, [count]);
  return (
    <main>
      <HeroBanner label={toPersianDigits(count)} />
      <OrderCard title={formatDate(Date.now())} price={count * 1000} />
      <span>{formatPrice(count * 1000)}</span>
      <button type="button" onClick={() => setCount((c) => c + 1)}>افزایش</button>
    </main>
  );
}`,
        },
      ],
      libraries: [],
      lockedPaths: locked,
    });

    expect(result.verification.status, result.verification.log).toBe("passed");
    const appCode = result.aiFiles.find((f) => f.path === "src/App.tsx")!.content;
    expect(appCode).not.toContain('./App.css"');
    expect(appCode).toContain("formatToman as formatPrice");
    expect(appCode).toContain("formatJalali as formatDate");
    expect(appCode).toContain("toFaDigits as toPersianDigits");
    expect(appCode).toContain("loadJSON as getJSON");
    expect(appCode).toContain("saveJSON as setJSON");
    expect(appCode).toContain('import { useEffect, useState } from "react"');
    expect(appCode).toContain('import { OrderCard } from "./components/OrderCard"');
    expect(appCode).toContain('import HeroBanner from "./components/HeroBanner"');
  });

  it("catches local cross-file missing named exports, semantic TypeScript errors (TS2304/TS2339/TS2741), and truncation placeholders", () => {
    const locked = new Set(templateLockedPaths("web", "sem-err", sampleSpec, []));

    // 1. Missing named export from local file + available exports hint
    const badExport = healAndVerifyProject({
      template: "web",
      slug: "sem-err",
      spec: sampleSpec,
      aiFiles: [
        { path: "src/utils.ts", content: `export function calcTotal(a: number) { return a * 2; }` },
        {
          path: "src/App.tsx",
          content: `import { calcTotal, nonexistentFn } from "./utils";\nexport default function App() { return <div>{calcTotal(2)}{nonexistentFn()}</div>; }`,
        },
      ],
      libraries: [],
      lockedPaths: locked,
    });
    expect(badExport.verification.status).toBe("failed");
    expect(badExport.issues.some((i) => i.category === "imports" && i.message.includes("nonexistentFn") && i.fix.includes("calcTotal"))).toBe(true);

    // 2. Semantic TypeScript errors: wrong property name (TS2339) + missing required prop (TS2741)
    const badTypes = healAndVerifyProject({
      template: "web",
      slug: "sem-err",
      spec: sampleSpec,
      aiFiles: [
        {
          path: "src/components/Card.tsx",
          content: `export interface Item { id: string; title: string; }\nexport function Card({ item, requiredFlag }: { item: Item; requiredFlag: boolean }) { return <div>{item.title}{String(requiredFlag)}</div>; }`,
        },
        {
          path: "src/App.tsx",
          content: `import { Card, type Item } from "./components/Card";
export default function App() {
  const item: Item = { id: "1", title: "سفارش" };
  return <div>{item.nonExistentProp}<Card item={item} /></div>;
}`,
        },
      ],
      libraries: [],
      lockedPaths: locked,
    });
    expect(badTypes.verification.status).toBe("failed");
    expect(badTypes.issues.some((i) => i.message.includes("TS2339"))).toBe(true);
    expect(badTypes.issues.some((i) => i.message.includes("requiredFlag"))).toBe(true);

    // 3. Lazy truncation placeholder comment
    const stubbed = healAndVerifyProject({
      template: "web",
      slug: "sem-err",
      spec: sampleSpec,
      aiFiles: [
        {
          path: "src/App.tsx",
          content: `export default function App() {\n  // ... rest of component\n  return <div />;\n}`,
        },
      ],
      libraries: [],
      lockedPaths: locked,
    });
    expect(stubbed.verification.status).toBe("failed");
    expect(stubbed.issues.some((i) => i.message.includes("ناقص"))).toBe(true);
  });

  it("catches backend SQL queries referencing tables missing from db/schema.sql", () => {
    const locked = new Set(templateLockedPaths("web", "sql-check", fullstackSpec, []));
    const result = healAndVerifyProject({
      template: "web",
      slug: "sql-check",
      spec: fullstackSpec,
      aiFiles: [
        {
          path: "src/App.tsx",
          content: `import { apiFetch } from "./lib/api";\nexport default function App() { void apiFetch("/api/orders"); return <main>سفارش‌ها</main>; }`,
        },
        {
          path: "server/app.ts",
          content: `import { createApi } from "./base";\nimport { sql } from "./db";\nexport const app = createApi();\napp.get("/orders", async (c) => c.json(await sql\`SELECT id FROM ghost_orders\`));`,
        },
        {
          path: "db/schema.sql",
          content: `CREATE TABLE IF NOT EXISTS orders (id SERIAL PRIMARY KEY, title TEXT NOT NULL);`,
        },
      ],
      libraries: [],
      lockedPaths: locked,
    });

    expect(result.verification.status).toBe("failed");
    expect(result.issues.some((i) => i.category === "backend" && i.message.includes("ghost_orders"))).toBe(true);
  });

  it("verifies real in-memory esbuild bundling and enriches deterministic seed fields", async () => {
    const foundation = buildDeterministicFrontendFoundation(
      { kind: "website", slug: "shop-v3", template: "web" },
      sampleSpec,
    );
    const seedCode = foundation.files.find((f) => f.path === "src/data/seed.ts")!.content;
    expect(seedCode).toContain("0912345678");
    expect(seedCode).toContain("user1@example.com");
    expect(seedCode).toContain("4.9");

    const locked = new Set(templateLockedPaths("web", "shop-v3", sampleSpec, []));
    const verified = healAndVerifyProject({
      template: "web",
      slug: "shop-v3",
      spec: sampleSpec,
      aiFiles: [
        ...foundation.files,
        {
          path: "src/App.tsx",
          content: `import { Layout } from "./components/Layout";
import { INITIAL_ORDERS } from "./data/seed";
export default function App() {
  return <Layout><div>{INITIAL_ORDERS.length}</div></Layout>;
}`,
        },
      ],
      libraries: [],
      lockedPaths: locked,
    });
    expect(verified.verification.status).toBe("passed");
    const bundle = await verifyWebBundle({
      files: verified.rendered!.files,
      spec: sampleSpec,
      template: "web",
      slug: "shop-v3",
    });
    expect(bundle.check.status).toBe("passed");
    expect(bundle.issues).toHaveLength(0);

    const manifest = buildProjectSymbolManifest(verified.rendered!.files);
    expect(manifest["src/lib/fa.ts"]).toContain("formatToman");
    expect(manifest["src/data/seed.ts"]).toContain("INITIAL_ORDERS");

    const snippets = extractErrorSnippets(verified.aiFiles, [
      { severity: "blocking", category: "syntax", file: "src/App.tsx", line: 3, message: "Test error", fix: "Fix" },
    ]);
    expect(snippets).toHaveLength(1);
    expect(snippets[0]!.snippet).toContain(">    3 |");
  });

  it("recovers from frontend CompletionTruncatedError via partial file salvage + targeted continuation pass", async () => {
    const ctx = createContext(sampleSpec);
    const truncatedText = `{"libraries":[],"files":[
      {"path":"src/components/OrderList.tsx","content":"export function OrderList() { return <section>فهرست سفارش‌ها</section>; }"},
      {"path":"src/App.tsx","content":"import { OrderList } from \\"./components/OrderList\\";\\nexport default function App() { return <main><Order`;

    let callIndex = 0;
    model.mockImplementation(async (options) => {
      callIndex++;
      if (callIndex === 1) {
        throw new CompletionTruncatedError({
          text: truncatedText,
          model: "Gemini-2.5-Flash",
          inputTokens: 3000,
          outputTokens: 18000,
        });
      }
      // Second call must be the continuation pass knowing completedPaths + availableExports + truncatedPath
      const payload = JSON.parse(options.prompt);
      expect(payload.continuation.completedPaths).toEqual(["src/components/OrderList.tsx"]);
      expect(payload.continuation.truncatedPath).toBe("src/App.tsx");
      expect(payload.availableExports["src/components/OrderList.tsx"]).toContain("OrderList");

      return {
        data: options.schema.parse({
          files: [
            {
              path: "src/App.tsx",
              content: `import { OrderList } from "./components/OrderList";\nexport default function App() { return <main><OrderList /></main>; }`,
            },
          ],
          libraries: [],
          notes: "فایل اصلی پس از بازیابی تکمیل شد",
        }),
        model: "Gemini-2.5-Flash",
      };
    });

    const result = await runAgents(ctx);
    expect(callIndex).toBe(2);
    expect(result.code?.aiFiles.some((f) => f.path === "src/components/OrderList.tsx")).toBe(true);
    expect(result.code?.aiFiles.some((f) => f.path === "src/App.tsx")).toBe(true);
    expect(ctx.store.evaluation).toHaveBeenCalledWith(
      0,
      expect.objectContaining({
        verifierVersion: 3,
        verification: expect.objectContaining({
          status: "passed",
          checks: expect.arrayContaining([
            expect.objectContaining({ name: "bundle-check", status: "passed" }),
          ]),
        }),
      }),
      true,
    );
  });

  it("supplies errorSnippets and availableExports to the surgical debugger and blocks edit wipeout stubs", async () => {
    const bigAppContent = [
      `import { useState } from "react";`,
      `export default function App() {`,
      `  const [count, setCount] = useState(0);`,
      ...Array.from({ length: 65 }, (_, i) => `  const line${i} = ${i};`),
      `  return <main>{count + line0}</main>;`,
      `}`,
    ].join("\n");

    const ctx = createContext(sampleSpec, {
      input: { kind: "edit", provider: "openai", instruction: "یک عنوان اضافه کن" },
      existing: { aiFiles: [{ path: "src/App.tsx", content: bigAppContent }], libraries: [] },
    });

    model.mockResolvedValueOnce({
      data: {
        files: [
          {
            path: "src/App.tsx",
            content: `export default function App() {\n  // ... rest of component\n  return <main>جدید</main>;\n}`,
          },
        ],
        libraries: [],
        notes: "تغییر ناقص",
      },
      model: "model-frontend",
    });

    const result = await runAgents(ctx);
    // Anti-wipeout guard preserved the working 69-line App.tsx instead of replacing it with the 4-line stub!
    expect(result.code?.aiFiles.find((f) => f.path === "src/App.tsx")?.content).toBe(bigAppContent);
    expect(result.code?.warnings.some((w) => w.includes("بازنویسی ناقص"))).toBe(true);
  });

  it("allocates sufficient output tokens for reasoning models on the architecture stage", () => {
    expect(ARCHITECTURE_MAX_OUTPUT_TOKENS).toBeGreaterThanOrEqual(10000);
  });
});
