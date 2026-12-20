import { and, eq, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getRuntimeUsdToToman } from "@/lib/platform/settings-store";

export const AVALAI_RECONCILE_DELAY_SECONDS = 30;
const AVALAI_LOOKUP_BATCH_SIZE = 20;

export interface AvalaiTransactionLookupItem {
  id: string;
  costUsd: number;
}

export interface AvalaiReconcileSummary {
  checked: number;
  updated: number;
  skipped: number;
}

function parseCostUsd(entry: Record<string, unknown>): number | null {
  for (const key of ["cost_usd", "total_cost", "cost", "usd_cost", "amount_usd"]) {
    const val = entry[key];
    if (typeof val === "number" && Number.isFinite(val) && val >= 0) return val;
    if (typeof val === "string" && val.trim() !== "") {
      const parsed = Number(val);
      if (Number.isFinite(parsed) && parsed >= 0) return parsed;
    }
  }
  return null;
}

function parseTransactionId(entry: Record<string, unknown>): string | null {
  for (const key of ["id", "request_id", "transaction_id", "avalai_request_id"]) {
    const val = entry[key];
    if (typeof val === "string" && val.trim().length > 0) return val.trim();
  }
  return null;
}

/**
 * Calls `POST https://api.avalai.ir/user/v1/transactions/lookup` for a batch of
 * `avalai-request-id` values and extracts exact USD costs.
 */
export async function lookupAvalaiTransactions(
  transactionIds: string[],
  options?: { apiKey?: string; baseUrl?: string; signal?: AbortSignal },
): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (transactionIds.length === 0) return result;

  const apiKey = options?.apiKey?.trim() || process.env.AVALAI_API_KEY?.trim();
  if (!apiKey) return result;

  const baseUrl = (
    options?.baseUrl?.trim() ||
    process.env.AVALAI_BASE_URL?.trim() ||
    "https://api.avalai.ir"
  ).replace(/\/+$/, "");

  const response = await fetch(`${baseUrl}/user/v1/transactions/lookup`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ transaction_ids: transactionIds }),
    signal: options?.signal ?? AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    throw new Error(`AvalAI transactions lookup failed: HTTP ${response.status}`);
  }

  const payload = (await response.json()) as unknown;
  const rows: unknown[] = Array.isArray(payload)
    ? payload
    : Array.isArray((payload as { transactions?: unknown })?.transactions)
      ? (payload as { transactions: unknown[] }).transactions
      : Array.isArray((payload as { data?: unknown })?.data)
        ? (payload as { data: unknown[] }).data
        : [];

  for (const item of rows) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const id = parseTransactionId(record);
    const costUsd = parseCostUsd(record);
    if (id && costUsd !== null) {
      result.set(id, costUsd);
    }
  }

  return result;
}

/**
 * Background reconciliation job (30s delayed):
 * Queries unreconciled `usage_records` logged via `litellm` that are at least 30 seconds old,
 * fetches exact USD cost from AvalAI, converts to Toman using runtime `USD_TO_TOMAN`,
 * and updates `reconciled_cost_usd_micros`, `reconciled_cost_toman`, and `reconciled_at`.
 */
export async function reconcilePendingAvalaiCosts(options?: {
  apiKey?: string;
  baseUrl?: string;
  usdToToman?: number;
  delaySeconds?: number;
  signal?: AbortSignal;
}): Promise<AvalaiReconcileSummary> {
  const apiKey = options?.apiKey?.trim() || process.env.AVALAI_API_KEY?.trim();
  if (!apiKey) {
    return { checked: 0, updated: 0, skipped: 0 };
  }

  const delaySeconds = options?.delaySeconds ?? AVALAI_RECONCILE_DELAY_SECONDS;
  const cutoff = new Date(Date.now() - delaySeconds * 1000);

  const pending = await db()
    .select({
      id: schema.usageRecords.id,
      providerRequestId: schema.usageRecords.providerRequestId,
    })
    .from(schema.usageRecords)
    .where(
      and(
        eq(schema.usageRecords.gateway, "litellm"),
        isNotNull(schema.usageRecords.providerRequestId),
        isNull(schema.usageRecords.reconciledAt),
        lte(schema.usageRecords.createdAt, cutoff),
      ),
    )
    .limit(AVALAI_LOOKUP_BATCH_SIZE);

  if (pending.length === 0) {
    return { checked: 0, updated: 0, skipped: 0 };
  }

  const ids = Array.from(
    new Set(
      pending
        .map((row) => row.providerRequestId)
        .filter((id): id is string => Boolean(id)),
    ),
  );

  const costMap = await lookupAvalaiTransactions(ids, {
    apiKey,
    baseUrl: options?.baseUrl,
    signal: options?.signal,
  });

  const usdToToman =
    options?.usdToToman ??
    (await getRuntimeUsdToToman().catch(() => Number(process.env.USD_TO_TOMAN || 80_000)));

  let updated = 0;
  let skipped = 0;
  const now = new Date();

  for (const row of pending) {
    const reqId = row.providerRequestId;
    if (!reqId || !costMap.has(reqId)) {
      skipped += 1;
      continue;
    }
    const costUsd = costMap.get(reqId)!;
    const costUsdMicros = Math.round(costUsd * 1_000_000);
    const costToman = Math.max(0, Math.round(costUsd * usdToToman));

    await db()
      .update(schema.usageRecords)
      .set({
        reconciledCostUsdMicros: costUsdMicros,
        reconciledCostToman: costToman,
        reconciledAt: now,
      })
      .where(
        and(
          eq(schema.usageRecords.id, row.id),
          isNull(schema.usageRecords.reconciledAt),
        ),
      );
    updated += 1;
  }

  return { checked: pending.length, updated, skipped };
}

/**
 * Helper to persist cached/thinking token metrics & AvalAI request ID onto a usage record
 * by reservation ID (non-blocking, safe if record does not exist).
 */
export async function attachGatewayUsageMetrics(
  reservationId: string,
  metrics: {
    cachedInputTokens?: number;
    cacheWriteTokens?: number;
    thinkingTokens?: number;
    providerRequestId?: string | null;
    gateway?: string;
  },
): Promise<void> {
  if (!reservationId) return;
  await db()
    .update(schema.usageRecords)
    .set({
      ...(typeof metrics.cachedInputTokens === "number"
        ? { cachedInputTokens: metrics.cachedInputTokens }
        : {}),
      ...(typeof metrics.cacheWriteTokens === "number"
        ? { cacheWriteTokens: metrics.cacheWriteTokens }
        : {}),
      ...(typeof metrics.thinkingTokens === "number"
        ? { thinkingTokens: metrics.thinkingTokens }
        : {}),
      ...(metrics.providerRequestId
        ? { providerRequestId: metrics.providerRequestId }
        : {}),
      ...(metrics.gateway ? { gateway: metrics.gateway } : {}),
    })
    .where(eq(schema.usageRecords.reservationId, sql`${reservationId}::uuid`));
}
