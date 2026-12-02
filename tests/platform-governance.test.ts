import { describe, expect, it } from "vitest";
import {
  DEFAULT_AGENT_PAIRS_BY_TIER,
  PRIMARY_DEVELOPER_EMAIL,
  calculateRecommendedPrices,
  estimateStageAndProject,
  hasFeatureAccess,
  isAdminOrDeveloper,
  isDeveloperAccount,
  resolveUserRole,
} from "@/lib/platform/config";

describe("platform governance, RBAC, pricing calculator, and stage estimator", () => {
  it("recognizes Moradisadegh1991@gmail.com as primary developer and admin", () => {
    expect(resolveUserRole("Moradisadegh1991@gmail.com")).toBe("developer");
    expect(resolveUserRole(PRIMARY_DEVELOPER_EMAIL)).toBe("developer");
    expect(isDeveloperAccount("MORADISADEGH1991@GMAIL.COM")).toBe(true);
    expect(isAdminOrDeveloper("Moradisadegh1991@gmail.com")).toBe(true);
    expect(hasFeatureAccess("Moradisadegh1991@gmail.com", "manageRoles")).toBe(true);
    expect(hasFeatureAccess("Moradisadegh1991@gmail.com", "manageUserQuotas")).toBe(true);
  });

  it("defaults regular users to customer role without admin/developer privileges", () => {
    expect(resolveUserRole("customer@example.com")).toBe("customer");
    expect(isDeveloperAccount("customer@example.com")).toBe(false);
    expect(isAdminOrDeveloper("customer@example.com")).toBe(false);
    expect(hasFeatureAccess("customer@example.com", "manageRoles")).toBe(false);
    expect(hasFeatureAccess("customer@example.com", "extraTokenPurchase")).toBe(true);
  });

  it("calculates recommended Plus, Pro, and Extra Token prices with profit margin", () => {
    const res = calculateRecommendedPrices({
      fixedMonthlyCostToman: 20_000_000,
      expectedPayingUsers: 40,
      aiCostPerMillionToman: 600_000,
      usdToToman: 80_000,
      targetProfitMarginPct: 50,
      plusAvgTokensPerMonth: 1_000_000,
      proAvgTokensPerMonth: 5_000_000,
    });
    expect(res.plusToman).toBeGreaterThan(1_000_000);
    expect(res.proToman).toBeGreaterThan(res.plusToman);
    expect(res.extra100kToman).toBeGreaterThan(50_000);
    expect(res.extra100kUsd).toBeGreaterThan(0);
  });

  it("estimates per-stage and total project time and min-max cost", () => {
    const est = estimateStageAndProject(DEFAULT_AGENT_PAIRS_BY_TIER.pro, true);
    expect(est.stages).toHaveLength(6);
    expect(est.totalMinSec).toBeGreaterThan(0);
    expect(est.totalMaxSec).toBeGreaterThan(est.totalMinSec);
    expect(est.totalMinToman).toBeGreaterThan(0);
    expect(est.totalMaxToman).toBeGreaterThanOrEqual(est.totalMinToman);
  });
});
