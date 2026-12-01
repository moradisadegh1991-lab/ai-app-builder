import { beforeEach, describe, expect, it, vi } from "vitest";
import { COMMERCIAL_BLUEPRINTS } from "@/lib/blueprints";
import {
  computeRevenueMetrics,
  parseFixedCostTarget,
  type RawRevenueSnapshot,
} from "@/lib/billing/revenue-analytics";

const h = vi.hoisted(() => ({ user: vi.fn(), load: vi.fn() }));
vi.mock("@/lib/session", () => ({ requireApiUser: h.user }));
vi.mock("@/lib/ai/admin-pricing", async () => {
  const { HttpError } = await import("@/lib/http");
  return {
    requirePricingAdmin: (id: string) => {
      if (id !== "admin-1") throw new HttpError(403, "Forbidden");
    },
  };
});
vi.mock("@/lib/billing/revenue-analytics", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/billing/revenue-analytics")>();
  return {
    ...actual,
    loadRevenueDashboard: h.load,
  };
});

import { GET } from "../src/app/api/admin/revenue/route";

function sampleSnapshot(overrides: Partial<RawRevenueSnapshot> = {}): RawRevenueSnapshot {
  return {
    windowDays: 30,
    fixedCostTargetToman: 10_000_000,
    users: { total: 40, newInWindow: 12 },
    subscriptions: { plus: 3, pro: 1, max: 0 },
    paymentsWindow: {
      paidToman: 6_500_000,
      paidUsdCents: 0,
      paidOrders: 5,
      pendingOrders: 1,
      failedOrders: 1,
      payingCustomers: 4,
    },
    paymentsAllTime: {
      paidToman: 9_000_000,
      paidUsdCents: 2_000,
      paidOrders: 7,
      payingCustomers: 5,
    },
    aiUsageWindow: {
      estimatedCostToman: 1_200_000,
      heldReserveToman: 300_000,
      pricedPlatformCalls: 120,
      unpricedPlatformCalls: 0,
      byokCalls: 45,
      platformInputTokens: 900_000,
      platformOutputTokens: 350_000,
    },
    deliveryWindow: {
      projectsCreated: 18,
      websitesCreated: 11,
      appsCreated: 7,
      runsSucceeded: 10,
      runsFailed: 2,
      runsActive: 1,
      avgDeliverySeconds: 185,
      apkBuildsSucceeded: 5,
      apkBuildsFailed: 1,
    },
    modelBreakdown: [],
    recentPaidOrders: [],
    ...overrides,
  };
}

describe("revenue unit-economics engine", () => {
  it("computes contribution margin, cost per deliverable, conversion, and break-even conservatively", () => {
    const metrics = computeRevenueMetrics(sampleSnapshot());
    expect(metrics.activePaidSubscribers).toBe(4);
    expect(metrics.conversionRatePct).toBe(12.5);
    // Attributed cost includes held in-flight reservations
    expect(metrics.totalAttributedPlatformCostToman).toBe(1_500_000);
    expect(metrics.contributionMarginToman).toBe(5_000_000);
    expect(metrics.costPerSucceededRunToman).toBe(150_000);
    expect(metrics.workflowSuccessRatePct).toBe(83.3);
    expect(metrics.breakEvenProgressPct).toBe(50);
    // Held reserve > 0 marks margin as not yet fully reconciled
    expect(metrics.marginReconciled).toBe(false);
  });

  it("marks margin reconciled only when both unpriced calls and held reserves are zero", () => {
    const clean = computeRevenueMetrics(
      sampleSnapshot({
        aiUsageWindow: {
          estimatedCostToman: 800_000,
          heldReserveToman: 0,
          pricedPlatformCalls: 50,
          unpricedPlatformCalls: 0,
          byokCalls: 10,
          platformInputTokens: 100_000,
          platformOutputTokens: 50_000,
        },
      }),
    );
    expect(clean.marginReconciled).toBe(true);

    const withUnpriced = computeRevenueMetrics(
      sampleSnapshot({
        aiUsageWindow: {
          estimatedCostToman: 800_000,
          heldReserveToman: 0,
          pricedPlatformCalls: 50,
          unpricedPlatformCalls: 2,
          byokCalls: 10,
          platformInputTokens: 100_000,
          platformOutputTokens: 50_000,
        },
      }),
    );
    expect(withUnpriced.marginReconciled).toBe(false);
  });

  it("validates MONTHLY_FIXED_COST_TOMAN strictly without inventing defaults", () => {
    expect(parseFixedCostTarget(undefined)).toBeNull();
    expect(parseFixedCostTarget("")).toBeNull();
    expect(parseFixedCostTarget("0")).toBeNull();
    expect(parseFixedCostTarget("-5000")).toBeNull();
    expect(parseFixedCostTarget("8000000")).toBe(8_000_000);
  });
});

describe("/api/admin/revenue authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.user.mockResolvedValue({ id: "admin-1" });
    h.load.mockResolvedValue({ activePaidSubscribers: 4 });
  });

  it("blocks non-admin users without querying analytics", async () => {
    h.user.mockResolvedValue({ id: "user-regular" });
    const res = await GET(new Request("https://example.com/api/admin/revenue?days=30"));
    expect(res.status).toBe(403);
    expect(h.load).not.toHaveBeenCalled();
  });

  it("clamps window days and returns no-store metrics for authorized admins", async () => {
    const res = await GET(new Request("https://example.com/api/admin/revenue?days=90"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(h.load).toHaveBeenCalledWith(90);
  });
});

describe("commercial blueprints catalog", () => {
  it("provides valid, non-empty prompts and highlights for every blueprint", () => {
    expect(COMMERCIAL_BLUEPRINTS.length).toBeGreaterThanOrEqual(6);
    const ids = new Set<string>();
    for (const bp of COMMERCIAL_BLUEPRINTS) {
      expect(ids.has(bp.id)).toBe(false);
      ids.add(bp.id);
      expect(bp.idea.trim().length).toBeGreaterThanOrEqual(30);
      expect(bp.highlights).toHaveLength(3);
    }
  });
});
