import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { sanitizeReferralCode } from "@/lib/affiliate/referral-cookie";
import { executeRows, withTransaction, type Database } from "@/lib/db";
import type { AffiliateCommissionStatus } from "@/lib/db/schema";
import { env } from "@/lib/env";

export const AFFILIATE_COMMISSION_RATE = 0.2; // 20%
export const AFFILIATE_WINDOW_DAYS = 365; // 12 months
const AFFILIATE_WINDOW_MS = AFFILIATE_WINDOW_DAYS * 24 * 60 * 60 * 1000;

/**
 * Pure calculation for the 20% / 12-month affiliate commission rule.
 * - Within 12 months (<= 365 days from `referredAt` to `paidAt`): `Math.floor(amountToman * 0.20)`.
 * - After 12 months (> 365 days) or invalid inputs: `0`.
 */
export function calculateAffiliateCommissionToman(input: {
  amountToman: number;
  referredAt: Date | string | null | undefined;
  paidAt?: Date | string;
}): number {
  if (!Number.isFinite(input.amountToman) || input.amountToman <= 0) return 0;
  if (!input.referredAt) return 0;

  const referredDate = input.referredAt instanceof Date ? input.referredAt : new Date(input.referredAt);
  const paidDate =
    input.paidAt === undefined
      ? new Date()
      : input.paidAt instanceof Date
        ? input.paidAt
        : new Date(input.paidAt);

  if (Number.isNaN(referredDate.getTime()) || Number.isNaN(paidDate.getTime())) return 0;
  const elapsedMs = paidDate.getTime() - referredDate.getTime();
  if (elapsedMs < 0 || elapsedMs > AFFILIATE_WINDOW_MS) {
    return 0;
  }

  return Math.floor(input.amountToman * AFFILIATE_COMMISSION_RATE);
}

function generateReferralCodeCandidate(): string {
  return `I2A${randomBytes(4).toString("hex").toUpperCase()}`;
}

/** Ensures the user has a unique uppercase `referral_code` and returns it. */
export async function ensureUserReferralCode(userId: string): Promise<string> {
  return withTransaction(async (tx) => {
    const [existing] = await executeRows<{ referral_code: string | null }>(
      tx,
      sql`SELECT referral_code FROM users WHERE id = ${userId}::uuid FOR UPDATE`,
    );
    if (existing?.referral_code) {
      return existing.referral_code;
    }

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = generateReferralCodeCandidate();
      const updated = await executeRows<{ referral_code: string }>(
        tx,
        sql`
          UPDATE users
          SET referral_code = ${candidate}, updated_at = now()
          WHERE id = ${userId}::uuid
            AND referral_code IS NULL
            AND NOT EXISTS (SELECT 1 FROM users WHERE referral_code = ${candidate})
          RETURNING referral_code
        `,
      );
      if (updated[0]?.referral_code) {
        return updated[0].referral_code;
      }
    }

    const [fallback] = await executeRows<{ referral_code: string | null }>(
      tx,
      sql`SELECT referral_code FROM users WHERE id = ${userId}::uuid`,
    );
    if (!fallback?.referral_code) {
      throw new Error("Unable to generate a unique referral code");
    }
    return fallback.referral_code;
  });
}

export interface AttachReferralResult {
  attached: boolean;
  reason: "attached" | "invalid_code" | "code_not_found" | "self_referral" | "already_attributed" | "user_not_found";
  referredByCode: string | null;
}

/**
 * First-touch attribution on signup:
 * Persists `referred_by_code` and `referred_at` on `users` and their owned `workspaces`.
 * Strictly blocks self-referral and never overwrites an existing referral.
 */
