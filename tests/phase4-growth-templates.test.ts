import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import * as schema from "../src/lib/db/schema";
import { ensureWorkspaceWallet, getWorkspaceWallet } from "../src/billing/wallet";
import { createZarinpalPaymentRequest, verifyZarinpalCallback, WORKSPACE_BILLING_CATALOG } from "../src/billing/zarinpal";
import {
  attachReferralToUser,
  calculateAffiliateCommissionToman,
  ensureUserReferralCode,
  getAffiliateDashboardSummary,
} from "../src/growth/affiliate";
import { cloneProjectForRemix, grantRemixPublishReward, REMIX_REWARD_CREDITS } from "../src/growth/remix";
import { scanProjectFiles } from "../src/security/scanner";
import { PERSIAN_STARTER_TEMPLATES } from "../src/templates";

const h = vi.hoisted(() => ({ database: null as unknown }));
vi.mock("../src/lib/db", async () => {
  const actualSchema = await import("../src/lib/db/schema");
  return {
    db: () => h.database,
    schema: actualSchema,
    withTransaction: async <T>(fn: (tx: unknown) => Promise<T>) => {
      const database = h.database as { transaction: <R>(cb: (tx: unknown) => Promise<R>) => Promise<R> };
      return database.transaction((tx) => fn(tx));
    },
    executeRows: async <T>(executor: { execute: (q: unknown) => Promise<unknown> }, query: unknown): Promise<T[]> => {
      const result = await executor.execute(query);
      return (Array.isArray(result) ? result : (result as { rows?: unknown[] }).rows ?? []) as T[];
    },
  };
});

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;

beforeAll(async () => {
  client = new PGlite();
  for (const file of readdirSync("drizzle")
    .filter((f) => /^\d.*\.sql$/.test(f))
    .sort()) {
    await client.exec(readFileSync(`drizzle/${file}`, "utf8"));
  }
  database = drizzle(client, { schema });
  h.database = database;
}, 60_000);

afterAll(async () => {
  await client.close();
});

beforeEach(async () => {
  await client.exec(`
    TRUNCATE TABLE
      affiliate_commissions,
      credit_ledger,
      payment_invoices,
      ai_usage_logs,
      credit_wallets,
      workspace_members,
      generation_jobs,
      projects,
      workspaces,
      platform_settings,
      users
    RESTART IDENTITY CASCADE;
  `);
  vi.clearAllMocks();
});

