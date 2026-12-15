import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  agentRoleLabel,
  formatLocalizedTokens,
  formatLocalizedToman,
  langDir,
  localizedPlanMeta,
  normalizeLang,
  paymentProviderLabel,
  paymentStatusLabel,
  pickLang,
  projectKindLabel,
  roleLabel,
  templateLabel,
} from "@/lib/i18n";
import {
  getAllEffectivePlans,
  getEffectivePlan,
  resolvePlanTomanPrice,
} from "@/lib/billing/effective-plans";
import { availableGateways } from "@/lib/billing/payments";
import {
  computeRevenueMetrics,
  formatRevenueCsv,
  type RawRevenueSnapshot,
} from "@/lib/billing/revenue-analytics";
import {
  PRIMARY_DEVELOPER_EMAIL,
  clearPlatformConfigCache,
  getPlatformConfig,
  savePlatformConfig,
} from "@/lib/platform/config";

const h = vi.hoisted(() => ({
  user: vi.fn(),
  grantPlan: vi.fn(),
  dbInsertValues: vi.fn(),
  dbOnConflict: vi.fn(),
  loadRevenue: vi.fn(),
  createCryptoOrder: vi.fn(),
  reviewCryptoOrder: vi.fn(),
}));

vi.mock("@/lib/session", () => ({ requireApiUser: h.user }));
vi.mock("@/lib/billing/crypto-payments", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/billing/crypto-payments")>();
  return {
    ...actual,
    createCryptoOrder: h.createCryptoOrder,
    reviewCryptoOrder: h.reviewCryptoOrder,
    withCryptoOrders: async (cfg: Parameters<typeof actual.withCryptoOrders>[0]) => ({ ...cfg, cryptoOrders: [] }),
  };
});
vi.mock("@/lib/billing/subscription", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/billing/subscription")>();
  return {
    ...actual,
    grantPlan: h.grantPlan,
  };
});
vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();
  return {
    ...actual,
    db: () => ({
      insert: () => ({
        values: (vals: unknown) => {
          h.dbInsertValues(vals);
          return {
            onConflictDoNothing: (opts: unknown) => {
              h.dbOnConflict(opts);
              return Promise.resolve([]);
            },
          };
        },
      }),
    }),
  };
});
vi.mock("@/lib/billing/revenue-analytics", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/billing/revenue-analytics")>();
  return {
    ...actual,
    loadRevenueDashboard: h.loadRevenue,
  };
});

import { POST as postTopUp } from "../src/app/api/billing/topup/route";
import { PUT as putPlatformConfig } from "../src/app/api/platform/config/route";
import { GET as getAdminRevenue } from "../src/app/api/admin/revenue/route";

let tempDir: string | null = null;

beforeEach(() => {
  vi.clearAllMocks();
  tempDir = mkdtempSync(join(tmpdir(), "i2a-platform-test-"));
  vi.stubEnv("PLATFORM_CONFIG_PATH", join(tempDir, "platform-config.json"));
  clearPlatformConfigCache();
});

afterEach(() => {
  vi.unstubAllEnvs();
  clearPlatformConfigCache();
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
    tempDir = null;
  }
});

describe("3-language (fa/ar/en) i18n utilities", () => {
  it("normalizes language codes and derives RTL/LTR direction", () => {
    expect(normalizeLang("fa")).toBe("fa");
    expect(normalizeLang("ar")).toBe("ar");
    expect(normalizeLang("en")).toBe("en");
    expect(normalizeLang("fr")).toBe("fa");
    expect(normalizeLang(undefined)).toBe("fa");

    expect(langDir("fa")).toBe("rtl");
    expect(langDir("ar")).toBe("rtl");
    expect(langDir("en")).toBe("ltr");
  });

  it("formats token quotas, Toman prices, and plan metadata across fa/ar/en", () => {
    expect(formatLocalizedTokens(1_500_000, "en")).toBe("1.5M");
    expect(formatLocalizedTokens(150_000, "en")).toBe("150K");
    expect(formatLocalizedTokens(150_000, "ar")).toContain("ألف");
    expect(formatLocalizedTokens(1_500_000, "fa")).toContain("میلیون");

    expect(formatLocalizedToman(1_500_000, "en")).toBe("1,500,000 Toman");
    expect(localizedPlanMeta("pro", "en").name).toBe("Pro");
    expect(localizedPlanMeta("pro", "ar").name).toBe("احترافي");
    expect(localizedPlanMeta("pro", "fa", "حرفه‌ای ویژه").name).toBe("حرفه‌ای ویژه");
  });

  it("localizes inline copy, project kinds, templates, roles, and payment labels across fa/ar/en", () => {
    expect(pickLang("fa", "فارسی", "عربي", "English")).toBe("فارسی");
    expect(pickLang("ar", "فارسی", "عربي", "English")).toBe("عربي");
    expect(pickLang("en", "فارسی", "عربي", "English")).toBe("English");

    expect(projectKindLabel("website", "en")).toBe("Website");
    expect(projectKindLabel("app", "ar")).toBe("تطبيق أندرويد");
    expect(templateLabel("web", "en")).toBe("Web (Vite / React)");
    expect(templateLabel("expo", "fa")).toBe("اپ اندروید (Expo)");
    expect(templateLabel("capacitor", "ar")).toBe("تطبيق أندرويد (Capacitor)");

    expect(roleLabel("developer", "en")).toContain("Primary Developer");
    expect(roleLabel("admin", "ar")).toContain("مدير النظام");
    expect(roleLabel("customer", "fa")).toBe("کاربر پلتفرم");

    expect(agentRoleLabel("architect", "en")).toBe("System Architect");
    expect(agentRoleLabel("backend", "ar")).toBe("مهندس الخلفية");
    expect(agentRoleLabel("unknown-role", "en")).toBe("unknown-role");

    expect(paymentProviderLabel("zarinpal", "en")).toBe("Zarinpal");
    expect(paymentProviderLabel("crypto", "ar")).toBe("عملات رقمية");
    expect(paymentStatusLabel("paid", "en")).toBe("Paid");
    expect(paymentStatusLabel("failed", "ar")).toContain("فشل");
    expect(paymentStatusLabel("pending", "fa")).toBe("در انتظار");
  });
});

