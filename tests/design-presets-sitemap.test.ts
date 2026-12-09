import { approvedDesignJourneys } from "@/lib/design-flow";
import { describe, expect, it } from "vitest";
import { buildSpecBlueprint } from "@/lib/agents/orchestrator";
import type { schema } from "@/lib/db";
import {
  DEFAULT_DESIGN_STYLE,
  DESIGN_STYLE_IDS,
  DESIGN_STYLE_PRESETS,
  resolveDesignPreset,
  resolveDesignTokens,
} from "@/lib/design-presets";
import { buildSitemapGraph } from "@/lib/sitemap";
import { appSpecSchema } from "@/lib/spec";
import { renderProject } from "@/lib/templates";

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

describe("Design Style Presets (P1-4)", () => {
  it("defines all 5 curated presets with valid hex color palettes and safe fallbacks", () => {
    expect(DESIGN_STYLE_PRESETS).toHaveLength(5);
    expect(DESIGN_STYLE_PRESETS.map((p) => p.id)).toEqual([...DESIGN_STYLE_IDS]);

    for (const preset of DESIGN_STYLE_PRESETS) {
      expect(preset.recommendedPrimary).toMatch(HEX_COLOR_RE);
      expect(preset.palette.surface).toMatch(HEX_COLOR_RE);
      expect(preset.palette.mutedSurface).toMatch(HEX_COLOR_RE);
      expect(preset.palette.card).toMatch(HEX_COLOR_RE);
      expect(preset.palette.border).toMatch(HEX_COLOR_RE);
      expect(preset.palette.text).toMatch(HEX_COLOR_RE);
      expect(preset.palette.mutedText).toMatch(HEX_COLOR_RE);
      expect(preset.palette.accent).toMatch(HEX_COLOR_RE);
      expect(preset.promptGuidance.length).toBeGreaterThan(20);
    }

    expect(resolveDesignPreset("luxury-dark-gold").palette.mode).toBe("dark");
    expect(resolveDesignPreset("unknown-preset").id).toBe(DEFAULT_DESIGN_STYLE);
    expect(resolveDesignPreset(undefined).id).toBe(DEFAULT_DESIGN_STYLE);

    // Custom primaryColor overrides preset default while preserving the preset's dark/light surface tokens
    const tokens = resolveDesignTokens("luxury-dark-gold", "#e11d48");
    expect(tokens.preset.id).toBe("luxury-dark-gold");
    expect(tokens.palette.primary).toBe("#e11d48");
    expect(tokens.palette.surface).toBe("#0b0f17");
    expect(tokens.palette.mode).toBe("dark");
  });

  it("keeps appSpecSchema backward-compatible and safely normalizes unknown LLM designStyle values", () => {
    const legacy = appSpecSchema.parse({
      appName: "فروشگاه ساده",
      summary: "یک فروشگاه آزمایشی",
      screens: [{ name: "خانه", purpose: "نمای اصلی" }],
      features: ["ثبت سفارش"],
    });
    expect(legacy.designStyle).toBe("minimal-clean");

    const unknownFromAi = appSpecSchema.parse({
      appName: "کافه دنج",
      summary: "منوی دیجیتال کافه",
      screens: [{ name: "منو", purpose: "نمایش نوشیدنی‌ها" }],
      features: ["سبد سفارش"],
      designStyle: "cyberpunk-neon-nonexistent",
    });
    expect(unknownFromAi.designStyle).toBe("minimal-clean");

    const warm = appSpecSchema.parse({
      appName: "کافه دنج",
      summary: "منوی دیجیتال کافه",
      screens: [{ name: "منو", purpose: "نمایش نوشیدنی‌ها" }],
      features: ["سبد سفارش"],
      designStyle: "warm-friendly",
      primaryColor: "#c2410c",
    });
    expect(warm.designStyle).toBe("warm-friendly");
  });

  it("transfers selected style tokens and sitemap directly into buildSpecBlueprint and generated templates", () => {
    const spec = appSpecSchema.parse({
      appName: "گالری طلای زرین",
      summary: "ویترین آنلاین جواهرات لوکس و رزرو مشاوره خرید حضوری",
      language: "fa",
      designStyle: "luxury-dark-gold",
      primaryColor: "#d4a017",
      screens: [
        { name: "صفحه اصلی", purpose: "معرفی کالکشن‌های ویژه", elements: ["بنر کالکشن", "دکمه مشاهده فروشگاه"] },
        { name: "فروشگاه جواهرات", purpose: "فیلتر و مشاهده قیمت تومانی", elements: ["کارت محصول", "افزودن به سبد خرید"] },
        { name: "سبد خرید و سفارش", purpose: "تکمیل سفارش و ارسال", elements: ["خلاصه فاکتور"] },
      ],
      features: ["مشاهده کالکشن", "سبد خرید تومانی"],
      userFlows: ["صفحه اصلی ← فروشگاه جواهرات ← سبد خرید و سفارش"],
    });

    const bp = buildSpecBlueprint(
      { kind: "website", template: "web", attachments: null } as schema.Project,
      spec,
    );

    expect(bp.designSystem.stylePreset.id).toBe("luxury-dark-gold");
    expect(bp.designSystem.stylePreset.mode).toBe("dark");
    expect(bp.designSystem.palette).toMatchObject({
      primary: "#d4a017",
      surface: "#0b0f17",
      card: "#171f2e",
      text: "#f8fafc",
      mode: "dark",
    });
    expect(bp.designSystem.layoutRules.some((rule) => rule.includes("Luxury Dark & Gold"))).toBe(true);
    expect(bp.sitemap.nodes).toHaveLength(3);
    expect(bp.sitemap.edges.some((e) => e.kind === "flow")).toBe(true);

    // Web template injects full preset CSS variables into src/index.css
    const webRendered = renderProject({
      template: "web",
      slug: "zarrin-gold",
      spec,
      aiFiles: [{ path: "src/App.tsx", content: "export default function App() { return null; }" }],
      requestedLibraries: [],
    });
    const indexCss = webRendered.files.find((f) => f.path === "src/index.css")?.content ?? "";
    expect(indexCss).toContain("--color-primary: #d4a017;");
    expect(indexCss).toContain("--color-surface: #0b0f17;");
    expect(indexCss).toContain("--color-card: #171f2e;");
    expect(indexCss).toContain("background-color: var(--color-surface);");

    // Expo template injects preset metadata + palette into src/theme.ts
    const expoRendered = renderProject({
      template: "expo",
      slug: "zarrin-gold",
      spec,
      aiFiles: [{ path: "App.tsx", content: "export default function App() { return null; }" }],
      requestedLibraries: [],
    });
    const themeTs = expoRendered.files.find((f) => f.path === "src/theme.ts")?.content ?? "";
    expect(themeTs).toContain('stylePreset: "luxury-dark-gold"');
    expect(themeTs).toContain('mode: "dark"');
    expect(themeTs).toContain('"#0b0f17"');
  });
});