describe("Phase 4: Viral Remix Engine & +2 Credit Publish Reward", () => {
  it("awards +2.00 topup credits to the original creator ONLY ONCE upon publish", async () => {
    const [creator] = await database.insert(schema.users).values({ email: "creator@idea2app.ir", name: "سارا" }).returning();
    const [remixer] = await database.insert(schema.users).values({ email: "remixer@idea2app.ir", name: "علی" }).returning();

    const [creatorWs] = await database
      .insert(schema.workspaces)
      .values({ ownerUserId: creator!.id, name: "فضای سارا", planCode: "pro" })
      .returning();
    await ensureWorkspaceWallet(creatorWs!.id);

    const [sourceProject] = await database
      .insert(schema.projects)
      .values({
        userId: creator!.id,
        workspaceId: creatorWs!.id,
        name: "فروشگاه نمونه",
        slug: "sample-shop",
        idea: "فروشگاه فارسی نمونه",
        kind: "website",
        template: "web",
        aiProvider: "managed",
        status: "generated",
        isPublic: true,
        filesJson: {
          "index.html": "<html lang=\"fa\" dir=\"rtl\"><body><h1>سلام</h1></body></html>",
          "src/App.tsx": "export default function App() { return <div>سلام</div>; }",
        },
      })
      .returning();

    const cloned = await cloneProjectForRemix({
      user: { id: remixer!.id, name: remixer!.name },
      slug: "sample-shop",
    });

    expect(cloned.remixedFromId).toBe(sourceProject!.id);
    expect(cloned.fileCount).toBe(2);

    // First publish -> awards +2.00 topup credits to original creator's workspace
    const firstReward = await grantRemixPublishReward(cloned.id);
    expect(firstReward.awarded).toBe(true);
    expect(firstReward.creditsAwarded).toBe(REMIX_REWARD_CREDITS);
    expect(firstReward.creatorWorkspaceId).toBe(creatorWs!.id);

    const walletAfterFirst = await getWorkspaceWallet(creatorWs!.id);
    expect(walletAfterFirst?.topupCredits).toBe(2);

    const ledgerRows = await database
      .select()
      .from(schema.creditLedger)
      .where(eq(schema.creditLedger.workspaceId, creatorWs!.id));
    expect(ledgerRows).toHaveLength(1);
    expect(ledgerRows[0]?.reason).toBe("remix_reward");
    expect(ledgerRows[0]?.bucket).toBe("topup");
    expect(Number(ledgerRows[0]?.delta)).toBe(2);

    // Second publish of the same remixed project -> awards 0 additional credits
    const secondReward = await grantRemixPublishReward(cloned.id);
    expect(secondReward.awarded).toBe(false);
    expect(secondReward.creditsAwarded).toBe(0);
    expect(secondReward.reason).toBe("already_awarded");

    const walletAfterSecond = await getWorkspaceWallet(creatorWs!.id);
    expect(walletAfterSecond?.topupCredits).toBe(2);
  });

  it("prevents self-remixing reward farming (awards 0 credits)", async () => {
    const [creator] = await database.insert(schema.users).values({ email: "self@idea2app.ir", name: "رضا" }).returning();
    const [creatorWs] = await database
      .insert(schema.workspaces)
      .values({ ownerUserId: creator!.id, name: "فضای رضا", planCode: "free" })
      .returning();
    await ensureWorkspaceWallet(creatorWs!.id);

    await database.insert(schema.projects).values({
      userId: creator!.id,
      workspaceId: creatorWs!.id,
      name: "پروژه اصلی",
      slug: "self-project",
      idea: "ایده اصلی",
      kind: "website",
      template: "web",
      aiProvider: "managed",
      status: "generated",
      isPublic: true,
      filesJson: { "index.html": "<html lang=\"fa\" dir=\"rtl\"><body>تست</body></html>" },
    });

    const selfClone = await cloneProjectForRemix({
      user: { id: creator!.id, name: creator!.name },
      slug: "self-project",
    });

    const reward = await grantRemixPublishReward(selfClone.id);
    expect(reward.awarded).toBe(false);
    expect(reward.reason).toBe("self_remix");
    expect(reward.creditsAwarded).toBe(0);

    const wallet = await getWorkspaceWallet(creatorWs!.id);
    expect(wallet?.topupCredits).toBe(0);
  });
});

