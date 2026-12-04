import { beforeEach, describe, expect, it, vi } from "vitest";
import { runAgents } from "@/lib/agents/orchestrator";
import type { schema } from "@/lib/db";
import { computeProjectDiff } from "@/lib/diff";
import {
  buildTargetElementContract,
  parsePreviewEditTarget,
  previewEditTargetSchema,
} from "@/lib/edit-target";
import { buildLivePreviewHtml } from "@/lib/preview/bundle";
import { appSpecSchema } from "@/lib/spec";
import type { TaskStore } from "@/lib/workflows/queue";

const mocks = vi.hoisted(() => ({
  generateStructured: vi.fn(),
}));

vi.mock("@/lib/ai", () => ({ generateStructured: mocks.generateStructured }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Click-to-Edit & Diff Summary (P2-2)", () => {
  it("computes accurate file-level and line-level unified diffs with source priority ordering", () => {
    const before = [
      { path: "package.json", content: '{\n  "name": "demo"\n}\n' },
      { path: "src/App.tsx", content: "export default function App() {\n  const title = 'قدیمی';\n  return <h1>{title}</h1>;\n}\n" },
      { path: "src/old.ts", content: "export const legacy = true;\n" },
    ];
    const after = [
      { path: "package.json", content: '{\n  "name": "demo"\n}\n' },
      {
        path: "src/App.tsx",
        content:
          "export default function App() {\n  const title = 'جدید و حرفه‌ای';\n  const subtitle = 'نسخه به‌روز';\n  return <div><h1>{title}</h1><p>{subtitle}</p></div>;\n}\n",
      },
      { path: "src/components/Badge.tsx", content: "export function Badge() {\n  return <span>ویژه</span>;\n}\n" },
    ];

    const diff = computeProjectDiff(before, after);

    expect(diff.summary).toEqual({
      totalChangedFiles: 3,
      addedFiles: 1,
      modifiedFiles: 1,
      removedFiles: 1,
      unchangedFiles: 1,
      totalAdditions: 6,
      totalDeletions: 3,
    });

    // src/App.tsx must be prioritized first
    expect(diff.files.map((f) => `${f.status}:${f.path}`)).toEqual([
      "modified:src/App.tsx",
      "added:src/components/Badge.tsx",
      "removed:src/old.ts",
    ]);

    const appDiff = diff.files[0]!;
    expect(appDiff.additions).toBe(3);
    expect(appDiff.deletions).toBe(2);
    expect(appDiff.hunks).toHaveLength(1);
    expect(appDiff.hunks[0]!.lines.some((l) => l.type === "del" && l.content.includes("قدیمی"))).toBe(true);
    expect(appDiff.hunks[0]!.lines.some((l) => l.type === "add" && l.content.includes("جدید و حرفه‌ای"))).toBe(true);
  });

  it("caps huge file diffs cleanly with truncated flag", () => {
    const big = Array.from({ length: 400 }, (_, i) => `export const line_${i} = ${i};`).join("\n");
    const diff = computeProjectDiff([], [{ path: "src/large.ts", content: big }], { maxHunkLines: 50 });

    expect(diff.summary.addedFiles).toBe(1);
    expect(diff.summary.totalAdditions).toBe(400);
    expect(diff.files[0]!.truncated).toBe(true);
    expect(diff.files[0]!.hunks[0]!.lines).toHaveLength(50);
  });

  it("validates, sanitizes, and formats Click-to-Edit element targets safely", () => {
    const parsed = parsePreviewEditTarget({
      tag: "BUTTON!!",
      label: "   دکمه «ثبت سفارش»   ",
      text: "ثبت   سفارش\nفوری",
      selector: "main > section > button:nth-of-type(2)",
      sectionHint: "بخش سبد خرید",
      classes: "bg-primary text-white rounded-xl",
    });

    expect(parsed).toEqual({
      tag: "button",
      label: "دکمه «ثبت سفارش»",
      text: "ثبت سفارش فوری",
      selector: "main > section > button:nth-of-type(2)",
      sectionHint: "بخش سبد خرید",
      classes: "bg-primary text-white rounded-xl",
    });

    expect(parsePreviewEditTarget({ tag: "", label: "" })).toBeNull();
    expect(previewEditTargetSchema.safeParse(null).success).toBe(false);

    const contract = buildTargetElementContract(parsed!);
    expect(contract.guidance).toContain("CLICK-TO-EDIT MODE");
    expect(contract.selectedElement.label).toBe("دکمه «ثبت سفارش»");
    expect(contract.selectedElement.visibleText).toBe("ثبت سفارش فوری");
  });

  it("injects the dormant Click-to-Edit inspector into live preview HTML while preserving strict CSP", async () => {
    const spec = appSpecSchema.parse({
      appName: "کافه تست",
      summary: "اپ تست برای بررسی ابزار انتخاب نقطه‌ای روی پیش‌نمایش زنده.",
      language: "fa",
      primaryColor: "#4f46e5",
      screens: [{ name: "خانه", purpose: "صفحه اصلی", elements: ["دکمه سفارش"] }],
      features: ["ثبت سفارش"],
    });

    const preview = await buildLivePreviewHtml({
      template: "web",
      slug: "cafe-test",
      spec,
      files: [
        {
          path: "src/App.tsx",
          content: `export default function App() { return <main><button>ثبت سفارش</button></main>; }`,
        },
      ],
    });

    expect(preview.ok).toBe(true);
    expect(preview.html).toContain("idea2app-preview-select-mode");
    expect(preview.html).toContain("idea2app-preview-element-selected");
    expect(preview.html).toContain("default-src 'none'");
    expect(preview.html!.match(/<\/script>/gi)).toHaveLength(1);
  });

  it("forwards targetElement context into orchestrator frontend agent during Click-to-Edit runs", async () => {
    const spec = appSpecSchema.parse({
      appName: "فروشگاه نمونه",
      summary: "فروشگاه ساده با دکمه خرید و لیست محصولات برای آزمایش ویرایش نقطه‌ای.",
      language: "fa",
      primaryColor: "#087a63",
      screens: [{ name: "ویترین", purpose: "نمایش محصولات", elements: ["دکمه خرید"] }],
      features: ["خرید محصول"],
    });

    const existingApp = `export default function App() {
  return (
    <main className="p-6">
      <h1 className="text-xl font-bold">فروشگاه نمونه</h1>
      <button className="rounded bg-primary px-4 py-2 text-white">ثبت سفارش</button>
    </main>
  );
}`;
    const updatedApp = existingApp.replace("ثبت سفارش", "تکمیل خرید و پرداخت");

    mocks.generateStructured.mockImplementationOnce(async (args: { prompt: string }) => {
      const payload = JSON.parse(args.prompt) as {
        targetElement?: { selectedElement: { tag: string; label: string; visibleText?: string }; guidance: string };
        instruction?: string;
      };
      expect(payload.targetElement?.selectedElement.tag).toBe("button");
      expect(payload.targetElement?.selectedElement.label).toBe("دکمه «ثبت سفارش»");
      expect(payload.targetElement?.guidance).toContain("CLICK-TO-EDIT MODE");
      return {
        model: "gpt-test-edit",
        data: {
          files: [{ path: "src/App.tsx", content: updatedApp }],
          libraries: [],
          notes: "متن دکمهٔ انتخاب‌شده به «تکمیل خرید و پرداخت» تغییر یافت.",
        },
      };
    });

    const store: TaskStore = {
      async step(_key, _role, _input, fn) {
        return fn();
      },
      async evaluation() {},
    };

    const result = await runAgents({
      runId: "run-click-edit-1",
      userId: "user-1",
      project: {
        id: "proj-click-edit-1",
        slug: "shop-sample",
        kind: "website",
        template: "web",
        needsCloud: false,
        spec,
        specApprovedAt: new Date(),
        attachments: null,
      } as unknown as schema.Project,
      existing: {
        aiFiles: [{ path: "src/App.tsx", content: existingApp }],
        libraries: [],
      },
      input: {
        kind: "edit",
        provider: "openai",
        instruction: "متن این دکمه را به تکمیل خرید و پرداخت تغییر بده",
        editTarget: {
          tag: "button",
          label: "دکمه «ثبت سفارش»",
          text: "ثبت سفارش",
          selector: "main > button",
          sectionHint: "محتوای اصلی",
          classes: "rounded bg-primary px-4 py-2 text-white",
        },
      },
      store,
      signal: new AbortController().signal,
      verify: async () => ({ status: "passed", checks: [], log: "", screenshots: [] }),
    });

    expect(mocks.generateStructured).toHaveBeenCalledTimes(1);
    expect(result.code?.aiFiles.find((f) => f.path === "src/App.tsx")?.content).toContain("تکمیل خرید و پرداخت");
  });
});