describe("Sitemap Preview Graph Builder (P1-4)", () => {
  it("builds unique semantic routes, detects cross-screen user flows, and connects all secondary screens", () => {
    const spec = appSpecSchema.parse({
      appName: "کلینیک مهر",
      summary: "سامانه نوبت‌دهی و پیگیری پرونده بیماران",
      screens: [
        { name: "داشبورد اصلی", purpose: "خلاصه نوبت‌های امروز", elements: ["دکمه رزرو نوبت جدید"] },
        { name: "رزرو نوبت", purpose: "انتخاب پزشک و تاریخ شمسی", elements: ["تقویم", "تأیید و پرداخت"] },
        { name: "خدمات و تعرفه‌ها", purpose: "فهرست خدمات درمانی", elements: ["جست‌وجو"] },
        { name: "گزارش‌های مالی", purpose: "نمودار درآمد ماهانه", elements: ["نمودار"] },
        { name: "تنظیمات کلینیک", purpose: "ساعات کاری و مدیریت", elements: ["فرم ساعات کاری"] },
        { name: "تماس و پشتیبانی", purpose: "راه‌های ارتباطی", elements: ["شماره تماس"] },
      ],
      features: ["رزرو نوبت آنلاین", "گزارش‌گیری"],
      userFlows: ["داشبورد اصلی ← رزرو نوبت ← گزارش‌های مالی"],
    });

    const webGraph = buildSitemapGraph(spec, "website");
    expect(webGraph.navigationPattern).toContain("هدر");
    expect(webGraph.entryNodeId).toBe("screen-0");
    expect(webGraph.nodes).toHaveLength(6);

    // Every node has a unique route, with entry at "/"
    const routes = webGraph.nodes.map((n) => n.route);
    expect(routes[0]).toBe("/");
    expect(new Set(routes).size).toBe(routes.length);
    expect(routes).toContain("/booking");
    expect(routes).toContain("/reports");
    expect(routes).toContain("/settings");
    expect(routes).toContain("/contact");

    // Secondary screens are classified and always have an incoming connection (no orphans)
    const secondary = webGraph.nodes.filter((n) => n.tier === "secondary");
    expect(secondary.length).toBeGreaterThanOrEqual(2);
    const incomingTargets = new Set(webGraph.edges.map((e) => e.to));
    for (const node of secondary) {
      expect(incomingTargets.has(node.id)).toBe(true);
    }

    // Flow transitions from userFlows are captured
    expect(
      webGraph.edges.some((e) => e.from === "screen-0" && e.to === "screen-1"),
    ).toBe(true);
    expect(
      webGraph.edges.some((e) => e.from === "screen-1" && e.to === "screen-3" && e.kind === "flow"),
    ).toBe(true);

    // Mobile app navigation pattern switches cleanly to Bottom Tabs
    const appGraph = buildSitemapGraph(spec, "app");
    expect(appGraph.navigationPattern).toContain("تب پایین");
  });
});

it("uses the reviewed route and exact button labels for both the blueprint and browser journey", () => {
  const value = {
    appName: "کلینیک",
    summary: "رزرو نوبت",
    features: ["رزرو نوبت"],
    screens: [
      { name: "خانه", purpose: "معرفی" },
      { name: "زمان", purpose: "انتخاب" },
      { name: "پزشک", purpose: "معرفی پزشکان" },
    ],
    designFlow: {
      revision: "77c642e4-7a87-44b7-983b-fb07ca2a2057",
      screens: ["خانه", "پزشک", "زمان"],
      buttons: ["انتخاب پزشک", "انتخاب وقت"],
    },
  };
  const reviewed = appSpecSchema.parse(value);
  expect(buildSpecBlueprint({ kind: "website", template: "web" } as Parameters<typeof buildSpecBlueprint>[0], reviewed)
    .approvedDesignFlow).toEqual(value.designFlow);
  expect(approvedDesignJourneys(reviewed)[0]?.steps).toEqual([
    { action: "expectHeading", name: "خانه" },
    { action: "click", role: "button", name: "انتخاب پزشک", exact: true },
    { action: "expectHeading", name: "پزشک" },
    { action: "click", role: "button", name: "انتخاب وقت", exact: true },
    { action: "expectHeading", name: "زمان" },
  ]);
  expect(appSpecSchema.safeParse({ ...value, designFlow: { ...value.designFlow, screens: ["خانه", "پزشک", "حذف‌شده"] } }).success).toBe(false);
  expect(approvedDesignJourneys({ ...reviewed, designFlow: { ...value.designFlow, revision: undefined } })).toEqual([]);
});
