import { desc, eq, sql } from "drizzle-orm";
import { db, schema } from "../db";
import { HttpError } from "../http";
import { queryRows } from "../workflows/sql";

export const MIN_WALLET_TOPUP_TOMAN = 50_000;
export const MAX_WALLET_TOPUP_TOMAN = 100_000_000;
export const WALLET_TOPUP_PRESETS_TOMAN = [100_000, 300_000, 1_000_000, 3_000_000] as const;

export function validateWalletTopupAmount(amountToman: number): number {
  if (!Number.isSafeInteger(amountToman) || amountToman < MIN_WALLET_TOPUP_TOMAN || amountToman > MAX_WALLET_TOPUP_TOMAN) {
    throw new HttpError(400, "مبلغ شارژ کیف پول باید بین ۵۰ هزار تا ۱۰۰ میلیون تومان باشد.");
  }
  return amountToman;
}

/** Current Toman balance for a user (sum of append-only `wallet_ledger`). */
export async function walletBalanceToman(userId: string): Promise<number> {
  const [row] = await queryRows<{ total: number }>(
    sql`select coalesce(sum(amount_toman), 0)::bigint as total from wallet_ledger where user_id = ${userId}::uuid`,
  );
  return Math.max(0, Number(row?.total ?? 0));
}

/** Batch wallet balances for admin dashboards. */
export async function walletBalancesToman(userIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (userIds.length === 0) return out;
  const rows = await queryRows<{ user_id: string; total: number }>(
    sql`select user_id, coalesce(sum(amount_toman), 0)::bigint as total
        from wallet_ledger
        where user_id = any(array[${sql.join(userIds.map((id) => sql`${id}::uuid`), sql`, `)}])
        group by user_id`,
  );
  for (const row of rows) {
    out.set(row.user_id, Math.max(0, Number(row.total ?? 0)));
  }
  return out;
}

export interface WalletLedgerEntryView {
  id: string;
  amountToman: number;
  kind: "deposit" | "grant" | "hold" | "settle" | "refund" | "adjust";
  reference: string;
  note: string | null;
  createdAt: string;
}

/** Recent wallet ledger entries for a user (newest first). */
export async function listWalletLedger(userId: string, limit = 30): Promise<WalletLedgerEntryView[]> {
  const safeLimit = Math.min(100, Math.max(1, limit));
  const rows = await db()
    .select({
      id: schema.walletLedger.id,
      amountToman: schema.walletLedger.amountToman,
      kind: schema.walletLedger.kind,
      reference: schema.walletLedger.reference,
      note: schema.walletLedger.note,
      createdAt: schema.walletLedger.createdAt,
    })
    .from(schema.walletLedger)
    .where(eq(schema.walletLedger.userId, userId))
    .orderBy(desc(schema.walletLedger.createdAt))
    .limit(safeLimit);

  return rows.map((r) => ({
    ...r,
    createdAt: r.createdAt.toISOString(),
  }));
}

/**
 * Idempotently deposits or grants Toman into a user's wallet ledger.
 * Returns whether a new entry was inserted (false when `reference` already existed).
 */
export async function grantWalletToman(input: {
  userId: string;
  amountToman: number;
  kind: "deposit" | "grant";
  reference: string;
  paymentId?: string;
  note?: string;
  createdBy?: string;
}): Promise<{ applied: boolean; balanceToman: number }> {
  if (!Number.isSafeInteger(input.amountToman) || input.amountToman < 1 || input.amountToman > MAX_WALLET_TOPUP_TOMAN) {
    throw new HttpError(400, "مبلغ اعتبار کیف پول معتبر نیست.");
  }
  const ref = input.reference.trim();
  if (!ref || ref.length > 200) {
    throw new HttpError(400, "شناسه یکتای تراکنش کیف پول معتبر نیست.");
  }

  const inserted = await queryRows<{ id: string }>(sql`
    with locked as (select id from users where id = ${input.userId}::uuid for update)
    insert into wallet_ledger (user_id, amount_toman, kind, reference, payment_id, note, created_by)
    select locked.id, ${input.amountToman}::bigint, ${input.kind}, ${ref},
           ${input.paymentId ?? null}::uuid, ${input.note ?? null}, ${input.createdBy ?? null}::uuid
    from locked
    on conflict (reference) do nothing
    returning id
  `);

  return {
    applied: inserted.length > 0,
    balanceToman: await walletBalanceToman(input.userId),
  };
}
