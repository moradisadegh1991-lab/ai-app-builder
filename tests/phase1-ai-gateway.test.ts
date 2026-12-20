import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";
import {
  STATIC_PERSIAN_RTL_SYSTEM_PROMPT,
  buildCachedMessages,
  callLiteLLM,
  parseExactTokenUsage,
  selectModelTier,
} from "../src/ai/router";
import {
  InMemoryLoopGuardStore,
  LoopGuardError,
  MAX_AGENT_LOOP_ITERATIONS,
  assertAndIncrementLoopIteration,
  recordLoopBuildOutcome,
} from "../src/ai/loop-guard";

const h = vi.hoisted(() => ({
  database: null as unknown,
}));

vi.mock("../src/lib/db", async () => ({
  db: () => h.database,
  schema: await import("../src/lib/db/schema"),
}));

import { reconcilePendingAvalaiCosts } from "../src/ai/reconcile-avalai";

describe("Phase 1: 3-Tier Smart Model Router (selectModelTier)", () => {
  it("routes forced premium requests to tier-premium (weight 2.5)", () => {
    const decision = selectModelTier({
      prompt: "رنگ دکمه را آبی کن",
      forcePremium: true,
    });
    expect(decision.tier).toBe("tier-premium");
    expect(decision.creditWeight).toBe(2.5);
    expect(decision.reason).toBe("user_forced_premium");
  });

  it("auto-escalates to tier-premium (weight 2.0) after 2+ consecutive build errors", () => {
    const decision = selectModelTier({
      prompt: "Fix TypeScript compilation error in checkout page",
      consecutiveBuildErrors: 2,
    });
    expect(decision.tier).toBe("tier-premium");
    expect(decision.creditWeight).toBe(2.0);
    expect(decision.reason).toBe("build_error_escalation");
  });

  it("routes short (<180 chars) Persian and English UI/text/style edits to tier-fast (weight 0.5)", () => {
    const persianEdit = selectModelTier({
      prompt: "رنگ دکمه اصلی را سبز زمردی کن و فونت تیتر را کمی بزرگ‌تر کن",
    });
    expect(persianEdit.tier).toBe("tier-fast");
    expect(persianEdit.creditWeight).toBe(0.5);
    expect(persianEdit.reason).toBe("short_ui_edit");

    const englishEdit = selectModelTier({
      prompt: "Increase button padding and change heading color to slate-900",
    });
    expect(englishEdit.tier).toBe("tier-fast");
    expect(englishEdit.creditWeight).toBe(0.5);
    expect(englishEdit.reason).toBe("short_ui_edit");
  });

  it("keeps backend/auth/database prompts and full-stack generation on tier-standard (weight 1.0)", () => {
    const shortBackend = selectModelTier({
      prompt: "اضافه کردن درگاه پرداخت زرین‌پال و جدول سفارش‌ها در دیتابیس",
    });
    expect(shortBackend.tier).toBe("tier-standard");
    expect(shortBackend.creditWeight).toBe(1.0);

    const longPrompt = selectModelTier({
      prompt: "رنگ دکمه را تغییر بده ".repeat(20),
    });
    expect(longPrompt.tier).toBe("tier-standard");
    expect(longPrompt.creditWeight).toBe(1.0);
  });
});

