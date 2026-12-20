import { sql } from "drizzle-orm";
import { executeRows, withTransaction, type Database, type SqlExecutor } from "@/lib/db";
import type { CreditBucket, CreditLedgerReason, WorkspacePlanCode } from "@/lib/db/schema";

export const FREE_PLAN_DAILY_CREDIT_CAP = 5;
export const FREE_PLAN_MONTHLY_CREDIT_CAP = 15;

const CREDIT_SCALE = 10_000;

export function toCreditUnits(amount: number): number {
  if (!Number.isFinite(amount)) {
    throw new CreditWalletError(400, "INVALID_AMOUNT", "مقدار اعتبار نامعتبر است.");
  }
  return Math.round(amount * CREDIT_SCALE);
}

export function fromCreditUnits(units: number): number {
  return Number((units / CREDIT_SCALE).toFixed(4));
}

export function unitsToNumericString(units: number): string {
  return (units / CREDIT_SCALE).toFixed(4);
}

export function parseNumericToUnits(value: string | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * CREDIT_SCALE);
}

export type CreditWalletErrorCode =
  | "INVALID_AMOUNT"
  | "WORKSPACE_NOT_FOUND"
  | "INSUFFICIENT_CREDITS"
  | "INSUFFICIENT_RESERVED_CREDITS"
  | "FREE_DAILY_CAP_EXCEEDED"
  | "FREE_MONTHLY_CAP_EXCEEDED";

export class CreditWalletError extends Error {
  readonly status: number;
  readonly code: CreditWalletErrorCode;

  constructor(status: number, code: CreditWalletErrorCode, message: string) {
    super(message);
    this.name = "CreditWalletError";
    this.status = status;
    this.code = code;
  }
}

export interface CreditWalletSnapshot {
  workspaceId: string;
  monthlyCredits: number;
  topupCredits: number;
  reservedCredits: number;
  reservedMonthlyCredits: number;
  reservedTopupCredits: number;
  topupExpiresAt: string | null;
  updatedAt: string;
}

export interface CreditReservationSplit {
  fromMonthly: number;
  fromTopup: number;
}

export interface ReserveCreditsResult extends CreditReservationSplit {
  workspaceId: string;
  reservedAmount: number;
  wallet: CreditWalletSnapshot;
}

export interface SettleCreditsResult {
  settled: boolean;
  alreadySettled: boolean;
  workspaceId: string;
  referenceId: string;
  chargedMonthly: number;
  chargedTopup: number;
  releasedMonthly: number;
  releasedTopup: number;
  wallet: CreditWalletSnapshot;
}

export interface RefundReservedCreditsResult {
  refunded: boolean;
  workspaceId: string;
  refundedMonthly: number;
  refundedTopup: number;
  wallet: CreditWalletSnapshot;
}

interface RawWalletRow {
  workspace_id: string;
  monthly_credits: string;
  topup_credits: string;
  reserved_credits: string;
  reserved_monthly_credits: string;
  reserved_topup_credits: string;
  topup_expires_at: string | Date | null;
  updated_at: string | Date;
}

interface RawWorkspaceRow {
  id: string;
  plan_code: WorkspacePlanCode;
  plan_expires_at: string | Date | null;
}