describe("Phase 4: 20% 12-Month Micro-Influencer Affiliate System", () => {
  it("calculates exact 20% within 12 months and 0% after 12 months", () => {
    const referredAt = new Date("2026-01-01T00:00:00Z");
    const withinWindow = new Date("2026-12-31T23:59:59Z"); // 364.99 days
    const expiredWindow = new Date("2027-01-03T00:00:00Z"); // 367 days (> 12 months)

    expect(
      calculateAffiliateCommissionToman({
        amountToman: 3_990_000,
        referredAt,
        paidAt: withinWindow,
      }),
    ).toBe(798_000);

    expect(
      calculateAffiliateCommissionToman({
        amountToman: 3_990_000,
        referredAt,
        paidAt: expiredWindow,
      }),
    ).toBe(0);
  });

  it("blocks self-referral and records 20% commission on Zarinpal v4 payment within 12 months, 0% after 12 months", async () => {
    const [affiliate] = await database.insert(schema.users).values({ email: "influencer@idea2app.ir" }).returning();
    const [referredUser] = await database.insert(schema.users).values({ email: "buyer@idea2app.ir" }).returning();

    const refCode = await ensureUserReferralCode(affiliate!.id);

    // Self-referral MUST be blocked
    const selfAttach = await attachReferralToUser(affiliate!.id, refCode);
    expect(selfAttach.attached).toBe(false);
    expect(selfAttach.reason).toBe("self_referral");

    // Valid referral attachment
    const validAttach = await attachReferralToUser(referredUser!.id, refCode);
    expect(validAttach.attached).toBe(true);
    expect(validAttach.referredByCode).toBe(refCode);

    const [buyerWs] = await database
      .insert(schema.workspaces)
      .values({
        ownerUserId: referredUser!.id,
        name: "فضای خریدار",
        planCode: "free",
        referredByCode: refCode,
        referredAt: new Date(),
      })
      .returning();
    await ensureWorkspaceWallet(buyerWs!.id);

    const mockFetch = vi.fn(async (url: string) => {
      if (url.endsWith("/request.json")) {
        return new Response(JSON.stringify({ data: { code: 100, authority: "A00000000000000000000000000000000001" } }));
      }
      return new Response(JSON.stringify({ data: { code: 100, ref_id: 987654321 } }));
    }) as unknown as typeof fetch;

    // 1. Purchase within 12 months -> exact 20% commission recorded
    const req1 = await createZarinpalPaymentRequest({
      workspaceId: buyerWs!.id,
      planOrPackCode: "pro",
      options: { merchantId: "00000000-0000-0000-0000-000000000000", sandbox: true, fetchImpl: mockFetch },
    });
    const verify1 = await verifyZarinpalCallback({
      authority: req1.authority,
      status: "OK",
      options: { merchantId: "00000000-0000-0000-0000-000000000000", sandbox: true, fetchImpl: mockFetch },
    });
    expect(verify1.ok).toBe(true);

    const expectedCommission = Math.floor(WORKSPACE_BILLING_CATALOG.pro.amountToman * 0.2);
    const dashboard = await getAffiliateDashboardSummary(affiliate!.id);
    expect(dashboard.totalSignups).toBe(1);
    expect(dashboard.pendingCommissionToman).toBe(expectedCommission);
    expect(dashboard.recentCommissions).toHaveLength(1);
    expect(dashboard.recentCommissions[0]?.commissionToman).toBe(expectedCommission);

    // 2. Move referred_at back by 400 days (> 12 months) -> next purchase yields 0 commission
    await database.execute(sql`
      UPDATE workspaces
      SET referred_at = now() - interval '400 days'
      WHERE id = ${buyerWs!.id}::uuid
    `);
    await database.execute(sql`
      UPDATE users
      SET referred_at = now() - interval '400 days'
      WHERE id = ${referredUser!.id}::uuid
    `);

    const mockFetch2 = vi.fn(async (url: string) => {
      if (url.endsWith("/request.json")) {
        return new Response(JSON.stringify({ data: { code: 100, authority: "A00000000000000000000000000000000002" } }));
      }
      return new Response(JSON.stringify({ data: { code: 100, ref_id: 987654322 } }));
    }) as unknown as typeof fetch;

    const req2 = await createZarinpalPaymentRequest({
      workspaceId: buyerWs!.id,
      planOrPackCode: "starter",
      options: { merchantId: "00000000-0000-0000-0000-000000000000", sandbox: true, fetchImpl: mockFetch2 },
    });
    const verify2 = await verifyZarinpalCallback({
      authority: req2.authority,
      status: "OK",
      options: { merchantId: "00000000-0000-0000-0000-000000000000", sandbox: true, fetchImpl: mockFetch2 },
    });
    expect(verify2.ok).toBe(true);

    const dashboardAfterExpiry = await getAffiliateDashboardSummary(affiliate!.id);
    expect(dashboardAfterExpiry.recentCommissions).toHaveLength(1);
    expect(dashboardAfterExpiry.pendingCommissionToman).toBe(expectedCommission);
  });
});

describe("Phase 4: Five Persian-First RTL Vertical Starter Templates", () => {
  it("provides all 5 required templates with strict RTL, Vazirmatn, logical CSS, zero English placeholders, and clean security scan", () => {
    const slugs = PERSIAN_STARTER_TEMPLATES.map((t) => t.slug);
    expect(slugs).toEqual([
      "instagram-minishop",
      "clinic-booking",
      "cafe-digital-menu",
      "lead-gen-landing",
      "corporate-rtl",
    ]);

    const forbiddenPhysicalClasses = /\b(?:ml|mr|pl|pr)-\d+|\btext-(?:left|right)\b/;
    const forbiddenEnglishPlaceholders = /\b(?:Lorem ipsum|Click here|Submit now|Your Name|Coming soon)\b/i;

    for (const tpl of PERSIAN_STARTER_TEMPLATES) {
      const html = tpl.files["index.html"] ?? "";
      expect(html).toContain('lang="fa"');
      expect(html).toContain('dir="rtl"');
      expect(html).toContain("Vazirmatn");

      const appTsx = tpl.files["src/App.tsx"] ?? "";
      expect(appTsx.length).toBeGreaterThan(500);
      expect(appTsx).toContain('dir="rtl"');
      expect(forbiddenPhysicalClasses.test(appTsx)).toBe(false);
      expect(forbiddenEnglishPlaceholders.test(appTsx)).toBe(false);

      const security = scanProjectFiles(tpl.files);
      expect(security.blocked).toBe(false);
    }
  });
});