describe("Phase 1: Prompt Caching Prefix Stability (buildCachedMessages)", () => {
  it("produces a >2,000-token static Persian-First RTL system prompt with zero dynamic timestamps", () => {
    // Roughly 4 chars/token -> >8,000 chars guarantees >2,000 tokens
    expect(STATIC_PERSIAN_RTL_SYSTEM_PROMPT.length).toBeGreaterThan(8_000);
    expect(STATIC_PERSIAN_RTL_SYSTEM_PROMPT).toContain('lang="fa" dir="rtl"');
    expect(STATIC_PERSIAN_RTL_SYSTEM_PROMPT).toContain("Vazirmatn");
    expect(STATIC_PERSIAN_RTL_SYSTEM_PROMPT).toContain("SURGICAL PATCH / DIFF");

    const isoTimestampRe = /\b20\d{2}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2})?/;
    expect(isoTimestampRe.test(STATIC_PERSIAN_RTL_SYSTEM_PROMPT)).toBe(false);

    const m1 = buildCachedMessages({
      codebaseSnapshot: [
        { path: "src/b.tsx", content: "export const B = 2;" },
        { path: "src/a.tsx", content: "export const A = 1;" },
      ],
      userPrompt: "عنوان صفحه را به فروشگاه آنلاین تغییر بده",
      dynamicContext: "Current time: 2026-12-20T17:15:00Z | Request: req-123",
    });

    const m2 = buildCachedMessages({
      codebaseSnapshot: [
        { path: "src/a.tsx", content: "export const A = 1;" },
        { path: "src/b.tsx", content: "export const B = 2;" },
      ],
      userPrompt: "دکمه ثبت سفارش را بزرگ‌تر کن",
      dynamicContext: "Current time: 2026-12-20T18:45:00Z | Request: req-999",
    });

    expect(m1).toHaveLength(3);
    expect(m2).toHaveLength(3);

    // Cached system prefix & deterministic sorted snapshot are byte-for-byte identical
    expect(m1[0]).toEqual(m2[0]);
    expect(m1[1]).toEqual(m2[1]);

    // Both cached blocks carry cache_control: { type: "ephemeral" }
    expect(Array.isArray(m1[0]?.content)).toBe(true);
    expect((m1[0]?.content as Array<{ cache_control?: unknown }>)[0]?.cache_control).toEqual({
      type: "ephemeral",
    });
    expect((m1[1]?.content as Array<{ cache_control?: unknown }>)[0]?.cache_control).toEqual({
      type: "ephemeral",
    });

    // Dynamic timestamp & request ID exist ONLY in the final user message, never in cached blocks
    const cachedText = JSON.stringify([m1[0], m1[1]]);
    expect(cachedText).not.toContain("2026-12-20");
    expect(cachedText).not.toContain("req-123");
    expect(m1[2]?.role).toBe("user");
    expect(String(m1[2]?.content)).toContain("req-123");
  });
});

describe("Phase 1: Redis-Backed Loop Guard", () => {
  it("permits iterations 1..12 and blocks on the 13th iteration with a Persian error", async () => {
    const store = new InMemoryLoopGuardStore();
    for (let i = 1; i <= MAX_AGENT_LOOP_ITERATIONS; i++) {
      const state = await assertAndIncrementLoopIteration("proj-1", "prompt-1", store);
      expect(state.iterations).toBe(i);
    }

    await expect(
      assertAndIncrementLoopIteration("proj-1", "prompt-1", store),
    ).rejects.toSatisfy((err: unknown) => {
      return (
        err instanceof LoopGuardError &&
        err.status === 429 &&
        err.code === "max_iterations_exceeded" &&
        err.iterations === 13 &&
        err.message.includes("۱۲")
      );
    });
  });

  it("halts on 3 consecutive build failures and resets counter on success", async () => {
    const store = new InMemoryLoopGuardStore();
    await recordLoopBuildOutcome("proj-2", "prompt-2", false, store);
    await recordLoopBuildOutcome("proj-2", "prompt-2", false, store);
    // A passing build resets consecutive failures
    const reset = await recordLoopBuildOutcome("proj-2", "prompt-2", true, store);
    expect(reset.consecutiveBuildFailures).toBe(0);

    await recordLoopBuildOutcome("proj-2", "prompt-2", false, store);
    await recordLoopBuildOutcome("proj-2", "prompt-2", false, store);
    await expect(
      recordLoopBuildOutcome("proj-2", "prompt-2", false, store),
    ).rejects.toSatisfy((err: unknown) => {
      return (
        err instanceof LoopGuardError &&
        err.code === "consecutive_build_failures" &&
        err.consecutiveBuildFailures === 3 &&
        err.message.includes("۳")
      );
    });
  });
});

