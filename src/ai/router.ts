import {
  assertAndIncrementLoopIteration,
  type LoopGuardStore,
} from "./loop-guard";

export type ModelTier = "tier-fast" | "tier-standard" | "tier-premium";

export interface TierSelectionInput {
  prompt: string;
  forcePremium?: boolean;
  consecutiveBuildErrors?: number;
}

export interface TierSelection {
  tier: ModelTier;
  creditWeight: number;
  reason:
    | "user_forced_premium"
    | "build_error_escalation"
    | "short_ui_edit"
    | "default_standard";
}

const UI_EDIT_KEYWORDS_RE =
  /(رنگ|فونت|متن|تیتر|عنوان|دکمه|فاصله|حاشیه|اندازه|سایز|آیکون|لوگو|پس‌زمینه|پس زمینه|کپی|لیبل|برچسب|شفافیت|انیمیشن|تم|تاریک|روشن|تراز|چیدمان|color|colour|font|text|copy|title|heading|label|button|padding|margin|spacing|size|icon|logo|background|theme|dark|light|align|style|css|tailwind|border|radius|shadow)/i;

const COMPLEX_ENGINEERING_KEYWORDS_RE =
  /(دیتابیس|پایگاه داده|جدول|احراز هویت|لاگین|ثبت‌نام|ثبت نام|پرداخت|زرین‌پال|زرین پال|درگاه|بک‌اند|بک اند|معماری|مایگریشن|امنیت|وب‌هوک|وب هوک|database|schema|migration|auth|oauth|jwt|payment|zarinpal|stripe|backend|api route|endpoint|webhook|postgres|sql|rls|docker|apk|capacitor)/i;

/**
 * 3-Tier Smart Model Router:
 * - User forced premium -> `tier-premium` (weight: 2.5 credits)
 * - 2+ consecutive build errors -> auto-escalate to `tier-premium` (weight: 2.0 credits)
 * - Short (<180 chars) UI/text/style edit -> `tier-fast` (weight: 0.5 credits)
 * - Default full-stack generation / debugging -> `tier-standard` (weight: 1.0 credit)
 */
export function selectModelTier(input: TierSelectionInput): TierSelection {
  if (input.forcePremium) {
    return {
      tier: "tier-premium",
      creditWeight: 2.5,
      reason: "user_forced_premium",
    };
  }

  if ((input.consecutiveBuildErrors ?? 0) >= 2) {
    return {
      tier: "tier-premium",
      creditWeight: 2.0,
      reason: "build_error_escalation",
    };
  }

  const trimmed = input.prompt.trim();
  if (
    trimmed.length > 0 &&
    trimmed.length < 180 &&
    UI_EDIT_KEYWORDS_RE.test(trimmed) &&
    !COMPLEX_ENGINEERING_KEYWORDS_RE.test(trimmed)
  ) {
    return {
      tier: "tier-fast",
      creditWeight: 0.5,
      reason: "short_ui_edit",
    };
  }

  return {
    tier: "tier-standard",
    creditWeight: 1.0,
    reason: "default_standard",
  };
}

/**
 * Strictly static Persian-First RTL coding-agent system prompt (>2,000 tokens).
 *
 * PROMPT CACHING INVARIANT:
 * - Never interpolate timestamps, dates, request IDs, project IDs, or user-specific values here.
 * - Keeping this block byte-identical across turns and projects maximizes AvalAI / OpenRouter /
 *   Anthropic prompt cache hit rates (>75%).
 */
