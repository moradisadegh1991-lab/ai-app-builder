import { env } from "../env";
import { parseAdaptiveModelAllowlist } from "./adaptive-routing";
import { ARVAN_VERIFIED_MODELS, arvanDefaultModels, isRetiredArvanAutoRoute } from "./arvan-reference";

export interface ArvanCatalogSyncSnapshot {
  source: "live" | "cache" | "unconfigured" | "error";
  checkedAt: string | null;
  expiresAt: number;
  totalGatewayModels: number;
  trackedModels: string[];
  availableModels: string[];
  missingModels: string[];
  error?: string;
}

const DEFAULT_CATALOG_SYNC_TTL_MS = 15 * 60_000;
const CATALOG_FETCH_TIMEOUT_MS = 5_000;

interface CachedCatalog {
  checkedAtMs: number;
  expiresAt: number;
  gatewayModelSet: Set<string>;
  totalGatewayModels: number;
}

let cachedCatalog: CachedCatalog | null = null;
let inFlightSync: Promise<ArvanCatalogSyncSnapshot> | null = null;

function readPositiveInt(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function normalizeModelId(id: string): string {
  return id.trim().toLowerCase();
}

export function trackedArvanModels(): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const candidates = [
    ...Object.values(arvanDefaultModels),
    ...parseAdaptiveModelAllowlist(),
    ...Object.keys(ARVAN_VERIFIED_MODELS),
  ];
  for (const raw of candidates) {
    const id = raw.trim();
    if (!id || isRetiredArvanAutoRoute(id)) continue;
    const key = normalizeModelId(id);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(id);
  }
  return out;
}

function buildSnapshotFromCache(cache: CachedCatalog, source: "live" | "cache"): ArvanCatalogSyncSnapshot {
  const tracked = trackedArvanModels();
  const availableModels: string[] = [];
  const missingModels: string[] = [];
  for (const model of tracked) {
    if (cache.gatewayModelSet.has(normalizeModelId(model))) {
      availableModels.push(model);
    } else {
      missingModels.push(model);
    }
  }
  return {
    source,
    checkedAt: new Date(cache.checkedAtMs).toISOString(),
    expiresAt: cache.expiresAt,
    totalGatewayModels: cache.totalGatewayModels,
    trackedModels: tracked,
    availableModels,
    missingModels,
  };
}

/**
 * Pure synchronous read of the cached `/v1/models` snapshot (never makes a network call).
 * Returns `null` if no successful catalog sync has occurred yet or if the cache expired.
 */
export function getCachedArvanCatalogSnapshot(now = Date.now()): ArvanCatalogSyncSnapshot | null {
  if (!cachedCatalog || now >= cachedCatalog.expiresAt) return null;
  return buildSnapshotFromCache(cachedCatalog, "cache");
}

/**
 * Returns `true` only when a fresh `/v1/models` catalog snapshot exists and explicitly
 * omits the given model ID. Fails open (`false`) when no snapshot is cached.
 */
export function isModelMissingFromCachedCatalog(model: string, now = Date.now()): boolean {
  if (!cachedCatalog || now >= cachedCatalog.expiresAt) return false;
  const trimmed = model.trim();
  if (!trimmed) return false;
  return !cachedCatalog.gatewayModelSet.has(normalizeModelId(trimmed));
}

/**
 * Performs a zero-token `GET /v1/models` sync against the configured Arvan AI Gateway.
 * Cached for 15 minutes (`ARVAN_CATALOG_SYNC_TTL_MS`) unless `forceRefresh` is true.
 * Never throws: returns a safe status snapshot on network/config errors.
 */
export async function syncArvanCatalog(options?: {
  forceRefresh?: boolean;
  now?: number;
}): Promise<ArvanCatalogSyncSnapshot> {
  const now = options?.now ?? Date.now();
  const baseUrl = env.aiGatewayBaseUrl()?.trim().replace(/\/+$/, "");
  const apiKey = env.aiGatewayKey()?.trim();
  const isArvan = (process.env.AI_GATEWAY_KIND ?? "").trim().toLowerCase() === "arvan";

  if (!isArvan || !baseUrl || !apiKey) {
    return {
      source: "unconfigured",
      checkedAt: null,
      expiresAt: 0,
      totalGatewayModels: 0,
      trackedModels: trackedArvanModels(),
      availableModels: [],
      missingModels: [],
    };
  }

  if (!options?.forceRefresh && cachedCatalog && now < cachedCatalog.expiresAt) {
    return buildSnapshotFromCache(cachedCatalog, "cache");
  }

  if (inFlightSync && !options?.forceRefresh) {
    return inFlightSync;
  }

  const run = (async (): Promise<ArvanCatalogSyncSnapshot> => {
    try {
      const response = await fetch(`${baseUrl}/models`, {
        method: "GET",
        headers: {
          authorization: `apikey ${apiKey.replace(/^apikey\s+/i, "")}`,
        },
        signal: AbortSignal.timeout(CATALOG_FETCH_TIMEOUT_MS),
        cache: "no-store",
      });
      if (!response.ok) {
        return {
          source: "error",
          checkedAt: cachedCatalog ? new Date(cachedCatalog.checkedAtMs).toISOString() : null,
          expiresAt: cachedCatalog?.expiresAt ?? 0,
          totalGatewayModels: cachedCatalog?.totalGatewayModels ?? 0,
          trackedModels: trackedArvanModels(),
          availableModels: cachedCatalog ? buildSnapshotFromCache(cachedCatalog, "cache").availableModels : [],
          missingModels: cachedCatalog ? buildSnapshotFromCache(cachedCatalog, "cache").missingModels : [],
          error: `HTTP ${response.status}`,
        };
      }
      const payload = (await response.json()) as { data?: Array<{ id?: unknown }> };
      const ids = Array.isArray(payload?.data)
        ? payload.data
            .map((item) => (typeof item?.id === "string" ? item.id.trim() : ""))
            .filter(Boolean)
        : [];
      const ttlMs = readPositiveInt(process.env.ARVAN_CATALOG_SYNC_TTL_MS, DEFAULT_CATALOG_SYNC_TTL_MS);
      cachedCatalog = {
        checkedAtMs: now,
        expiresAt: now + ttlMs,
        gatewayModelSet: new Set(ids.map(normalizeModelId)),
        totalGatewayModels: ids.length,
      };
      return buildSnapshotFromCache(cachedCatalog, "live");
    } catch (error) {
      return {
        source: "error",
        checkedAt: cachedCatalog ? new Date(cachedCatalog.checkedAtMs).toISOString() : null,
        expiresAt: cachedCatalog?.expiresAt ?? 0,
        totalGatewayModels: cachedCatalog?.totalGatewayModels ?? 0,
        trackedModels: trackedArvanModels(),
        availableModels: cachedCatalog ? buildSnapshotFromCache(cachedCatalog, "cache").availableModels : [],
        missingModels: cachedCatalog ? buildSnapshotFromCache(cachedCatalog, "cache").missingModels : [],
        error: error instanceof Error ? error.message.slice(0, 160) : "catalog fetch failed",
      };
    } finally {
      inFlightSync = null;
    }
  })();

  inFlightSync = run;
  return run;
}

export function resetArvanCatalogSyncCache(): void {
  cachedCatalog = null;
  inFlightSync = null;
}