function toSnapshot(row: RawWalletRow): CreditWalletSnapshot {
  return {
    workspaceId: row.workspace_id,
    monthlyCredits: fromCreditUnits(parseNumericToUnits(row.monthly_credits)),
    topupCredits: fromCreditUnits(parseNumericToUnits(row.topup_credits)),
    reservedCredits: fromCreditUnits(parseNumericToUnits(row.reserved_credits)),
    reservedMonthlyCredits: fromCreditUnits(parseNumericToUnits(row.reserved_monthly_credits)),
    reservedTopupCredits: fromCreditUnits(parseNumericToUnits(row.reserved_topup_credits)),
    topupExpiresAt: row.topup_expires_at ? new Date(row.topup_expires_at).toISOString() : null,
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

async function lockOrCreateWalletRow(tx: SqlExecutor, workspaceId: string): Promise<RawWalletRow> {
  await tx.execute(sql`
    INSERT INTO credit_wallets (workspace_id)
    VALUES (${workspaceId}::uuid)
    ON CONFLICT (workspace_id) DO NOTHING
  `);
  const [wallet] = await executeRows<RawWalletRow>(
    tx,
    sql`
      SELECT workspace_id, monthly_credits, topup_credits, reserved_credits,
             reserved_monthly_credits, reserved_topup_credits, topup_expires_at, updated_at
      FROM credit_wallets
      WHERE workspace_id = ${workspaceId}::uuid
      FOR UPDATE
    `,
  );
  if (!wallet) {
    throw new CreditWalletError(404, "WORKSPACE_NOT_FOUND", "کیف پول فضای کاری یافت نشد.");
  }
  return wallet;
}

export async function ensureWorkspaceWallet(workspaceId: string): Promise<CreditWalletSnapshot> {
  return withTransaction(async (tx) => {
    const row = await lockOrCreateWalletRow(tx, workspaceId);
    return toSnapshot(row);
  });
}

export async function getWorkspaceWallet(workspaceId: string): Promise<CreditWalletSnapshot | null> {
  return withTransaction(async (tx) => {
    const [wallet] = await executeRows<RawWalletRow>(
      tx,
      sql`
        SELECT workspace_id, monthly_credits, topup_credits, reserved_credits,
               reserved_monthly_credits, reserved_topup_credits, topup_expires_at, updated_at
        FROM credit_wallets
        WHERE workspace_id = ${workspaceId}::uuid
      `,
    );
    return wallet ? toSnapshot(wallet) : null;
  });
}

/**
 * Atomically reserves up to `maxAmount` credits inside a DB transaction using `SELECT ... FOR UPDATE`.
 * Draws from `monthly_credits` first and spills over into `topup_credits` only when needed.
 * Enforces the Free plan daily (5/day) and monthly (15/month) credit caps.
 */
export async function reserveCredits(workspaceId: string, maxAmount: number): Promise<ReserveCreditsResult> {
  const maxUnits = toCreditUnits(maxAmount);
  if (maxUnits <= 0) {
    throw new CreditWalletError(400, "INVALID_AMOUNT", "مبلغ رزرو اعتبار باید بزرگ‌تر از صفر باشد.");
  }

  return withTransaction(async (tx) => {
    const [workspace] = await executeRows<RawWorkspaceRow>(
      tx,
      sql`
        SELECT id, plan_code, plan_expires_at
        FROM workspaces
        WHERE id = ${workspaceId}::uuid
        FOR UPDATE
      `,
    );
    if (!workspace) {
      throw new CreditWalletError(404, "WORKSPACE_NOT_FOUND", "فضای کاری موردنظر یافت نشد.");
    }

    const wallet = await lockOrCreateWalletRow(tx, workspaceId);
    const monthlyUnits = parseNumericToUnits(wallet.monthly_credits);
    const topupUnits = parseNumericToUnits(wallet.topup_credits);
    const reservedUnits = parseNumericToUnits(wallet.reserved_credits);
    const reservedMonthlyUnits = parseNumericToUnits(wallet.reserved_monthly_credits);
    const reservedTopupUnits = parseNumericToUnits(wallet.reserved_topup_credits);

    if (workspace.plan_code === "free") {
      const [usage] = await executeRows<{ daily_used: string; monthly_used: string }>(
        tx,
        sql`
          SELECT
            COALESCE(SUM(CASE WHEN created_at >= now() - interval '24 hours' THEN ABS(delta) ELSE 0 END), 0)::text AS daily_used,
            COALESCE(SUM(CASE WHEN created_at >= now() - interval '30 days' THEN ABS(delta) ELSE 0 END), 0)::text AS monthly_used
          FROM credit_ledger
          WHERE workspace_id = ${workspaceId}::uuid
            AND reason = 'agent_turn'
            AND delta < 0
            AND created_at >= now() - interval '30 days'
        `,
      );
      const dailyUsedUnits = parseNumericToUnits(usage?.daily_used) + reservedUnits;
      const monthlyUsedUnits = parseNumericToUnits(usage?.monthly_used) + reservedUnits;

      if (dailyUsedUnits + maxUnits > toCreditUnits(FREE_PLAN_DAILY_CREDIT_CAP)) {
        throw new CreditWalletError(
          429,
          "FREE_DAILY_CAP_EXCEEDED",
          "سقف مصرف روزانه پلن رایگان (حداکثر ۵ اعتبار در روز) تکمیل شده است. لطفاً پلن خود را ارتقا دهید.",
        );
      }
      if (monthlyUsedUnits + maxUnits > toCreditUnits(FREE_PLAN_MONTHLY_CREDIT_CAP)) {
        throw new CreditWalletError(
          429,
          "FREE_MONTHLY_CAP_EXCEEDED",
          "سقف مصرف ماهانه پلن رایگان (حداکثر ۱۵ اعتبار در ماه) تکمیل شده است. لطفاً پلن خود را ارتقا دهید.",
        );
      }
    }

    const topupExpired =
      wallet.topup_expires_at !== null && new Date(wallet.topup_expires_at).getTime() <= Date.now();
    const availableTopupUnits = topupExpired ? 0 : topupUnits;

    if (monthlyUnits + availableTopupUnits < maxUnits) {
      throw new CreditWalletError(
        402,
        "INSUFFICIENT_CREDITS",
        "اعتبار فضای کاری برای انجام این عملیات کافی نیست. لطفاً اعتبار خود را شارژ یا پلن را ارتقا دهید.",
      );
    }

    // Drain monthly_credits first; spill over into topup_credits only if needed.
    const fromMonthlyUnits = Math.min(monthlyUnits, maxUnits);
    const fromTopupUnits = maxUnits - fromMonthlyUnits;

    const nextMonthly = monthlyUnits - fromMonthlyUnits;
    const nextTopup = topupUnits - fromTopupUnits;
    const nextReserved = reservedUnits + maxUnits;
    const nextReservedMonthly = reservedMonthlyUnits + fromMonthlyUnits;
    const nextReservedTopup = reservedTopupUnits + fromTopupUnits;

    const [updated] = await executeRows<RawWalletRow>(
      tx,
      sql`
        UPDATE credit_wallets
        SET monthly_credits = ${unitsToNumericString(nextMonthly)}::numeric,
            topup_credits = ${unitsToNumericString(nextTopup)}::numeric,
            reserved_credits = ${unitsToNumericString(nextReserved)}::numeric,
            reserved_monthly_credits = ${unitsToNumericString(nextReservedMonthly)}::numeric,
            reserved_topup_credits = ${unitsToNumericString(nextReservedTopup)}::numeric,
            updated_at = now()
        WHERE workspace_id = ${workspaceId}::uuid
        RETURNING workspace_id, monthly_credits, topup_credits, reserved_credits,
                  reserved_monthly_credits, reserved_topup_credits, topup_expires_at, updated_at
      `,
    );

    return {
      workspaceId,
      reservedAmount: fromCreditUnits(maxUnits),
      fromMonthly: fromCreditUnits(fromMonthlyUnits),
      fromTopup: fromCreditUnits(fromTopupUnits),
      wallet: toSnapshot(updated!),
    };
  });
}

function resolveReservedSplitUnits(
  reservedUnits: number,
  reservedMonthlyUnits: number,
  reservedTopupUnits: number,
  split?: CreditReservationSplit,
): { fromMonthlyUnits: number; fromTopupUnits: number } {
  if (split) {
    const requestedMonthly = toCreditUnits(split.fromMonthly);
    const requestedTopup = toCreditUnits(split.fromTopup);
    if (
      requestedMonthly >= 0 &&
      requestedTopup >= 0 &&
      requestedMonthly + requestedTopup === reservedUnits &&
      requestedMonthly <= reservedMonthlyUnits &&
      requestedTopup <= reservedTopupUnits
    ) {
      return { fromMonthlyUnits: requestedMonthly, fromTopupUnits: requestedTopup };
    }
  }
  const fromMonthlyUnits = Math.min(reservedMonthlyUnits, reservedUnits);
  const fromTopupUnits = reservedUnits - fromMonthlyUnits;
  return { fromMonthlyUnits, fromTopupUnits };
}

/**
 * Finalizes a reserved credit deduction, releases unused reserved credits back to their
 * buckets (returning unused topup first so monthly credits remain drained first),
 * and appends immutable double-entry rows to `credit_ledger`.
 */
export async function settleCredits(
  workspaceId: string,
  reservedAmount: number,
  actualAmount: number,
  referenceId: string,
  split?: CreditReservationSplit,
): Promise<SettleCreditsResult> {
  const reservedUnits = toCreditUnits(reservedAmount);
  const actualUnits = toCreditUnits(actualAmount);
  const ref = referenceId.trim();
  if (reservedUnits <= 0 || actualUnits < 0 || !ref) {
    throw new CreditWalletError(400, "INVALID_AMOUNT", "پارامترهای تسویه اعتبار نامعتبر است.");
  }

  return withTransaction(async (tx) => {
    const wallet = await lockOrCreateWalletRow(tx, workspaceId);

    // Idempotency guard: if this reference was already settled, do not double-charge.
    const existing = await executeRows<{ id: string }>(
      tx,
      sql`
        SELECT id FROM credit_ledger
        WHERE workspace_id = ${workspaceId}::uuid
          AND reference_id = ${ref}
          AND reason = 'agent_turn'
        LIMIT 1
      `,
    );
    if (existing.length > 0) {
      return {
        settled: false,
        alreadySettled: true,
        workspaceId,
        referenceId: ref,
        chargedMonthly: 0,
        chargedTopup: 0,
        releasedMonthly: 0,
        releasedTopup: 0,
        wallet: toSnapshot(wallet),
      };
    }

    const monthlyUnits = parseNumericToUnits(wallet.monthly_credits);
    const topupUnits = parseNumericToUnits(wallet.topup_credits);
    const currentReservedUnits = parseNumericToUnits(wallet.reserved_credits);
    const currentReservedMonthlyUnits = parseNumericToUnits(wallet.reserved_monthly_credits);
    const currentReservedTopupUnits = parseNumericToUnits(wallet.reserved_topup_credits);

    if (currentReservedUnits < reservedUnits) {
      throw new CreditWalletError(
        409,
        "INSUFFICIENT_RESERVED_CREDITS",
        "مقدار اعتبار رزروشده برای تسویه کافی نیست.",
      );
    }

    const { fromMonthlyUnits: reservedFromMonthly, fromTopupUnits: reservedFromTopup } = resolveReservedSplitUnits(
      reservedUnits,
      currentReservedMonthlyUnits,
      currentReservedTopupUnits,
      split,
    );

    let chargedMonthlyUnits = 0;
    let chargedTopupUnits = 0;
    let releasedMonthlyUnits = 0;
    let releasedTopupUnits = 0;
    let extraFromMonthly = 0;
    let extraFromTopup = 0;

    if (actualUnits <= reservedUnits) {
      // Charge monthly reservation first, topup reservation second.
      chargedMonthlyUnits = Math.min(reservedFromMonthly, actualUnits);
      chargedTopupUnits = actualUnits - chargedMonthlyUnits;
      releasedMonthlyUnits = reservedFromMonthly - chargedMonthlyUnits;
      releasedTopupUnits = reservedFromTopup - chargedTopupUnits;
    } else {
      const overrun = actualUnits - reservedUnits;
      extraFromMonthly = Math.min(monthlyUnits, overrun);
      extraFromTopup = Math.min(topupUnits, overrun - extraFromMonthly);
      chargedMonthlyUnits = reservedFromMonthly + extraFromMonthly;
      chargedTopupUnits = reservedFromTopup + extraFromTopup;
    }

    const nextMonthly = monthlyUnits + releasedMonthlyUnits - extraFromMonthly;
    const nextTopup = topupUnits + releasedTopupUnits - extraFromTopup;
    const nextReserved = currentReservedUnits - reservedUnits;
    const nextReservedMonthly = currentReservedMonthlyUnits - reservedFromMonthly;
    const nextReservedTopup = currentReservedTopupUnits - reservedFromTopup;

    const [updated] = await executeRows<RawWalletRow>(
      tx,
      sql`
        UPDATE credit_wallets
        SET monthly_credits = ${unitsToNumericString(nextMonthly)}::numeric,
            topup_credits = ${unitsToNumericString(nextTopup)}::numeric,
            reserved_credits = ${unitsToNumericString(nextReserved)}::numeric,
            reserved_monthly_credits = ${unitsToNumericString(nextReservedMonthly)}::numeric,
            reserved_topup_credits = ${unitsToNumericString(nextReservedTopup)}::numeric,
            updated_at = now()
        WHERE workspace_id = ${workspaceId}::uuid
        RETURNING workspace_id, monthly_credits, topup_credits, reserved_credits,
                  reserved_monthly_credits, reserved_topup_credits, topup_expires_at, updated_at
      `,
    );

    if (chargedMonthlyUnits > 0) {
      await tx.execute(sql`
        INSERT INTO credit_ledger (workspace_id, delta, bucket, reason, reference_id)
        VALUES (
          ${workspaceId}::uuid,
          ${unitsToNumericString(-chargedMonthlyUnits)}::numeric,
          'monthly',
          'agent_turn',
          ${ref}
        )
        ON CONFLICT (workspace_id, reference_id, bucket, reason) DO NOTHING
      `);
    }

    if (chargedTopupUnits > 0) {
      await tx.execute(sql`
        INSERT INTO credit_ledger (workspace_id, delta, bucket, reason, reference_id)
        VALUES (
          ${workspaceId}::uuid,
          ${unitsToNumericString(-chargedTopupUnits)}::numeric,
          'topup',
          'agent_turn',
          ${ref}
        )
        ON CONFLICT (workspace_id, reference_id, bucket, reason) DO NOTHING
      `);
    }

    return {
      settled: true,
      alreadySettled: false,
      workspaceId,
      referenceId: ref,
      chargedMonthly: fromCreditUnits(chargedMonthlyUnits),
      chargedTopup: fromCreditUnits(chargedTopupUnits),
      releasedMonthly: fromCreditUnits(releasedMonthlyUnits),
      releasedTopup: fromCreditUnits(releasedTopupUnits),
      wallet: toSnapshot(updated!),
    };
  });
}

/**
 * Releases previously reserved credits back to the workspace wallet after a failed/errored API call.
 */
export async function refundReservedCredits(
  workspaceId: string,
  reservedAmount: number,
  split?: CreditReservationSplit,
): Promise<RefundReservedCreditsResult> {
  const reservedUnits = toCreditUnits(reservedAmount);
  if (reservedUnits <= 0) {
    throw new CreditWalletError(400, "INVALID_AMOUNT", "مبلغ بازگشت رزرو باید بزرگ‌تر از صفر باشد.");
  }

  return withTransaction(async (tx) => {
    const wallet = await lockOrCreateWalletRow(tx, workspaceId);
    const monthlyUnits = parseNumericToUnits(wallet.monthly_credits);
    const topupUnits = parseNumericToUnits(wallet.topup_credits);
    const currentReservedUnits = parseNumericToUnits(wallet.reserved_credits);
    const currentReservedMonthlyUnits = parseNumericToUnits(wallet.reserved_monthly_credits);
    const currentReservedTopupUnits = parseNumericToUnits(wallet.reserved_topup_credits);

    if (currentReservedUnits < reservedUnits) {
      throw new CreditWalletError(
        409,
        "INSUFFICIENT_RESERVED_CREDITS",
        "مقدار اعتبار رزروشده برای آزادسازی کافی نیست.",
      );
    }

    const { fromMonthlyUnits: refundedMonthlyUnits, fromTopupUnits: refundedTopupUnits } = resolveReservedSplitUnits(
      reservedUnits,
      currentReservedMonthlyUnits,
      currentReservedTopupUnits,
      split,
    );

    const [updated] = await executeRows<RawWalletRow>(
      tx,
      sql`
        UPDATE credit_wallets
        SET monthly_credits = ${unitsToNumericString(monthlyUnits + refundedMonthlyUnits)}::numeric,
            topup_credits = ${unitsToNumericString(topupUnits + refundedTopupUnits)}::numeric,
            reserved_credits = ${unitsToNumericString(currentReservedUnits - reservedUnits)}::numeric,
            reserved_monthly_credits = ${unitsToNumericString(currentReservedMonthlyUnits - refundedMonthlyUnits)}::numeric,
            reserved_topup_credits = ${unitsToNumericString(currentReservedTopupUnits - refundedTopupUnits)}::numeric,
            updated_at = now()
        WHERE workspace_id = ${workspaceId}::uuid
        RETURNING workspace_id, monthly_credits, topup_credits, reserved_credits,
                  reserved_monthly_credits, reserved_topup_credits, topup_expires_at, updated_at
      `,
    );

    return {
      refunded: true,
      workspaceId,
      refundedMonthly: fromCreditUnits(refundedMonthlyUnits),
      refundedTopup: fromCreditUnits(refundedTopupUnits),
      wallet: toSnapshot(updated!),
    };
  });
}

/**
 * Credits a workspace wallet inside an existing or new transaction and records an immutable ledger entry.
 */
export async function applyCreditGrantInTx(
  tx: Database,
  input: {
    workspaceId: string;
    amount: number;
    bucket: CreditBucket;
    reason: Exclude<CreditLedgerReason, "agent_turn">;
    referenceId: string;
    rollover?: boolean;
    topupExpiresAt?: Date | null;
  },
): Promise<{ applied: boolean; wallet: CreditWalletSnapshot }> {
  const units = toCreditUnits(input.amount);
  if (units <= 0) {
    throw new CreditWalletError(400, "INVALID_AMOUNT", "مقدار شارژ اعتبار باید بزرگ‌تر از صفر باشد.");
  }

  const wallet = await lockOrCreateWalletRow(tx, input.workspaceId);

  const inserted = await executeRows<{ id: string }>(
    tx,
    sql`
      INSERT INTO credit_ledger (workspace_id, delta, bucket, reason, reference_id)
      VALUES (
        ${input.workspaceId}::uuid,
        ${unitsToNumericString(units)}::numeric,
        ${input.bucket},
        ${input.reason},
        ${input.referenceId}
      )
      ON CONFLICT (workspace_id, reference_id, bucket, reason) DO NOTHING
      RETURNING id
    `,
  );

  if (inserted.length === 0) {
    return { applied: false, wallet: toSnapshot(wallet) };
  }

  const currentMonthly = parseNumericToUnits(wallet.monthly_credits);
  const currentTopup = parseNumericToUnits(wallet.topup_credits);

  let nextMonthly = currentMonthly;
  let nextTopup = currentTopup;
  let nextTopupExpiresAt: Date | null = wallet.topup_expires_at ? new Date(wallet.topup_expires_at) : null;

  if (input.bucket === "monthly") {
    // Pro & Agency plans support rollover; Starter resets to the new monthly allotment if rollover=false.
    nextMonthly = input.rollover === false ? units : currentMonthly + units;
  } else {
    nextTopup = currentTopup + units;
    if (input.topupExpiresAt) {
      if (!nextTopupExpiresAt || input.topupExpiresAt.getTime() > nextTopupExpiresAt.getTime()) {
        nextTopupExpiresAt = input.topupExpiresAt;
      }
    }
  }

  const [updated] = await executeRows<RawWalletRow>(
    tx,
    sql`
      UPDATE credit_wallets
      SET monthly_credits = ${unitsToNumericString(nextMonthly)}::numeric,
          topup_credits = ${unitsToNumericString(nextTopup)}::numeric,
          topup_expires_at = ${nextTopupExpiresAt ? nextTopupExpiresAt.toISOString() : null}::timestamptz,
          updated_at = now()
      WHERE workspace_id = ${input.workspaceId}::uuid
      RETURNING workspace_id, monthly_credits, topup_credits, reserved_credits,
                reserved_monthly_credits, reserved_topup_credits, topup_expires_at, updated_at
    `,
  );

  return { applied: true, wallet: toSnapshot(updated!) };
}

export interface AiUsageLogInput {
  workspaceId: string;
  projectId?: string | null;
  provider: string;
  providerRequestId?: string | null;
  modelName: string;
  inputTokens: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  outputTokens: number;
  thinkingTokens?: number;
  actualCostUsd: number;
  creditsCharged: number;
}

/** Persists exact token & cost telemetry in `ai_usage_logs`. */
export async function recordAiUsageLog(entry: AiUsageLogInput): Promise<{ id: string }> {
  return withTransaction(async (tx) => {
    const [row] = await executeRows<{ id: string }>(
      tx,
      sql`
        INSERT INTO ai_usage_logs (
          workspace_id, project_id, provider, provider_request_id, model_name,
          input_tokens, cache_read_tokens, cache_write_tokens, output_tokens, thinking_tokens,
          actual_cost_usd, credits_charged
        )
        VALUES (
          ${entry.workspaceId}::uuid,
          ${entry.projectId ?? null}::uuid,
          ${entry.provider},
          ${entry.providerRequestId ?? null},
          ${entry.modelName},
          ${Math.max(0, Math.floor(entry.inputTokens))},
          ${Math.max(0, Math.floor(entry.cacheReadTokens ?? 0))},
          ${Math.max(0, Math.floor(entry.cacheWriteTokens ?? 0))},
          ${Math.max(0, Math.floor(entry.outputTokens))},
          ${Math.max(0, Math.floor(entry.thinkingTokens ?? 0))},
          ${Math.max(0, entry.actualCostUsd).toFixed(6)}::numeric,
          ${Math.max(0, entry.creditsCharged).toFixed(4)}::numeric
        )
        RETURNING id
      `,
    );
    return { id: row!.id };
  });
}