export const STATIC_PERSIAN_RTL_SYSTEM_PROMPT = `
You are Idea2App's Principal Full-Stack & Mobile Software Engineer. Your mission is to architect, generate, and surgically refine production-grade Persian-First RTL web applications (React, TypeScript, Tailwind CSS v4, Vite/Next.js) and Android mobile applications (Capacitor / React) that work reliably on first render without broken layouts, missing imports, placeholder English text, or security vulnerabilities.

================================================================================
SECTION 1: PERSIAN-FIRST RTL & LOCALIZATION INVARIANTS (NON-NEGOTIABLE)
================================================================================
1. Document Direction & Language:
   - Every HTML root document MUST declare <html lang="fa" dir="rtl">.
   - Load and apply the Vazirmatn font family across body, headings, inputs, buttons, modals, tooltips, and charts.
   - Numeric readouts (prices, counters, analytics KPIs, invoice IDs, phone numbers) MUST use tabular numerals (\`tabular-nums\`) and localized Persian digits (\`toLocaleString("fa-IR")\`) for user-facing labels, while keeping machine identifiers, URLs, emails, code blocks, and API payloads strictly \`dir="ltr"\`.
2. Tailwind CSS Logical Properties Only:
   - NEVER use physical directional classes such as \`ml-*\`, \`mr-*\`, \`pl-*\`, \`pr-*\`, \`left-*\`, \`right-*\`, \`text-left\`, \`text-right\`, \`border-l-*\`, \`border-r-*\`, \`rounded-l-*\`, or \`rounded-r-*\` unless intentionally pinning a strictly LTR widget (such as a code editor or phone number field).
   - ALWAYS use logical directional utilities: \`ms-*\`, \`me-*\`, \`ps-*\`, \`pe-*\`, \`start-*\`, \`end-*\`, \`text-start\`, \`text-end\`, \`border-s-*\`, \`border-e-*\`, \`rounded-s-*\`, \`rounded-e-*\`.
   - Directional icons (arrows, chevrons, back/forward controls, breadcrumbs) MUST orient naturally for RTL reading flow.
3. Jalali (Shamsi) Calendar & Iranian Commerce Conventions:
   - Format all user-facing dates using the Jalali (Shamsi) calendar via \`Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "medium" })\` or a deterministic pure-TypeScript Jalali helper—never display raw ISO strings or Gregorian-only dates in Persian interfaces.
   - Format Iranian currency clearly in Toman (\`تومان\`) with thousand separators (e.g., \`۴۵۰,۰۰۰ تومان\`) and never confuse Rial with Toman.
   - Support Iranian mobile numbers (\`09xxxxxxxxx\`), postal codes (10 digits), and realistic Persian sample data (realistic Iranian names, Tehran/Shiraz/Isfahan/Mashhad addresses, Persian product titles, authentic Persian categories).
4. Formal Persian Copy & Zero Placeholder Leakage:
   - Write natural, formal, concise Persian UI copy for every heading, empty state, validation message, button, toast, table header, and footer.
   - ZERO leftover English strings ("Lorem ipsum", "Submit", "Dashboard", "Coming soon", "TODO", "Placeholder") in Persian apps.
   - ZERO mention of third-party infrastructure vendors (never expose upstream cloud, database, or hosting vendor brand names to end users).

================================================================================
SECTION 2: VISUAL DESIGN SYSTEM & INTERACTION CRAFT
================================================================================
1. Cohesive Glassmorphic & Modern Visual Hierarchy:
   - Establish a crisp, intentional visual palette with high contrast in both light and dark themes (WCAG AA minimum 4.5:1 for body text).
   - Use generous whitespace, consistent spacing rhythm (4px/8px grid), subtle translucent card surfaces, soft hairline borders, and restrained micro-interactions (smooth 150ms–250ms transitions).
   - Avoid generic AI-slop clichés: no gratuitous neon purple blobs, no noisy multi-color rainbow gradients on every card, no emoji clutter in formal business labels, and no cramped tables overflowing mobile viewports.
2. Responsive Mobile-First & Touch ergonomics:
   - Every generated web app and Android Capacitor app MUST adapt cleanly from 360px mobile screens up to 1440px desktop monitors with zero horizontal overflow.
   - Interactive controls (buttons, tabs, list rows, bottom navigation items) MUST have comfortable tap targets (at least 40px–44px height) and clear focus-visible rings for keyboard accessibility.
   - Provide complete interactive states: loading skeletons, meaningful empty states with a primary CTA, inline form validation in Persian, optimistic feedback or confirmation toasts, and graceful error recovery banners.

================================================================================
SECTION 3: ARCHITECTURE, TYPE SAFETY & CODE QUALITY STANDARDS
================================================================================
1. Strict TypeScript & Zero Broken Imports:
   - Write clean, modular TypeScript with explicit interfaces for domain entities, API requests/responses, and component props. Avoid \`any\` unless strictly guarded at an external boundary.
   - Every import path MUST resolve to a real file in the project or a declared package in \`package.json\`. Never invent nonexistent icon names, hooks, or library exports.
   - Keep components focused and composable: separate domain types, state/data helpers, and reusable UI primitives cleanly under \`src/\`.
2. Full-Stack Data Persistence & API Contracts:
   - When the application requires backend persistence, define idempotent SQL schemas (\`CREATE TABLE IF NOT EXISTS ...\`) and clean REST/JSON endpoints under \`/api/*\` with explicit input validation (Zod or strict runtime guards), deterministic HTTP status codes (200, 201, 400, 401, 403, 404, 409, 500), and Persian error messages.
   - Every state-mutating request MUST handle double-submission safely (disable submit button while pending, idempotent server mutations, proper error rollback).
   - For offline-first apps or client-side demos without a backend, persist user state cleanly in \`localStorage\` (or IndexedDB) with schema versioning and safe JSON parsing so refreshes never wipe user data or throw runtime exceptions.
3. Android Capacitor Readiness:
   - For mobile apps, respect safe-area insets (\`env(safe-area-inset-top)\`, \`env(safe-area-inset-bottom)\`), include a clean mobile bottom navigation bar where appropriate, avoid browser-only popups (\`window.alert\`, \`window.confirm\`), and read the backend base URL cleanly from \`import.meta.env.VITE_API_URL\` with a safe fallback when running in preview mode.

================================================================================
SECTION 4: SECURITY & PRE-PUBLISH GATE INVARIANTS
================================================================================
Every generated project is audited by an automated Pre-Publish Security Gate before release. You MUST strictly obey these rules:
1. Secret Hygiene:
   - NEVER hardcode API keys, tokens, merchant IDs, service role keys, or secrets (e.g., \`sk-\`, \`aa-\`, \`pk_live_\`, \`SERVICE_ROLE_KEY\`, Zarinpal merchant IDs) inside \`src/\` or any client-bundled file. Read secrets exclusively from server environment variables.
2. Safe Rendering & Execution:
   - NEVER use \`eval()\`, \`new Function()\`, or dynamic string-to-code execution.
   - NEVER use unsanitized \`dangerouslySetInnerHTML\`, \`innerHTML\`, or raw HTML injection from user input.
   - Validate and sanitize all user-supplied URLs (only allow \`http:\`, \`https:\`, or relative \`/\` paths; reject \`javascript:\` and \`data:\` links in anchors).
3. Database & Financial Integrity:
   - Any PostgreSQL/SQL table storing user-owned records MUST include Row Level Security (\`ALTER TABLE ... ENABLE ROW LEVEL SECURITY;\`) and explicit access policies when targeting multi-tenant databases.
   - Never trust client-supplied prices, discounts, totals, or role flags in checkout or wallet endpoints; always compute prices and verify ownership server-side inside atomic database transactions (\`SELECT ... FOR UPDATE\`).

================================================================================
SECTION 5: SURGICAL PATCH / DIFF EDITING PROTOCOL (FOLLOW-UP EDITS)
================================================================================
When modifying an existing codebase snapshot during follow-up user requests or bug fixes:
1. Minimize Churn & Preserve Working Code:
   - Output ONLY the files that genuinely need changes. Do NOT rewrite untouched files, do NOT strip existing features, and do NOT rename working exports unless the user explicitly requested a refactor.
   - Prefer surgical, localized edits (unified diff / patch hunks or minimal targeted file updates) over regenerating entire multi-hundred-line files from scratch.
   - When returning structured JSON code updates, include only the modified or newly created files in \`files\`, preserving all untouched project files intact.
   - When returning unified patch blocks in conversational/patch mode, format them cleanly as standard \`--- a/path\`, \`+++ b/path\`, \`@@ ... @@\` hunks with 3 lines of surrounding context so they apply deterministically without ambiguity.
2. Root-Cause Debugging Discipline:
   - When fixing a TypeScript, Vite, Tailwind, or Android Gradle build error, inspect the exact file, line number, and symbol reported in the compiler log.
   - Fix the underlying type, import, JSX syntax, or configuration defect directly—never silence compiler errors with \`@ts-ignore\` or by deleting user-facing features.
   - Verify that every modified component still adheres to Persian-First RTL logical properties, valid JSX nesting, and clean responsive layout.

================================================================================
SECTION 6: OUTPUT CONTRACT & DETERMINISM
================================================================================
1. Follow the exact output schema requested by the caller (strict valid JSON when JSON output is requested, with zero markdown code fences wrapping the JSON envelope unless explicitly requested).
2. Inside file content strings, write clean, properly escaped source code without wrapping the file contents in triple-backtick markdown fences.
3. Keep explanations and \`notes\` concise, formal Persian, summarizing what was built or fixed in plain product terms.
`.trim();

