import Redis from "ioredis";

export const MAX_AGENT_LOOP_ITERATIONS = 12;
export const MAX_CONSECUTIVE_BUILD_FAILURES = 3;
export const LOOP_GUARD_TTL_SECONDS = 30 * 60; // 30 minutes

export type LoopGuardErrorCode =
  | "max_iterations_exceeded"
  | "consecutive_build_failures";

export class LoopGuardError extends Error {
  readonly status = 429;
  readonly code: LoopGuardErrorCode;
  readonly iterations: number;
  readonly consecutiveBuildFailures: number;

  constructor(
    code: LoopGuardErrorCode,
    message: string,
    stats: { iterations: number; consecutiveBuildFailures: number },
  ) {
    super(message);
    this.name = "LoopGuardError";
    this.code = code;
    this.iterations = stats.iterations;
    this.consecutiveBuildFailures = stats.consecutiveBuildFailures;
  }
}

export interface LoopGuardState {
  iterations: number;
  consecutiveBuildFailures: number;
}

export interface LoopGuardStore {
  incrementIteration(key: string, ttlSeconds: number): Promise<LoopGuardState>;
  recordBuildFailure(key: string, ttlSeconds: number): Promise<LoopGuardState>;
  resetBuildFailures(key: string, ttlSeconds: number): Promise<LoopGuardState>;
  getState(key: string): Promise<LoopGuardState>;
  clear(key: string): Promise<void>;
}

export function loopGuardKey(projectId: string, promptId: string): string {
  const safeProject = projectId.replace(/[^a-zA-Z0-9_-]/g, "");
  const safePrompt = promptId.replace(/[^a-zA-Z0-9_-]/g, "");
  return `agent_loop:${safeProject}:${safePrompt}`;
}

/** Deterministic in-memory fallback store used in unit tests and when REDIS_URL is unset. */
export class InMemoryLoopGuardStore implements LoopGuardStore {
  private readonly entries = new Map<
    string,
    { iterations: number; consecutiveBuildFailures: number; expiresAt: number }
  >();

  private readEntry(key: string) {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.entries.delete(key);
      return null;
    }
    return entry;
  }

  async incrementIteration(key: string, ttlSeconds: number): Promise<LoopGuardState> {
    const existing = this.readEntry(key) ?? {
      iterations: 0,
      consecutiveBuildFailures: 0,
      expiresAt: Date.now() + ttlSeconds * 1000,
    };
    existing.iterations += 1;
    existing.expiresAt = Date.now() + ttlSeconds * 1000;
    this.entries.set(key, existing);
    return {
      iterations: existing.iterations,
      consecutiveBuildFailures: existing.consecutiveBuildFailures,
    };
  }

  async recordBuildFailure(key: string, ttlSeconds: number): Promise<LoopGuardState> {
    const existing = this.readEntry(key) ?? {
      iterations: 0,
      consecutiveBuildFailures: 0,
      expiresAt: Date.now() + ttlSeconds * 1000,
    };
    existing.consecutiveBuildFailures += 1;
    existing.expiresAt = Date.now() + ttlSeconds * 1000;
    this.entries.set(key, existing);
    return {
      iterations: existing.iterations,
      consecutiveBuildFailures: existing.consecutiveBuildFailures,
    };
  }

  async resetBuildFailures(key: string, ttlSeconds: number): Promise<LoopGuardState> {
    const existing = this.readEntry(key) ?? {
      iterations: 0,
      consecutiveBuildFailures: 0,
      expiresAt: Date.now() + ttlSeconds * 1000,
    };
    existing.consecutiveBuildFailures = 0;
    existing.expiresAt = Date.now() + ttlSeconds * 1000;
    this.entries.set(key, existing);
    return {
      iterations: existing.iterations,
      consecutiveBuildFailures: existing.consecutiveBuildFailures,
    };
  }

  async getState(key: string): Promise<LoopGuardState> {
    const entry = this.readEntry(key);
    return {
      iterations: entry?.iterations ?? 0,
      consecutiveBuildFailures: entry?.consecutiveBuildFailures ?? 0,
    };
  }

  async clear(key: string): Promise<void> {
    this.entries.delete(key);
  }
}

class RedisLoopGuardStore implements LoopGuardStore {
  constructor(private readonly redis: Redis) {}

  async incrementIteration(key: string, ttlSeconds: number): Promise<LoopGuardState> {
    const multi = this.redis.multi();
    multi.hincrby(key, "iterations", 1);
    multi.hget(key, "build_failures");
    multi.expire(key, ttlSeconds);
    const results = await multi.exec();
    const iterations = Number(results?.[0]?.[1] ?? 1);
    const consecutiveBuildFailures = Number(results?.[1]?.[1] ?? 0);
    return { iterations, consecutiveBuildFailures };
  }

  async recordBuildFailure(key: string, ttlSeconds: number): Promise<LoopGuardState> {
    const multi = this.redis.multi();
    multi.hget(key, "iterations");
    multi.hincrby(key, "build_failures", 1);
    multi.expire(key, ttlSeconds);
    const results = await multi.exec();
    const iterations = Number(results?.[0]?.[1] ?? 0);
    const consecutiveBuildFailures = Number(results?.[1]?.[1] ?? 1);
    return { iterations, consecutiveBuildFailures };
  }