describe("unified dynamic plan management", () => {
  it("propagates Admin dynamic plan overrides (including max & cloud APK builds) as single source of truth", () => {
    const cfg = structuredClone(getPlatformConfig());
    cfg.plans.max.priceToman = 18_500_000;
    cfg.plans.max.priceUsd = 240;
    cfg.plans.max.windowTokens = 2_000_000;
    cfg.plans.max.weeklyTokens = 6_000_000;
    cfg.plans.max.monthlyCloudApkBuilds = 350;
    savePlatformConfig(cfg);

    const effMax = getEffectivePlan("max");
    expect(effMax.priceToman).toBe(18_500_000);
    expect(effMax.priceUsd).toBe(240);
    expect(effMax.windowTokens).toBe(2_000_000);
    expect(effMax.weeklyTokens).toBe(6_000_000);
    expect(effMax.monthlyCloudApkBuilds).toBe(350);

    expect(resolvePlanTomanPrice(effMax, 0)).toBe(18_500_000);
    expect(getAllEffectivePlans().map((p) => p.id)).toEqual(["free", "plus", "pro", "max"]);
  });

  it("respects bankGateway.enabled flag and dynamic priceToman in availableGateways()", () => {
    vi.stubEnv("ZARINPAL_MERCHANT_ID", "00000000-0000-0000-0000-000000000000");
    vi.stubEnv("USD_TO_TOMAN", "0");

    // Even when USD_TO_TOMAN is 0, configured plan priceToman enables Zarinpal
    expect(availableGateways()).toContain("zarinpal");

    // Disabling bank gateway in platform config immediately disables Zarinpal
    const cfg = structuredClone(getPlatformConfig());
    cfg.payments.bankGateway.enabled = false;
    savePlatformConfig(cfg);
    expect(availableGateways()).not.toContain("zarinpal");
  });

  it("enforces weeklyTokens >= windowTokens and persists monthlyCloudApkBuilds via PUT /api/platform/config", async () => {
    h.user.mockResolvedValue({ id: "dev-1", email: PRIMARY_DEVELOPER_EMAIL });

    const invalid = await putPlatformConfig(
      new Request("http://localhost/api/platform/config", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "plan_config",
          planId: "max",
          windowTokens: 500_000,
          weeklyTokens: 200_000,
          maxProjects: null,
          monthlyCloudApkBuilds: 250,
          priceToman: 14_000_000,
          priceUsd: 210,
          allowedModels: ["Gemini-2.5-Pro"],
        }),
      }),
    );
    expect(invalid.status).toBe(400);

    const valid = await putPlatformConfig(
      new Request("http://localhost/api/platform/config", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "plan_config",
          planId: "max",
          windowTokens: 1_800_000,
          weeklyTokens: 6_000_000,
          maxProjects: null,
          monthlyCloudApkBuilds: 280,
          priceToman: 15_000_000,
          priceUsd: 220,
          allowedModels: ["Gemini-2.5-Pro", "Kimi-K2.6"],
        }),
      }),
    );
    expect(valid.status).toBe(200);
    expect(getEffectivePlan("max").monthlyCloudApkBuilds).toBe(280);
  });
});