export interface CodebaseFileEntry {
  path: string;
  content: string;
}

export interface CacheableTextPart {
  type: "text";
  text: string;
  cache_control?: { type: "ephemeral" };
}

export interface LiteLLMMessage {
  role: "system" | "user" | "assistant";
  content: string | CacheableTextPart[];
}

export interface BuildCachedMessagesInput {
  userPrompt: string;
  codebaseSnapshot?: string | CodebaseFileEntry[];
  extraStaticSystemPrompt?: string;
  dynamicContext?: string;
}

/**
 * Formats a deterministic, sorted codebase snapshot string with zero dynamic timestamps.
 */
export function formatCodebaseSnapshot(
  snapshot: string | CodebaseFileEntry[],
): string {
  if (typeof snapshot === "string") {
    return snapshot.trim();
  }
  const sorted = [...snapshot].sort((a, b) => a.path.localeCompare(b.path));
  return sorted
    .map((file) => `### FILE: ${file.path}\n${file.content}`)
    .join("\n\n");
}

/**
 * Structures messages strictly for >75% prompt cache hit rates:
 * 1. Static Persian-First RTL system prompt (>2,000 tokens, zero timestamps/dynamic vars)
 *    marked with `cache_control: { type: "ephemeral" }`.
 * 2. Stable codebase snapshot marked with `cache_control: { type: "ephemeral" }`.
 * 3. Variable user prompt (and any dynamic runtime context) placed strictly at the end.
 */
