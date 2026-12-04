import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveRemixBase, runAgents } from "@/lib/agents/orchestrator";
import type { schema } from "@/lib/db";
import { appSpecSchema } from "@/lib/spec";
import {
  buildStarterKitPreview,
  buildStarterKitSpec,
  getStarterKit,
  renderStarterKitProject,
  STARTER_KIT_CATALOG,
  STARTER_KIT_IDS,
  STARTER_KITS,
} from "@/lib/starter-kits";
import type { TaskStore } from "@/lib/workflows/queue";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  generateStructured: vi.fn(),
}));

vi.mock("@/lib/session", () => ({ requireApiUser: mocks.user }));
vi.mock("@/lib/ai", () => ({ generateStructured: mocks.generateStructured }));

import { GET as starterKitPreviewRoute } from "../src/app/api/starter-kits/[id]/preview/route";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Real Starter Kits Library (P2-1)", () => {
  it("keeps client catalog metadata and server starter kit definitions 100% in sync", () => {
    expect(STARTER_KITS).toHaveLength(6);
    expect(STARTER_KIT_CATALOG).toHaveLength(STARTER_KITS.length);
    expect(STARTER_KITS.map((k) => k.id)).toEqual([...STARTER_KIT_IDS]);
    expect(STARTER_KIT_CATALOG.map((k) => k.id)).toEqual([...STARTER_KIT_IDS]);

    for (const kit of STARTER_KITS) {
      const parsedSpec = appSpecSchema.parse(kit.spec);
      expect(parsedSpec.starterKitId).toBe(kit.id);
      expect(parsedSpec.language).toBe("fa");
      expect(kit.files.some((f) => f.path === "src/App.tsx")).toBe(true);
    }
  });

  it("compiles and passes verifier.ts (TypeScript AST, imports, packages, security) for ALL 6 starter kits", () => {
    for (const kit of STARTER_KITS) {
      const result = renderStarterKitProject(kit, { slug: `kit-${kit.id}` });
      expect(result.verification.status, `kit ${kit.id}: ${result.verification.log}`).toBe("passed");
      expect(result.issues.filter((i) => i.severity === "blocking"), `blocking issues in ${kit.id}`).toEqual([]);
      expect(result.rendered, `rendered output for ${kit.id}`).toBeDefined();
      expect(result.rendered!.unresolvedImports, `unresolved imports in ${kit.id}`).toEqual([]);
      expect(result.rendered!.warnings, `warnings in ${kit.id}`).toEqual([]);
      expect(result.aiFiles.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("bundles ALL 6 starter kits cleanly into zero-CDN sandboxed live preview HTML", async () => {
    for (const kit of STARTER_KITS) {
      const preview = await buildStarterKitPreview(kit.id);
      expect(preview.ok, `live preview failed for ${kit.id}: ${preview.error ?? preview.reason}`).toBe(true);
      expect(preview.html).toBeDefined();
      expect(preview.html!).toContain('lang="fa" dir="rtl"');
      expect(preview.html!).toContain("default-src 'none'");
      expect(preview.html!).toContain(kit.spec.primaryColor);
      expect(preview.html!.match(/<\/script>/gi)).toHaveLength(1);
    }
  });

  it("customizes Starter Kit spec and source brand name safely", () => {
    const shop = getStarterKit("toman-shop")!;
    const spec = buildStarterKitSpec(shop, {
      appName: "فروشگاه قهوه باران",
      customIdea: "فروشگاه آنلاین تخصصی دانه قهوه و تجهیزات دم‌آوری با ارسال رایگان",
      primaryColor: "#c2410c",
    });

    expect(spec.appName).toBe("فروشگاه قهوه باران");
    expect(spec.summary).toContain("دانه قهوه");
    expect(spec.primaryColor).toBe("#c2410c");
    expect(spec.starterKitId).toBe("toman-shop");

    const rendered = renderStarterKitProject(shop, { slug: "baran-coffee", spec });
    expect(rendered.verification.status).toBe("passed");
    const dataFile = rendered.aiFiles.find((f) => f.path === "src/data.ts");
    expect(dataFile?.content).toContain("فروشگاه قهوه باران");
  });

  it("resolves Remix Mode in orchestrator and lets AI surgically personalize only changed starter kit files", async () => {
    const kit = getStarterKit("cafe-menu")!;
    const spec = buildStarterKitSpec(kit, { appName: "کافه آفتاب" });

    // 1. Direct helper verification
    const seeded = resolveRemixBase("web", spec);
    expect(seeded).not.toBeNull();
    expect(seeded!.seededFromKit).toBe(true);
    expect(seeded!.aiFiles.some((f) => f.path === "src/App.tsx")).toBe(true);
    expect(seeded!.libraries).toContain("lucide-react");
    expect(resolveRemixBase("expo", spec)).toBeNull();

    // 2. Full orchestrator runAgents in Remix Mode: AI returns ONLY customized src/data.ts
    //    and orchestrator preserves the verified src/App.tsx from the starter kit.
    const originalData = kit.files.find((f) => f.path === "src/data.ts")!.content;
    const personalizedData = originalData.replace("کافه رستوران دارچین", "کافه آفتاب شیراز");

    mocks.generateStructured.mockImplementationOnce(async (args: { prompt: string }) => {
      const payload = JSON.parse(args.prompt) as {
        remix?: { starterKitId: string; strategy: string };
        existingFiles?: { path: string }[];
      };
      expect(payload.remix?.starterKitId).toBe("cafe-menu");
      expect(payload.remix?.strategy).toContain("REMIX MODE");
      expect(payload.existingFiles?.some((f) => f.path === "src/App.tsx")).toBe(true);
      return {
        model: "gpt-test-remix",
        data: {
          files: [{ path: "src/data.ts", content: personalizedData }],
          libraries: ["lucide-react"],
          notes: "نام برند و منوی کافه آفتاب شخصی‌سازی شد.",
        },
      };
    });

    const evaluations: boolean[] = [];
    const store: TaskStore = {
      async step(_key, _role, _input, fn) {
        return fn();
      },
      async evaluation(_round, _payload, passed) {
        evaluations.push(passed);
      },
    };

    const result = await runAgents({
      runId: "run-remix-1",
      userId: "user-1",
      project: {
        id: "proj-remix-1",
        slug: "aftab-cafe",
        kind: "website",
        template: "web",
        needsCloud: false,
        spec,
        specApprovedAt: new Date(),
        attachments: null,
      } as unknown as schema.Project,
      input: { kind: "code", provider: "openai", instruction: "نام کافه را به کافه آفتاب شیراز تغییر بده" },
      store,
      signal: new AbortController().signal,
      verify: async () => ({ status: "passed", checks: [], log: "", screenshots: [] }),
    });

    expect(mocks.generateStructured).toHaveBeenCalledTimes(1);
    expect(evaluations).toEqual([true]);
    expect(result.code).toBeDefined();
    expect(result.code!.aiFiles.some((f) => f.path === "src/App.tsx")).toBe(true);
    expect(result.code!.aiFiles.find((f) => f.path === "src/data.ts")?.content).toContain("کافه آفتاب شیراز");
  });

  it("serves authenticated GET /api/starter-kits/[id]/preview and returns 404 for unknown kit IDs", async () => {
    mocks.user.mockResolvedValue({ id: "user-1" });

    const okRes = await starterKitPreviewRoute(new Request("http://localhost/api/starter-kits/sales-crm/preview"), {
      params: Promise.resolve({ id: "sales-crm" }),
    });
    expect(okRes.status).toBe(200);
    const body = (await okRes.json()) as { ok: boolean; id: string; html: string };
    expect(body.ok).toBe(true);
    expect(body.id).toBe("sales-crm");
    expect(body.html).toContain("پنل CRM");

    const notFoundRes = await starterKitPreviewRoute(
      new Request("http://localhost/api/starter-kits/non-existent/preview"),
      { params: Promise.resolve({ id: "non-existent" }) },
    );
    expect(notFoundRes.status).toBe(404);
  });
});
