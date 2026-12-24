import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildLivePreviewHtml } from "@/lib/preview/bundle";
import { appSpecSchema } from "@/lib/spec";
import { renderProject } from "@/lib/templates";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  project: vi.fn(),
  generation: vi.fn(),
}));

vi.mock("@/lib/session", () => ({ requireApiUser: mocks.user }));
vi.mock("@/lib/projects", () => ({
  getOwnedProject: mocks.project,
  currentGeneration: mocks.generation,
}));

import { GET as livePreviewRoute } from "../src/app/api/projects/[id]/live-preview/route";

const spec = appSpecSchema.parse({
  appName: "کافه سپید",
  summary: "منوی دیجیتال و سفارش‌گیری کافه",
  language: "fa",
  screens: [{ name: "منو", purpose: "نمایش نوشیدنی‌ها" }],
  features: ["سبد خرید", "قیمت تومانی"],
  primaryColor: "#087a63",
  needsBackend: false,
});

const rendered = renderProject({
  template: "web",
  slug: "sepid-cafe",
  spec,
  requestedLibraries: ["lucide-react", "react-router-dom", "zustand"],
  aiFiles: [
    {
      path: "src/store.ts",
      content: `import { create } from "zustand";
export const useCart = create<{ count: number; add: () => void }>((set) => ({
  count: 1,
  add: () => set((s) => ({ count: s.count + 1 })),
}));`,
    },
    {
      path: "src/App.tsx",
      content: `import { HashRouter, Routes, Route, Link } from "react-router-dom";
import { ShoppingCart, Coffee } from "lucide-react";
import { formatToman } from "./lib/fa";
import { useCart } from "./store";

function Home() {
  const { count, add } = useCart();
  const closingTagTest = "</script><script>alert(1)</script>";
  return (
    <main className="min-h-screen bg-slate-50 p-4 text-slate-900" data-test={closingTagTest}>
      <header className="flex items-center justify-between rounded-2xl bg-primary p-4 text-white">
        <h1 className="text-lg font-bold">کافه سپید</h1>
        <button type="button" onClick={add} className="inline-flex items-center gap-1 rounded-xl bg-white/20 px-3 py-1.5">
          <ShoppingCart size={16} />
          <span>{count}</span>
        </button>
      </header>
      <div className="mt-4 rounded-xl bg-white p-4 shadow-sm">
        <Coffee size={18} />
        <p>{formatToman(145000)}</p>
        <Link to="/about">درباره ما</Link>
      </div>
    </main>
  );
}

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/about" element={<div>درباره کافه سپید</div>} />
      </Routes>
    </HashRouter>
  );
}`,
    },
  ],
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("in-memory sandboxed live preview compiler", () => {
  it("bundles a multi-file Persian React + Tailwind v4 app into a zero-CDN CSP-locked HTML document", async () => {
    const result = await buildLivePreviewHtml({
      files: rendered.files,
      spec,
      template: "web",
      slug: "sepid-cafe",
    });

    expect(result.ok).toBe(true);
    expect(result.html).toBeDefined();
    expect(result.bundledBytes).toBeGreaterThan(20_000);
    const html = result.html!;
    expect(html).toContain('lang="fa" dir="rtl"');
    expect(html).toContain("default-src 'none'");
    expect(html).toContain("#087a63");
    expect(html).toContain(".bg-primary");
    expect(html).toContain("localStorage");
    expect(html).toContain("کافه سپید");
    // No unescaped </script> inside the script body (only the single real closing </script> tag at the end)
    expect(html.match(/<\/script>/gi)).toHaveLength(1);
    // Zero external CDN links
    expect(html).not.toMatch(/https?:\/\/(unpkg|cdn\.jsdelivr|esm\.sh|cdn\.tailwindcss)/i);
  });

  it("declines Expo native projects cleanly with reason=native-expo", async () => {
    const result = await buildLivePreviewHtml({
      files: [{ path: "App.tsx", content: "export default function App() { return null; }" }],
      spec,
      template: "expo",
      slug: "native-app",
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("native-expo");
  });

  it("blocks arbitrary host filesystem traversal or disallowed Node imports", async () => {
    const traversal = await buildLivePreviewHtml({
      files: [
        {
          path: "src/App.tsx",
          content: `import pkg from "../../../../package.json";\nexport default function App() { return <pre>{JSON.stringify(pkg)}</pre>; }`,
        },
      ],
      spec,
      template: "web",
      slug: "evil",
    });
    expect(traversal.ok).toBe(false);
    expect(traversal.reason).toBe("compile-error");

    const nodeFs = await buildLivePreviewHtml({
      files: [
        {
          path: "src/App.tsx",
          content: `import fs from "node:fs";\nexport default function App() { return <div>{String(fs)}</div>; }`,
        },
      ],
      spec,
      template: "web",
      slug: "evil-fs",
    });
    expect(nodeFs.ok).toBe(false);
    expect(nodeFs.reason).toBe("compile-error");
  });

  it("serves compiled preview via authenticated GET /api/projects/[id]/live-preview with private no-store headers", async () => {
    mocks.user.mockResolvedValue({ id: "user-1" });
    mocks.project.mockResolvedValue({
      id: "proj-1",
      slug: "sepid-cafe",
      template: "web",
      spec,
    });
    mocks.generation.mockResolvedValue({
      id: "gen-42",
      files: rendered.files,
    });

    const res = await livePreviewRoute(new Request("http://localhost/api/projects/proj-1/live-preview"), {
      params: Promise.resolve({ id: "proj-1" }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const json = (await res.json()) as { ok: boolean; generationId: string; html: string };
    expect(json.ok).toBe(true);
    expect(json.generationId).toBe("gen-42");
    expect(json.html).toContain("کافه سپید");
  });

  it("exports lucide-react icons as real ESM named exports so React never throws error #130 (undefined element type)", async () => {
    const result = await buildLivePreviewHtml({
      files: [
        {
          path: "src/App.tsx",
          content: `import { ShoppingBag, Coffee, NonStandardCustomIcon as CustomGlyph } from "lucide-react";
export default function App() {
  if (typeof ShoppingBag !== "function" || typeof Coffee !== "function" || typeof CustomGlyph !== "function") {
    throw new Error("ICON_UNDEFINED");
  }
  return (
    <div>
      <ShoppingBag size={18} />
      <Coffee size={18} />
      <CustomGlyph size={18} />
    </div>
  );
}`,
        },
      ],
      spec,
      template: "web",
      slug: "icon-check",
    });

    expect(result.ok).toBe(true);
    const html = result.html!;
    // Must emit direct ESM icon bindings, NOT CommonJS `exports = new Proxy(...)` which breaks esbuild __toESM!
    expect(html).not.toMatch(/\.exports\s*=\s*new Proxy/);
    // All 3 icons (built-in ShoppingBag, custom Coffee, aliased NonStandardCustomIcon) must be statically generated
    expect(html).toContain('"ShoppingBag"');
    expect(html).toContain('"Coffee"');
    expect(html).toContain('"NonStandardCustomIcon"');
  });

  it("bundles Phaser 3 games using this.add.graphics(), fillRect, strokeCircle and game.scene.scenes[0]", async () => {
    const result = await buildLivePreviewHtml({
      files: [
        {
          path: "src/App.tsx",
          content: `import { useEffect, useRef } from "react";
import Phaser from "phaser";
export default function App() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const g = new Phaser.Game({
      type: Phaser.AUTO,
      width: 600,
      height: 400,
      parent: ref.current,
      scene: {
        create() {
          const graphics = this.add.graphics();
          graphics.lineStyle(3, 0x2a3447).fillStyle(0x171f2e).fillRect(10, 10, 100, 100).strokeRect(10, 10, 100, 100);
          graphics.fillCircle(50, 50, 20).strokeCircle(50, 50, 20);
          this.add.text(50, 50, "ش", { fontSize: "14px", color: "#fff" }).setOrigin(0.5);
        },
      },
    });
    g.scene.scenes[0]?.scene.restart();
    return () => g.destroy(true);
  }, []);
  return <div ref={ref} />;
}`,
        },
      ],
      spec,
      template: "web",
      slug: "phaser-graphics-check",
    });

    expect(result.ok).toBe(true);
    const html = result.html!;
    expect(html).toContain("lineStyle");
    expect(html).toContain("fillRoundedRect");
    expect(html).toContain("strokeCircle");
  });
});