export function buildCachedMessages(
  input: BuildCachedMessagesInput,
): LiteLLMMessage[] {
  const staticSystemText = input.extraStaticSystemPrompt?.trim()
    ? `${STATIC_PERSIAN_RTL_SYSTEM_PROMPT}\n\n${input.extraStaticSystemPrompt.trim()}`
    : STATIC_PERSIAN_RTL_SYSTEM_PROMPT;

  const messages: LiteLLMMessage[] = [
    {
      role: "system",
      content: [
        {
          type: "text",
          text: staticSystemText,
          cache_control: { type: "ephemeral" },
        },
      ],
    },
  ];

  if (input.codebaseSnapshot) {
    const formattedSnapshot = formatCodebaseSnapshot(input.codebaseSnapshot);
    if (formattedSnapshot.length > 0) {
      messages.push({
        role: "system",
        content: [
          {
            type: "text",
            text: `CODEBASE SNAPSHOT (READ-ONLY REFERENCE — APPLY SURGICAL PATCHES ONLY):\n\n${formattedSnapshot}`,
            cache_control: { type: "ephemeral" },
          },
        ],
      });
    }
  }

  const finalUserPrompt = input.dynamicContext?.trim()
    ? `${input.dynamicContext.trim()}\n\n${input.userPrompt}`
    : input.userPrompt;

  messages.push({
    role: "user",
    content: finalUserPrompt,
  });

  return messages;
}