export async function attachReferralToUser(
  userId: string,
  rawRefCode: string | null | undefined,
): Promise<AttachReferralResult> {
  const code = sanitizeReferralCode(rawRefCode);
  if (!code) {
    return { attached: false, reason: "invalid_code", referredByCode: null };
  }

  return withTransaction(async (tx) => {
    const [targetUser] = await executeRows<{
      id: string;
      email: string;
      referred_by_code: string | null;
    }>(
      tx,
      sql`
        SELECT id, email, referred_by_code
        FROM users
        WHERE id = ${userId}::uuid
        FOR UPDATE
      `,
    );

    if (!targetUser) {
      return { attached: false, reason: "user_not_found", referredByCode: null };
    }
    if (targetUser.referred_by_code) {
      return {
        attached: false,
        reason: "already_attributed",
        referredByCode: targetUser.referred_by_code,
      };
    }

    const [affiliate] = await executeRows<{ id: string; email: string; referral_code: string }>(
      tx,
      sql`
        SELECT id, email, referral_code
        FROM users
        WHERE referral_code = ${code}
        LIMIT 1
      `,
    );

    if (!affiliate) {
      return { attached: false, reason: "code_not_found", referredByCode: null };
    }

    // Strictly prevent self-referral.
    if (affiliate.id === targetUser.id || affiliate.email.toLowerCase() === targetUser.email.toLowerCase()) {
      return { attached: false, reason: "self_referral", referredByCode: null };
    }

    await tx.execute(sql`
      UPDATE users
      SET referred_by_code = ${affiliate.referral_code},
          referred_at = now(),
          updated_at = now()
      WHERE id = ${targetUser.id}::uuid
        AND referred_by_code IS NULL
    `);

    await tx.execute(sql`
      UPDATE workspaces
      SET referred_by_code = ${affiliate.referral_code},
          referred_at = COALESCE(referred_at, now()),
          updated_at = now()
      WHERE owner_user_id = ${targetUser.id}::uuid
        AND referred_by_code IS NULL
    `);

    return {
      attached: true,
      reason: "attached",
      referredByCode: affiliate.referral_code,
    };
  });
}

export interface RecordAffiliateCommissionResult {
  recorded: boolean;
  reason: "recorded" | "not_referred" | "affiliate_not_found" | "self_referral" | "expired_window" | "duplicate";
  commissionToman: number;
  affiliateUserId: string | null;
}

/**
 * Called inside `verifyZarinpalCallback` right after `payment_invoices` is marked `paid`.
 * Atomically records a 20% commission in `affiliate_commissions` if the workspace (or its owner)
 * was referred within the last 12 months and is not a self-referral.
 * Idempotent per `invoice_id` via `ON CONFLICT (invoice_id) DO NOTHING`.
 */
export async function recordAffiliateCommissionInTx(
  tx: Database,
  input: {
    workspaceId: string;
    invoiceId: string;
    amountToman: number;
    paidAt?: Date;
  },
): Promise<RecordAffiliateCommissionResult> {
  const [ws] = await executeRows<{
    id: string;
    owner_user_id: string | null;
    ws_ref_code: string | null;
    ws_ref_at: string | Date | null;
    owner_ref_code: string | null;
    owner_ref_at: string | Date | null;
  }>(
    tx,
    sql`
      SELECT
        w.id,
        w.owner_user_id,
        w.referred_by_code AS ws_ref_code,
        w.referred_at AS ws_ref_at,
        u.referred_by_code AS owner_ref_code,
        u.referred_at AS owner_ref_at
      FROM workspaces w
      LEFT JOIN users u ON u.id = w.owner_user_id
      WHERE w.id = ${input.workspaceId}::uuid
      LIMIT 1
    `,
  );

  const referredByCode = sanitizeReferralCode(ws?.ws_ref_code ?? ws?.owner_ref_code);
  const referredAt = ws?.ws_ref_at ?? ws?.owner_ref_at ?? null;
  if (!ws || !referredByCode || !referredAt) {
    return { recorded: false, reason: "not_referred", commissionToman: 0, affiliateUserId: null };
  }

  const [affiliate] = await executeRows<{ id: string }>(
    tx,
    sql`
      SELECT id
      FROM users
      WHERE referral_code = ${referredByCode}
      LIMIT 1
    `,
  );
  if (!affiliate) {
    return { recorded: false, reason: "affiliate_not_found", commissionToman: 0, affiliateUserId: null };
  }

  // Strictly block self-referral commissions.
  if (ws.owner_user_id && affiliate.id === ws.owner_user_id) {
    return { recorded: false, reason: "self_referral", commissionToman: 0, affiliateUserId: affiliate.id };
  }

  const commissionToman = calculateAffiliateCommissionToman({
    amountToman: input.amountToman,
    referredAt,
    paidAt: input.paidAt ?? new Date(),
  });
  if (commissionToman <= 0) {
    return { recorded: false, reason: "expired_window", commissionToman: 0, affiliateUserId: affiliate.id };
  }

  const inserted = await executeRows<{ id: string }>(
    tx,
    sql`
      INSERT INTO affiliate_commissions (
        affiliate_user_id,
        referred_workspace_id,
        invoice_id,
        commission_toman,
        status
      )
      VALUES (
        ${affiliate.id}::uuid,
        ${input.workspaceId}::uuid,
        ${input.invoiceId}::uuid,
        ${commissionToman}::bigint,
        'pending'
      )
      ON CONFLICT (invoice_id) DO NOTHING
      RETURNING id
    `,
  );

  if (inserted.length === 0) {
    return { recorded: false, reason: "duplicate", commissionToman: 0, affiliateUserId: affiliate.id };
  }

  return {
    recorded: true,
    reason: "recorded",
    commissionToman,
    affiliateUserId: affiliate.id,
  };
}