describe("Phase 1: LiteLLM Client, Usage Parsing & AvalAI Cost Reconciliation", () => {
  let client: PGlite;
  let database: ReturnType<typeof drizzle<typeof schema>>;
  let user: schema.User;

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

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  beforeEach(async () => {
    await client.exec("DELETE FROM usage_records; DELETE FROM users;");
    [user] = await database
      .insert(schema.users)
      .values({ email: "gateway-test@example.com" })
      .returning();
  });

  it("parses cached tokens and counts thinking tokens at output token rate", () => {
    const anthropicStyle = parseExactTokenUsage({
      input_tokens: 4_000,
      cache_read_input_tokens: 3_200,
      cache_creation_input_tokens: 400,
      output_tokens: 1_000,
      thinking_tokens: 600,
    });
    expect(anthropicStyle.inputTokens).toBe(4_000);
    expect(anthropicStyle.cachedInputTokens).toBe(3_200);
    expect(anthropicStyle.cacheWriteTokens).toBe(400);
    expect(anthropicStyle.thinkingTokens).toBe(600);
    expect(anthropicStyle.billableOutputTokens).toBe(1_600);
    expect(anthropicStyle.totalTokens).toBe(5_600);
  });

  it("sends x-session-id, stream_options.include_usage, captures avalai-request-id, and streams SSE deltas", async () => {
    const ssePayload = [
      'data: {"model":"tier-fast","choices":[{"delta":{"content":"سلام "}}]}',
      'data: {"model":"tier-fast","choices":[{"delta":{"content":"دنیا"},"finish_reason":"stop"}],"usage":{"prompt_tokens":2500,"prompt_tokens_details":{"cached_tokens":2000},"completion_tokens":300,"completion_tokens_details":{"reasoning_tokens":100}}}',
      "data: [DONE]",
      "",
    ].join("\n");

    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      expect(headers["x-session-id"]).toBe("proj_abc123");
      const parsedBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      expect(parsedBody.model).toBe("tier-fast");
      expect(parsedBody.stream).toBe(true);
      expect(parsedBody.stream_options).toEqual({ include_usage: true });

      return new Response(ssePayload, {
        status: 200,
        headers: {
          "content-type": "text/event-stream",
          "avalai-request-id": "avalai_tx_987654",
        },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const deltas: string[] = [];
    const result = await callLiteLLM({
      projectId: "abc123",
      promptId: "p1",
      prompt: "رنگ دکمه را سبز کن",
      baseUrl: "http://litellm:4000/v1",
      apiKey: "sk-test",
      stream: true,
      loopGuardStore: new InMemoryLoopGuardStore(),
      onDelta: (d) => deltas.push(d),
    });

    expect(result.text).toBe("سلام دنیا");
    expect(deltas).toEqual(["سلام ", "دنیا"]);
    expect(result.avalaiRequestId).toBe("avalai_tx_987654");
    expect(result.usage.cachedInputTokens).toBe(2_000);
    expect(result.usage.thinkingTokens).toBe(100);
    expect(result.usage.outputTokens).toBe(300);
  });

  it("reconciles AvalAI transaction costs after the 30-second delay and skips fresh records", async () => {
    const oldDate = new Date(Date.now() - 60_000);
    const freshDate = new Date(Date.now() - 5_000);

    const [oldRow] = await database
      .insert(schema.usageRecords)
      .values({
        userId: user!.id,
        provider: "openai",
        model: "tier-standard",
        purpose: "code",
        inputTokens: 3_000,
        outputTokens: 800,
        cachedInputTokens: 2_400,
        thinkingTokens: 200,
        usedPlatformKey: true,
        gateway: "litellm",
        providerRequestId: "avalai_req_old_1",
        createdAt: oldDate,
      })
      .returning();

    const [freshRow] = await database
      .insert(schema.usageRecords)
      .values({
        userId: user!.id,
        provider: "openai",
        model: "tier-fast",
        purpose: "edit",
        inputTokens: 1_000,
        outputTokens: 200,
        usedPlatformKey: true,
        gateway: "litellm",
        providerRequestId: "avalai_req_fresh_2",
        createdAt: freshDate,
      })
      .returning();

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe("https://api.avalai.ir/user/v1/transactions/lookup");
      const body = JSON.parse(String(init?.body)) as { transaction_ids: string[] };
      expect(body.transaction_ids).toEqual(["avalai_req_old_1"]);
      return new Response(
        JSON.stringify({
          data: [{ id: "avalai_req_old_1", cost_usd: 0.0125 }],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const summary = await reconcilePendingAvalaiCosts({
      apiKey: "aa-test-key",
      usdToToman: 80_000,
    });
    expect(summary).toEqual({ checked: 1, updated: 1, skipped: 0 });

    const [updatedOld] = await database
      .select()
      .from(schema.usageRecords)
      .where(eq(schema.usageRecords.id, oldRow!.id));
    expect(updatedOld?.reconciledCostUsdMicros).toBe(12_500);
    expect(updatedOld?.reconciledCostToman).toBe(1_000);
    expect(updatedOld?.reconciledAt).toBeInstanceOf(Date);

    const [stillFresh] = await database
      .select()
      .from(schema.usageRecords)
      .where(eq(schema.usageRecords.id, freshRow!.id));
    expect(stillFresh?.reconciledAt).toBeNull();
  });
});
