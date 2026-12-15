import { sql } from "drizzle-orm";
import { getPlatformConfig, savePlatformConfig } from "../platform/config";
import { queryRows } from "../workflows/sql";

/**
 * Purchased and granted tokens form a consumable balance in `token_credit_ledger`.
 * They are spent only after the plan's rolling 5-hour / 7-day windows are exhausted
 * (see `reserve_ai_usage`), and they never raise those windows.
 */
export type CreditGrantKind = "purchase" | "grant" | "legacy_bonus";

export const MAX_CREDIT_GRANT_TOKENS = 500_000_000;

export async function creditBalance(userId: string): Promise<number> {
  const [row] = await queryRows<{ balance: string | number }>(
    sql`select coalesce(sum(tokens),0)::bigint as balance from token_credit_ledger where user_id=${userId}::uuid`,
  );
  return Number(row?.balance ?? 0);
}

export async function creditBalances(userIds: string[]): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (!userIds.length) return result;
  const rows = await queryRows<{ user_id: string; balance: string | number }>(
    sql`select user_id, coalesce(sum(tokens),0)::bigint as balance from token_credit_ledger
      where user_id in (${sql.join(userIds.map((id) => sql`${id}::uuid`), sql`,`)}) group by user_id`,
  );
  for (const row of rows) result.set(row.user_id, Number(row.balance));
  return result;
}

/**
 * Adds tokens to a user's balance exactly once per `reference`.
 * Returns true if this call created the entry, false if it already existed.
 */
export async function grantCreditTokens(input: {
  userId: string;
  tokens: number;
  kind: CreditGrantKind;
  reference: string;
  note?: string | null;
  actorId?: string | null;
}): Promise<boolean> {
  if (!Number.isSafeInteger(input.tokens) || input.tokens < 1 || input.tokens > MAX_CREDIT_GRANT_TOKENS) {
    throw new Error("Invalid credit token amount");
  }
  if (!input.reference.trim()) throw new Error("Credit reference is required");
  const rows = await queryRows<{ id: string }>(sql`insert into token_credit_ledger(user_id,tokens,kind,reference,note,created_by)
    values(${input.userId}::uuid,${input.tokens},${input.kind},${input.reference},${input.note ?? null},${input.actorId ?? null}::uuid)
    on conflict (reference) do nothing returning id`);
  return rows.length > 0;
}

/**
 * One-time conversion of the legacy `userQuotas[userId].bonusTokens` (which used to raise
 * every rolling window permanently) into a consumable ledger balance of the same size.
 */
export async function convertLegacyBonus(userId: string): Promise<void> {
  const entry = getPlatformConfig().userQuotas[userId];
  const bonus = entry?.bonusTokens ?? 0;
  if (!Number.isSafeInteger(bonus) || bonus <= 0) return;
  await grantCreditTokens({
    userId,
    tokens: Math.min(bonus, MAX_CREDIT_GRANT_TOKENS),
    kind: "legacy_bonus",
    reference: `legacy_bonus:${userId}`,
    note: "Converted from legacy per-window bonus tokens",
  });
  const cfg = structuredClone(getPlatformConfig());
  const current = cfg.userQuotas[userId];
  if (current) {
    cfg.userQuotas[userId] = { ...current, bonusTokens: 0 };
    savePlatformConfig(cfg);
  }
}
