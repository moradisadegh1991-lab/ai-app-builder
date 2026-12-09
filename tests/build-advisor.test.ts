import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyEmpiricalCalibration,
  assessProjectComplexity,
  buildAdvisorReport,
  BUILD_QUALITY_PROFILES,
  resolveQualityProfileModel,
} from "@/lib/ai/build-advisor";
import { resolveRoleModelOverride } from "@/lib/ai/agent-models";
import { appSpecSchema } from "@/lib/spec";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  project: vi.fn(),
}));

vi.mock("@/lib/session", () => ({ requireApiUser: mocks.user }));
vi.mock("@/lib/projects", () => ({ getOwnedProject: mocks.project }));

import { GET as buildOptionsRoute } from "../src/app/api/projects/[id]/build-options/route";

const simpleSpec = appSpecSchema.parse({
  appName: "منوی کافه",
  summary: "معرفی نوشیدنی‌های کافه",
  language: "fa",
  screens: [{ name: "منو", purpose: "نمایش قیمت‌ها" }],
  features: ["نمایش منو", "قیمت تومانی"],
  needsBackend: false,
});

const standardSpec = appSpecSchema.parse({
  appName: "دفترچه کار",
  summary: "مدیریت کارهای روزانه",
  language: "fa",
  screens: [
    { name: "داشبورد", purpose: "خلاصه کارها" },
    { name: "کارها", purpose: "لیست کارها" },
    { name: "بایگانی", purpose: "کارهای انجام‌شده" },
  ],
  features: ["ثبت کار", "فیلتر", "جستجو", "دسته‌بندی"],
  dataModel: [
    { entity: "Task", fields: [{ name: "title", type: "string" }] },
    { entity: "Tag", fields: [{ name: "name", type: "string" }] },
  ],
  needsBackend: false,
});

const classBookingSpec = appSpecSchema.parse({
  appName: "کلاس نمونه",
  summary: "معرفی مدرس و ثبت‌نام کارگاه با ظرفیت محدود",
  language: "fa",
  screens: [{ name: "ثبت‌نام کلاس", purpose: "معرفی کارگاه و ثبت‌نام" }],
  features: ["ثبت‌نام دوره", "ظرفیت محدود کلاس"],
  needsBackend: true,
});