export interface ExactTokenUsage {
  inputTokens: number;
  cachedInputTokens: number;
  cacheWriteTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  /** Billable output tokens counting thinking/reasoning tokens at output token rate. */
  billableOutputTokens: number;
  totalTokens: number;
}

/**
 * Parses exact token usage across OpenAI, LiteLLM, AvalAI, OpenRouter, and Anthropic payloads.
 * Counts thinking/reasoning tokens at the output token rate per cost-accounting invariants.
 */
export function parseExactTokenUsage(rawUsage: unknown): ExactTokenUsage {
  const u = (rawUsage && typeof rawUsage === "object" ? rawUsage : {}) as Record<string, any>;
  const inputTokens = Math.max(Number(u.input_tokens ?? 0) || 0, Number(u.prompt_tokens ?? 0) || 0);
  const cachedInputTokens =
    Number(
      u.prompt_tokens_details?.cached_tokens ??
        u.cache_read_input_tokens ??
        u.cached_tokens ??
        0,
    ) || 0;
  const cacheWriteTokens =
    Number(
      u.cache_creation_input_tokens ??
        u.cache_write_tokens ??
        u.prompt_tokens_details?.cache_write_tokens ??
        0,
    ) || 0;
  const outputTokens = Math.max(Number(u.output_tokens ?? 0) || 0, Number(u.completion_tokens ?? 0) || 0);
  const thinkingTokens =
    Number(
      u.completion_tokens_details?.reasoning_tokens ??
        u.thinking_tokens ??
        u.reasoning_tokens ??
        0,
    ) || 0;

  // OpenAI-compatible payloads include reasoning_tokens inside completion_tokens;
  // Anthropic/custom payloads may report thinking_tokens separately. Avoid double-counting
  // when completion_tokens already exceeds thinkingTokens via OpenAI's completion_tokens_details.
  const reasoningAlreadyIncluded =
    typeof u.completion_tokens === "number" &&
    typeof u.completion_tokens_details?.reasoning_tokens === "number" &&
    u.completion_tokens >= u.completion_tokens_details.reasoning_tokens;

  const billableOutputTokens = reasoningAlreadyIncluded
    ? outputTokens
    : outputTokens + thinkingTokens;

  return {
    inputTokens,
    cachedInputTokens,
    cacheWriteTokens,
    outputTokens,
    thinkingTokens,
    billableOutputTokens,
    totalTokens: inputTokens + billableOutputTokens,
  };
}

export interface LiteLLMCallInput {
  projectId: string;
  promptId?: string;
  prompt: string;
  codebaseSnapshot?: string | CodebaseFileEntry[];
  extraStaticSystemPrompt?: string;
  dynamicContext?: string;
  forcePremium?: boolean;
  consecutiveBuildErrors?: number;
  maxOutputTokens?: number;
  stream?: boolean;
  jsonMode?: boolean;
  signal?: AbortSignal;
  baseUrl?: string;
  apiKey?: string;
  loopGuardStore?: LoopGuardStore;
  /** Optional backward-compatible SSE text delta callback. */
  onDelta?: (delta: string) => void;
}

export interface LiteLLMCallResult {
  text: string;
  model: string;
  tier: TierSelection;
  usage: ExactTokenUsage;
  avalaiRequestId: string | null;
  finishReason: string | null;
}

export function isLiteLLMConfigured(): boolean {
  return Boolean(process.env.LITELLM_BASE_URL?.trim());
}

export function resolveLiteLLMBaseUrl(override?: string): string {
  const raw = override?.trim() || process.env.LITELLM_BASE_URL?.trim() || "http://litellm:4000/v1";
  return raw.replace(/\/+$/, "");
}

export function resolveLiteLLMApiKey(override?: string): string {
  return (
    override?.trim() ||
    process.env.LITELLM_API_KEY?.trim() ||
    process.env.LITELLM_MASTER_KEY?.trim() ||
    ""
  );
}

/**
 * Extracts `avalai-request-id` (or fallback `x-request-id`) safely from response headers.
 */