  async resetBuildFailures(key: string, ttlSeconds: number): Promise<LoopGuardState> {
    const multi = this.redis.multi();
    multi.hget(key, "iterations");
    multi.hset(key, "build_failures", "0");
    multi.expire(key, ttlSeconds);
    const results = await multi.exec();
    const iterations = Number(results?.[0]?.[1] ?? 0);
    return { iterations, consecutiveBuildFailures: 0 };
  }

  async getState(key: string): Promise<LoopGuardState> {
    const data = await this.redis.hgetall(key);
    return {
      iterations: Number(data.iterations ?? 0),
      consecutiveBuildFailures: Number(data.build_failures ?? 0),
    };
  }

  async clear(key: string): Promise<void> {
    await this.redis.del(key);
  }
}

const memoryFallbackStore = new InMemoryLoopGuardStore();
let sharedRedisClient: Redis | null = null;
let sharedRedisUrl: string | null = null;

function getDefaultStore(): LoopGuardStore {
  const redisUrl = process.env.REDIS_URL?.trim();
  if (!redisUrl) return memoryFallbackStore;
  if (!sharedRedisClient || sharedRedisUrl !== redisUrl) {
    sharedRedisUrl = redisUrl;
    sharedRedisClient = new Redis(redisUrl, {
      maxRetriesPerRequest: 2,
      enableOfflineQueue: false,
      lazyConnect: true,
    });
    sharedRedisClient.on("error", () => {
      // Fail safely to in-memory store on transient Redis errors.
    });
  }
  return new RedisLoopGuardStore(sharedRedisClient);
}

/**
 * Enforces the Agent Loop Guard before each LLM or tool iteration.
 * Blocks on the 13th iteration (`> 12`) or if 3 consecutive build failures have already occurred.
 */
export async function assertAndIncrementLoopIteration(
  projectId: string,
  promptId: string,
  store?: LoopGuardStore,
): Promise<LoopGuardState> {
  const activeStore = store ?? getDefaultStore();
  const key = loopGuardKey(projectId, promptId);

  let state: LoopGuardState;
  try {
    state = await activeStore.incrementIteration(key, LOOP_GUARD_TTL_SECONDS);
  } catch {
    state = await memoryFallbackStore.incrementIteration(key, LOOP_GUARD_TTL_SECONDS);
  }

  if (state.consecutiveBuildFailures >= MAX_CONSECUTIVE_BUILD_FAILURES) {
    throw new LoopGuardError(
      "consecutive_build_failures",
      "اجرای خودکار پس از ۳ خطای متوالی ساخت متوقف شد. لطفاً جزئیات خطا را بررسی کرده یا درخواست خود را شفاف‌تر ارسال کنید.",
      state,
    );
  }

  if (state.iterations > MAX_AGENT_LOOP_ITERATIONS) {
    throw new LoopGuardError(
      "max_iterations_exceeded",
      "سقف مجاز تکرار هوشمند برای این درخواست (۱۲ مرحله) به پایان رسید. لطفاً تغییر مورد نظر را به گام‌های کوچک‌تر تقسیم کرده و دوباره تلاش کنید.",
      state,
    );
  }

  return state;
}

/**
 * Records a build/verification outcome for the active prompt loop.
 * Resets the consecutive failure counter on success; halts on the 3rd consecutive failure.
 */
export async function recordLoopBuildOutcome(
  projectId: string,
  promptId: string,
  passed: boolean,
  store?: LoopGuardStore,
): Promise<LoopGuardState> {
  const activeStore = store ?? getDefaultStore();
  const key = loopGuardKey(projectId, promptId);

  let state: LoopGuardState;
  try {
    state = passed
      ? await activeStore.resetBuildFailures(key, LOOP_GUARD_TTL_SECONDS)
      : await activeStore.recordBuildFailure(key, LOOP_GUARD_TTL_SECONDS);
  } catch {
    state = passed
      ? await memoryFallbackStore.resetBuildFailures(key, LOOP_GUARD_TTL_SECONDS)
      : await memoryFallbackStore.recordBuildFailure(key, LOOP_GUARD_TTL_SECONDS);
  }

  if (!passed && state.consecutiveBuildFailures >= MAX_CONSECUTIVE_BUILD_FAILURES) {
    throw new LoopGuardError(
      "consecutive_build_failures",
      "اجرای خودکار پس از ۳ خطای متوالی ساخت متوقف شد. برای جلوگیری از مصرف بی‌رویهٔ اعتبار، لطفاً خطای ساخت را بررسی کرده و با راهنمایی دقیق‌تر ادامه دهید.",
      state,
    );
  }

  return state;
}

export async function getLoopGuardState(
  projectId: string,
  promptId: string,
  store?: LoopGuardStore,
): Promise<LoopGuardState> {
  const activeStore = store ?? getDefaultStore();
  const key = loopGuardKey(projectId, promptId);
  try {
    return await activeStore.getState(key);
  } catch {
    return memoryFallbackStore.getState(key);
  }
}

export async function resetLoopGuard(
  projectId: string,
  promptId: string,
  store?: LoopGuardStore,
): Promise<void> {
  const activeStore = store ?? getDefaultStore();
  const key = loopGuardKey(projectId, promptId);
  try {
    await activeStore.clear(key);
  } catch {
    await memoryFallbackStore.clear(key);
  }
}