const heavyTransactionalSpec = appSpecSchema.parse({
  appName: "سامانه نوبت‌دهی و پرداخت سالن",
  summary: "رزرو هم‌زمان نوبت، کیف پول، پرداخت آنلاین و پنل مدیریت",
  language: "fa",
  screens: [
    { name: "خانه", purpose: "معرفی خدمات" },
    { name: "رزرو نوبت", purpose: "انتخاب زمان و صندلی" },
    { name: "پرداخت", purpose: "تسویه آنلاین" },
    { name: "پنل مدیر", purpose: "مدیریت ظرفیت و گزارش‌ها" },
  ],
  features: [
    "رزرو هم‌زمان بدون تداخل",
    "پرداخت آنلاین",
    "مدیریت ظرفیت",
    "سطح دسترسی مدیر و پرسنل",
    "اعلان تلگرام",
    "گزارش درآمد",
    "تقویم شمسی",
    "کد تخفیف",
  ],
  dataModel: [
    { entity: "Service", fields: [{ name: "title", type: "string" }] },
    { entity: "Chair", fields: [{ name: "name", type: "string" }] },
    { entity: "Booking", fields: [{ name: "slot", type: "string" }] },
    { entity: "Payment", fields: [{ name: "amount", type: "number" }] },
  ],
  businessModules: ["payment-gateway", "otp-admin", "telegram-bale-alerts"],
  needsBackend: true,
});

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("build complexity scorer and 4-tier cost/quality advisor", () => {
  it("scores project complexity accurately across simple, standard, complex, and critical tiers", () => {
    const simple = assessProjectComplexity({ kind: "code", spec: simpleSpec });
    expect(simple.level).toBe("simple");
    expect(simple.recommendedProfile).toBe("economy");
    expect(simple.hasSensitiveLogic).toBe(false);

    const standard = assessProjectComplexity({ kind: "code", spec: standardSpec });
    expect(standard.level).toBe("standard");
    expect(standard.recommendedProfile).toBe("balanced");

    const classApp = assessProjectComplexity({ kind: "code", spec: classBookingSpec });
    expect(classApp.level).toBe("complex");
    expect(classApp.hasSensitiveLogic).toBe(true);
    expect(classApp.recommendedProfile).toBe("precise");

    const heavy = assessProjectComplexity({ kind: "code", spec: heavyTransactionalSpec });
    expect(heavy.level).toBe("critical");
    expect(heavy.score).toBeGreaterThanOrEqual(80);
    expect(heavy.recommendedProfile).toBe("flagship");
  });

  it("returns 4 monotonically ordered budget/quality profiles with calibrated accuracy, tokens, and Toman costs", () => {
    const report = buildAdvisorReport(
      { kind: "code", spec: classBookingSpec, template: "web" },
      { stagedBackend: true, allowGptFlagship: false },
    );

    expect(report.options.map((o) => o.id)).toEqual([...BUILD_QUALITY_PROFILES]);
    expect(report.options.filter((o) => o.recommended)).toHaveLength(1);
    expect(report.options.find((o) => o.recommended)?.id).toBe("precise");

    // Monotonic cost & quality progression across all 4 tiers
    for (let i = 1; i < report.options.length; i++) {
      const prev = report.options[i - 1]!;
      const curr = report.options[i]!;
      expect(curr.estimatedCostToman[0]).toBeGreaterThanOrEqual(prev.estimatedCostToman[0]);
      expect(curr.estimatedCostToman[1]).toBeGreaterThanOrEqual(prev.estimatedCostToman[1]);
      expect(curr.accuracyRange[1]).toBeGreaterThanOrEqual(prev.accuracyRange[1]);
    }

    // Staged backend produces 4 stages (architecture, frontend, backend-schema, backend-logic)
    expect(report.options[1]!.stageCount).toBe(4);
    // Economy warns explicitly when project has sensitive server logic
    expect(report.options[0]!.warning).toContain("هم‌زمان");
    // Default flagship stays non-GPT/non-Claude unless explicitly enabled
    expect(report.options[3]!.roleModels.backend).toBe("Gemini-3.1-Pro-Preview");

    const gptReport = buildAdvisorReport(
      { kind: "code", spec: classBookingSpec, template: "web" },
      { stagedBackend: true, allowGptFlagship: true },
    );
    expect(gptReport.options[3]!.roleModels.backend).toBe("GPT-5.4");
    expect(gptReport.options[3]!.roleModels.frontend).toBe("Gemini-2.5-Flash");
  });

  it("resolves server-authoritative qualityProfile models while preserving manual override precedence", () => {
    expect(resolveQualityProfileModel("economy", "backend", "backend-logic")).toBe("Gemini-2.5-Flash");
    expect(resolveQualityProfileModel("balanced", "backend", "backend-logic")).toBe("Kimi-K2.6");
    expect(resolveQualityProfileModel("precise", "backend", "backend-schema")).toBe("Gemini-2.5-Pro");
    expect(resolveQualityProfileModel("precise", "backend", "backend-logic")).toBe("Kimi-K2.6");
    expect(resolveQualityProfileModel("flagship", "backend", "backend-logic", { allowGptFlagship: false })).toBe(
      "Gemini-3.1-Pro-Preview",
    );
    expect(resolveQualityProfileModel("flagship", "backend", "backend-logic", { allowGptFlagship: true })).toBe(
      "GPT-5.4",
    );

    // Server override precedence: runRoleModels > env override > qualityProfile > adaptive/default
    vi.stubEnv("AI_ADVISOR_ALLOW_GPT_FLAGSHIP", "0");
    expect(
      resolveRoleModelOverride("backend", {
        arvanEnabled: true,
        economy: true,
        qualityProfile: "balanced",
      }),
    ).toBe("Kimi-K2.6");

    vi.stubEnv("ARVAN_AGENT_BACKEND_MODEL", "Gemini-2.5-Pro");
    expect(
      resolveRoleModelOverride("backend", {
        arvanEnabled: true,
        economy: false,
        qualityProfile: "economy",
      }),
    ).toBe("Gemini-2.5-Pro");

    expect(
      resolveRoleModelOverride("backend", {
        arvanEnabled: true,
        economy: false,
        qualityProfile: "economy",
        runRoleModels: { backend: "Kimi-K2.6" },
      }),
    ).toBe("Kimi-K2.6");
  });

  it("serves owner-scoped 4-profile advisor report via GET /api/projects/[id]/build-options", async () => {
    mocks.user.mockResolvedValue({ id: "user-1" });
    mocks.project.mockResolvedValue({
      id: "proj-1",
      idea: "ثبت‌نام کلاس با ظرفیت محدود",
      spec: classBookingSpec,
      needsCloud: true,
      attachments: [],
      template: "web",
    });
    vi.stubEnv("AI_ADAPTIVE_MODEL_ROUTING", "1");
    vi.stubEnv("AI_ADVISOR_ALLOW_GPT_FLAGSHIP", "0");

    const res = await buildOptionsRoute(new Request("http://localhost/api/projects/proj-1/build-options?kind=code"), {
      params: Promise.resolve({ id: "proj-1" }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const json = (await res.json()) as {
      complexity: { level: string; score: number };
      options: { id: string; stageCount: number }[];
    };
    expect(json.complexity.level).toBe("complex");
    expect(json.options.map((o) => o.id)).toEqual(["economy", "balanced", "precise", "flagship"]);
    expect(json.options[0]!.stageCount).toBe(4);
  });

  it("applies Bayesian shrinkage calibration from historical stats without shrinking safety reservations", () => {
    const base = buildAdvisorReport(
      { kind: "code", spec: classBookingSpec, template: "web" },
      { stagedBackend: true, allowGptFlagship: false },
    );
    expect(base.calibrationSummary).toEqual({ source: "baseline", totalSamples: 0 });

    // Small sample (n=2): blended smoothly with prior instead of jumping to 100%
    const blended = applyEmpiricalCalibration(base, {
      balanced: {
        sampleCount: 2,
        firstPassSuccessCount: 2,
        succeededCount: 2,
        avgCostToman: 12_500,
        p25CostToman: 11_000,
        p75CostToman: 14_000,
        avgTotalTokens: 16_000,
      },
    });
    expect(blended.calibrationSummary).toEqual({ source: "blended", totalSamples: 2 });
    const blendedBalanced = blended.options.find((o) => o.id === "balanced")!;
    expect(blendedBalanced.calibration).toMatchObject({
      source: "blended",
      sampleCount: 2,
      empiricalFirstPassRate: 100,
      empiricalAvgCostToman: 12_500,
    });
    // Prior mid for complex+balanced is 86.5; blended with 2x 100% => ~90.4 (not 100!)
    expect(blendedBalanced.accuracyRange[1]).toBeLessThan(98);
    expect(blendedBalanced.estimatedReservationToman).toBeGreaterThanOrEqual(
      base.options.find((o) => o.id === "balanced")!.estimatedReservationToman,
    );

    // Larger sample (n=8): switches to empirical calibration
    const empirical = applyEmpiricalCalibration(base, {
      precise: {
        sampleCount: 8,
        firstPassSuccessCount: 7,
        succeededCount: 8,
        avgCostToman: 19_000,
        p25CostToman: 16_500,
        p75CostToman: 22_000,
        avgTotalTokens: 21_000,
      },
    });
    expect(empirical.calibrationSummary).toEqual({ source: "empirical", totalSamples: 8 });
    const empPrecise = empirical.options.find((o) => o.id === "precise")!;
    expect(empPrecise.calibration).toMatchObject({
      source: "empirical",
      sampleCount: 8,
      empiricalFirstPassRate: 88,
      empiricalAvgCostToman: 19_000,
    });
  });
});