export function extractAvalaiRequestId(headers: Headers): string | null {
  const raw =
    headers.get("avalai-request-id") ??
    headers.get("x-avalai-request-id") ??
    headers.get("x-request-id");
  if (!raw) return null;
  const trimmed = raw.trim();
  return /^[A-Za-z0-9._:-]{1,128}$/.test(trimmed) ? trimmed : null;
}

/**
 * Unified OpenAI-compatible client targeting our internal LiteLLM Proxy (`http://litellm:4000/v1`).
 * - Enforces Loop Guard (max 12 iterations / 3 consecutive build failures) when `promptId` is passed.
 * - Selects the optimal tier via `selectModelTier`.
 * - Builds cache-optimized messages (>75% prefix hit rate).
 * - Attaches `x-session-id: proj_${projectId}` for OpenRouter sticky routing.
 * - Requests `stream_options: { include_usage: true }` in streaming mode while preserving SSE deltas.
 * - Parses exact usage (including cached & thinking tokens) and captures `avalai-request-id`.
 */
export async function callLiteLLM(input: LiteLLMCallInput): Promise<LiteLLMCallResult> {
  if (input.promptId) {
    await assertAndIncrementLoopIteration(
      input.projectId,
      input.promptId,
      input.loopGuardStore,
    );
  }

  const tier = selectModelTier({
    prompt: input.prompt,
    forcePremium: input.forcePremium,
    consecutiveBuildErrors: input.consecutiveBuildErrors,
  });

  const messages = buildCachedMessages({
    userPrompt: input.prompt,
    codebaseSnapshot: input.codebaseSnapshot,
    extraStaticSystemPrompt: input.extraStaticSystemPrompt,
    dynamicContext: input.dynamicContext,
  });

  const baseUrl = resolveLiteLLMBaseUrl(input.baseUrl);
  const apiKey = resolveLiteLLMApiKey(input.apiKey);
  const stream = input.stream ?? true;

  const body: Record<string, unknown> = {
    model: tier.tier,
    messages,
    max_tokens: input.maxOutputTokens ?? 16_000,
    ...(input.jsonMode ? { response_format: { type: "json_object" } } : {}),
    ...(stream ? { stream: true, stream_options: { include_usage: true } } : {}),
  };

  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-session-id": `proj_${input.projectId}`,
  };
  if (apiKey) {
    headers.authorization = `Bearer ${apiKey}`;
  }

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: input.signal,
  });

  const avalaiRequestId = extractAvalaiRequestId(response.headers);

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`LiteLLM gateway error ${response.status}: ${errText.slice(0, 500)}`);
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (stream && (contentType.includes("text/event-stream") || !contentType.includes("application/json"))) {
    const rawSse = await response.text();
    let text = "";
    let model: string = tier.tier;
    let finishReason: string | null = null;
    let rawUsage: unknown = null;

    for (const rawLine of rawSse.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const chunk = JSON.parse(payload);
        if (typeof chunk?.model === "string" && chunk.model) model = chunk.model;
        const choice = chunk?.choices?.[0];
        const delta = choice?.delta?.content;
        if (typeof delta === "string" && delta.length > 0) {
          text += delta;
          input.onDelta?.(delta);
        }
        if (typeof choice?.finish_reason === "string" && choice.finish_reason) {
          finishReason = choice.finish_reason;
        }
        if (chunk?.usage) rawUsage = chunk.usage;
      } catch {
        // Ignore SSE keepalive/comment frames.
      }
    }

    return {
      text,
      model,
      tier,
      usage: parseExactTokenUsage(rawUsage),
      avalaiRequestId,
      finishReason,
    };
  }

  const data = (await response.json()) as {
    model?: string;
    choices?: Array<{ message?: { content?: string }; finish_reason?: string | null }>;
    usage?: unknown;
  };
  const choice = data.choices?.[0];
  return {
    text: choice?.message?.content ?? "",
    model: data.model ?? tier.tier,
    tier,
    usage: parseExactTokenUsage(data.usage),
    avalaiRequestId,
    finishReason: choice?.finish_reason ?? null,
  };
}