export interface AffiliateDashboardSummary {
  referralCode: string;
  referralUrl: string;
  commissionRatePercent: number;
  attributionMonths: number;
  totalSignups: number;
  pendingCommissionToman: number;
  paidCommissionToman: number;
  totalCommissionToman: number;
  recentCommissions: Array<{
    id: string;
    invoiceId: string;
    referredWorkspaceId: string;
    commissionToman: number;
    status: AffiliateCommissionStatus;
    createdAt: string;
    paidAt: string | null;
  }>;
}

/** Loads the RTL affiliate dashboard stats and recent commissions for the authenticated user. */
export async function getAffiliateDashboardSummary(userId: string): Promise<AffiliateDashboardSummary> {
  const referralCode = await ensureUserReferralCode(userId);
  const referralUrl = `${env.appUrl().replace(/\/$/, "")}/?ref=${encodeURIComponent(referralCode)}`;

  return withTransaction(async (tx) => {
    const [signupRow] = await executeRows<{ cnt: string | number }>(
      tx,
      sql`
        SELECT COUNT(*)::int AS cnt
        FROM users
        WHERE referred_by_code = ${referralCode}
      `,
    );

    const [totalsRow] = await executeRows<{
      pending_toman: string | number;
      paid_toman: string | number;
      total_toman: string | number;
    }>(
      tx,
      sql`
        SELECT
          COALESCE(SUM(CASE WHEN status IN ('pending', 'approved') THEN commission_toman ELSE 0 END), 0)::bigint AS pending_toman,
          COALESCE(SUM(CASE WHEN status = 'paid' THEN commission_toman ELSE 0 END), 0)::bigint AS paid_toman,
          COALESCE(SUM(CASE WHEN status <> 'cancelled' THEN commission_toman ELSE 0 END), 0)::bigint AS total_toman
        FROM affiliate_commissions
        WHERE affiliate_user_id = ${userId}::uuid
      `,
    );

    const recentRows = await executeRows<{
      id: string;
      invoice_id: string;
      referred_workspace_id: string;
      commission_toman: string | number;
      status: AffiliateCommissionStatus;
      created_at: string | Date;
      paid_at: string | Date | null;
    }>(
      tx,
      sql`
        SELECT id, invoice_id, referred_workspace_id, commission_toman, status, created_at, paid_at
        FROM affiliate_commissions
        WHERE affiliate_user_id = ${userId}::uuid
        ORDER BY created_at DESC
        LIMIT 30
      `,
    );

    return {
      referralCode,
      referralUrl,
      commissionRatePercent: Math.round(AFFILIATE_COMMISSION_RATE * 100),
      attributionMonths: 12,
      totalSignups: Number(signupRow?.cnt ?? 0),
      pendingCommissionToman: Number(totalsRow?.pending_toman ?? 0),
      paidCommissionToman: Number(totalsRow?.paid_toman ?? 0),
      totalCommissionToman: Number(totalsRow?.total_toman ?? 0),
      recentCommissions: recentRows.map((row) => ({
        id: row.id,
        invoiceId: row.invoice_id,
        referredWorkspaceId: row.referred_workspace_id,
        commissionToman: Number(row.commission_toman),
        status: row.status,
        createdAt: new Date(row.created_at).toISOString(),
        paidAt: row.paid_at ? new Date(row.paid_at).toISOString() : null,
      })),
    };
  });
}
