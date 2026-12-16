/**
 * In-memory circuit breaker for Arvan AI Gateway models.
 *
 * Prevents repeated wasted round-trips and user-facing failures when a gateway
 * model temporarily returns HTTP 404 ("model not available") or repeated 424
 * upstream dependency failures.
 *
 * - HTTP 404 opens the circuit immediately for 15 minutes (configurable via
 *   `ARVAN_MODEL_404_COOLDOWN_MS`).
 * - HTTP 424 opens the circuit after 3 consecutive failures for 10 minutes
 *   (configurable via `ARVAN_MODEL_424_THRESHOLD` and `ARVAN_MODEL_424_COOLDOWN_MS`).
 * - Transient gateway/transport failures (502, 503, 504, 599) open the circuit after 2
 *   consecutive failures for 5 minutes (`ARVAN_MODEL_TRANSIENT_THRESHOLD`, `ARVAN_MODEL_TRANSIENT_COOLDOWN_MS`).
 * - Any successful call clears the model's failure/cooldown state.
 * - After cooldown expires, the model naturally enters a Half-Open probe state.
 */

export interface ModelCooldownEntry {
  model: string;
  status: number;
  failures: number;
  openedAt: number;
  cooldownUntil: number;
}

const DEFAULT_404_COOLDOWN_MS = 15 * 60_000;
const DEFAULT_424_COOLDOWN_MS = 10 * 60_000;
const DEFAULT_424_THRESHOLD = 3;
const DEFAULT_TRANSIENT_COOLDOWN_MS = 5 * 60_000;
const DEFAULT_TRANSIENT_THRESHOLD = 2;

interface CircuitRecord {
  model: string;
  consecutive424: number;
  lastStatus: number;
  openedAt: number;
  cooldownUntil: number;
}

const circuits = new Map<string, CircuitRecord>();

function normalizeModelKey(model: string): string {
  return model.trim().toLowerCase();
}

function readPositiveInt(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function isModelInCooldown(model: string, now = Date.now()): boolean {
  const rec = circuits.get(normalizeModelKey(model));
  if (!rec) return false;
  return now < rec.cooldownUntil;
}

export function recordModelSuccess(model: string): void {
  circuits.delete(normalizeModelKey(model));
}

export function recordModelFailure(model: string, status: number, now = Date.now()): boolean {
  const trimmed = model.trim();
  if (!trimmed) return false;
  const key = normalizeModelKey(trimmed);

  if (status === 404) {
    const cooldownMs = readPositiveInt(process.env.ARVAN_MODEL_404_COOLDOWN_MS, DEFAULT_404_COOLDOWN_MS);
    const prev = circuits.get(key);
    circuits.set(key, {
      model: trimmed,
      consecutive424: (prev?.consecutive424 ?? 0) + 1,
      lastStatus: 404,
      openedAt: now,
      cooldownUntil: now + cooldownMs,
    });
    return true;
  }

  if (status === 424) {
    const threshold = readPositiveInt(process.env.ARVAN_MODEL_424_THRESHOLD, DEFAULT_424_THRESHOLD);
    const cooldownMs = readPositiveInt(process.env.ARVAN_MODEL_424_COOLDOWN_MS, DEFAULT_424_COOLDOWN_MS);
    const prev = circuits.get(key);
    const nextCount = (prev?.consecutive424 ?? 0) + 1;
    const opened = nextCount >= threshold;
    circuits.set(key, {
      model: trimmed,
      consecutive424: nextCount,
      lastStatus: 424,
      openedAt: opened ? now : (prev?.openedAt ?? 0),
      cooldownUntil: opened ? now + cooldownMs : (prev?.cooldownUntil ?? 0),
    });
    return opened;
  }

  if (status === 502 || status === 503 || status === 504 || status === 599) {
    const threshold = readPositiveInt(process.env.ARVAN_MODEL_TRANSIENT_THRESHOLD, DEFAULT_TRANSIENT_THRESHOLD);
    const cooldownMs = readPositiveInt(process.env.ARVAN_MODEL_TRANSIENT_COOLDOWN_MS, DEFAULT_TRANSIENT_COOLDOWN_MS);
    const prev = circuits.get(key);
    const nextCount = (prev?.consecutive424 ?? 0) + 1;
    const opened = nextCount >= threshold;
    circuits.set(key, {
      model: trimmed,
      consecutive424: nextCount,
      lastStatus: status,
      openedAt: opened ? now : (prev?.openedAt ?? 0),
      cooldownUntil: opened ? now + cooldownMs : (prev?.cooldownUntil ?? 0),
    });
    return opened;
  }

  return false;
}

export function getActiveModelCooldowns(now = Date.now()): ModelCooldownEntry[] {
  const out: ModelCooldownEntry[] = [];
  for (const rec of circuits.values()) {
    if (now < rec.cooldownUntil) {
      out.push({
        model: rec.model,
        status: rec.lastStatus,
        failures: rec.consecutive424,
        openedAt: rec.openedAt,
        cooldownUntil: rec.cooldownUntil,
      });
    }
  }
  return out;
}

export function resetModelCircuitBreaker(): void {
  circuits.clear();
}