describe("accounting, crypto ledger & revenue analytics", () => {
  it("prevents duplicate txHash replay (409), rejects unconfigured network wallet (400), and delegates approved crypto orders to PostgreSQL ledger", async () => {
    const customerId = "11111111-1111-4111-8111-111111111111";
    h.user.mockResolvedValue({ id: customerId, email: "buyer@example.com" });

    // Configure a valid USDT-TRC20 wallet (defaults are intentionally empty so no fake wallet is ever shown)
    const cfg = structuredClone(getPlatformConfig());
    cfg.payments.crypto.usdtTrc20Address = "TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE";
    savePlatformConfig(cfg);

    // BTC wallet is empty -> rejected
    const badNet = await postTopUp(
      new Request("http://localhost/api/billing/topup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "plan",
          plan: "max",
          network: "BTC",
          txHash: "0xdeadbeef1234567890",
        }),
      }),
    );
    expect(badNet.status).toBe(400);

    // Valid USDT-TRC20 order for max plan
    const createdOrderId = "22222222-2222-4222-8222-222222222222";
    h.createCryptoOrder.mockResolvedValueOnce(createdOrderId);
    const first = await postTopUp(
      new Request("http://localhost/api/billing/topup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "plan",
          plan: "max",
          network: "USDT-TRC20",
          txHash: "TRC20_HASH_ABCDEF123456",
        }),
      }),
    );
    expect(first.status).toBe(201);
    const firstJson = (await first.json()) as { order: { id: string; status: string } };
    expect(firstJson.order.id).toBe(createdOrderId);
    expect(h.createCryptoOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: customerId,
        kind: "plan",
        plan: "max",
        network: "USDT-TRC20",
        amountUsdCents: 20_000,
      }),
    );

    // Case-insensitive replay of the same txHash -> 409 Conflict from PostgreSQL unique index
    const { HttpError } = await import("@/lib/http");
    h.createCryptoOrder.mockRejectedValueOnce(new HttpError(409, "این شناسه تراکنش قبلاً ثبت شده است."));
    const replay = await postTopUp(
      new Request("http://localhost/api/billing/topup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "plan",
          plan: "max",
          network: "USDT-TRC20",
          txHash: "trc20_hash_abcdef123456",
        }),
      }),
    );
    expect(replay.status).toBe(409);

    // Developer approves the crypto order -> delegates to reviewCryptoOrder (atomic complete_payment in PostgreSQL)
    h.user.mockResolvedValue({ id: "dev-1", email: PRIMARY_DEVELOPER_EMAIL });
    h.reviewCryptoOrder.mockResolvedValueOnce(undefined);
    const approve = await putPlatformConfig(
      new Request("http://localhost/api/platform/config", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "review_crypto_order",
          orderId: firstJson.order.id,
          decision: "approved",
        }),
      }),
    );
    expect(approve.status).toBe(200);
    expect(h.reviewCryptoOrder).toHaveBeenCalledWith(createdOrderId, "approved", "dev-1");
  });

  it("computes avgOrderToman and avgOrderUsdCents accurately with mixed IRT + USD/Crypto revenue and exports sanitized CSV", async () => {
    const mixed: RawRevenueSnapshot = {
      windowDays: 30,
      fixedCostTargetToman: 10_000_000,
      users: { total: 50, newInWindow: 15 },
      subscriptions: { plus: 4, pro: 2, max: 1 },
      paymentsWindow: {
        paidToman: 9_000_000,
        paidUsdCents: 22_000,
        paidOrders: 5,
        paidTomanOrders: 3,
        paidUsdOrders: 2,
        pendingOrders: 0,
        failedOrders: 0,
        payingCustomers: 4,
      },
      paymentsAllTime: {
        paidToman: 15_000_000,
        paidUsdCents: 22_000,
        paidOrders: 8,
        payingCustomers: 6,
      },
      aiUsageWindow: {
        estimatedCostToman: 2_000_000,
        heldReserveToman: 0,
        pricedPlatformCalls: 100,
        unpricedPlatformCalls: 0,
        byokCalls: 20,
        platformInputTokens: 500_000,
        platformOutputTokens: 200_000,
      },
      deliveryWindow: {
        projectsCreated: 12,
        websitesCreated: 7,
        appsCreated: 5,
        runsSucceeded: 10,
        runsFailed: 1,
        runsActive: 0,
        avgDeliverySeconds: 120,
        apkBuildsSucceeded: 4,
        apkBuildsFailed: 0,
      },
      modelBreakdown: [],
      recentPaidOrders: [
        {
          id: "ord-1",
          plan: "pro",
          provider: "zarinpal",
          amount: 6_500_000,
          currency: "IRT",
          paidAt: "2026-12-08T10:00:00.000Z",
        },
        {
          id: "=SUM(A1:A2)",
          plan: "max",
          provider: "crypto",
          amount: 20_000,
          currency: "usd",
          paidAt: "2026-12-08T11:00:00.000Z",
        },
      ],
    };

    const metrics = computeRevenueMetrics(mixed);
    expect(metrics.avgOrderToman).toBe(3_000_000);
    expect(metrics.avgOrderUsdCents).toBe(11_000);

    const csv = formatRevenueCsv(metrics);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("ledger,ord-1,zarinpal,pro,6500000,IRT");
    // Formula injection neutralized with leading apostrophe
    expect(csv).toContain("ledger,'=SUM(A1:A2),crypto,max,200.00,USD");

    // Email-based developer admin passes /api/admin/revenue?format=csv
    h.user.mockResolvedValue({ id: "non-listed-uuid", email: PRIMARY_DEVELOPER_EMAIL });
    h.loadRevenue.mockResolvedValue(metrics);
    const csvRes = await getAdminRevenue(new Request("https://example.com/api/admin/revenue?days=30&format=csv"));
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get("Content-Type")).toContain("text/csv");
    expect(csvRes.headers.get("Content-Disposition")).toContain("idea2app-ledger-30d.csv");
  });
});
