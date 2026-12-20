import Anthropic from "@anthropic-ai/sdk";
import { extractAvalaiRequestId, parseExactTokenUsage } from "@/ai/router";
import type { AiProviderId, CompletionRequest, CompletionResult } from "./types";
import { AiProviderError, CompletionTruncatedError, parseRetryAfterMs } from "./errors";

function completed(result: CompletionResult, truncated: boolean): CompletionResult {
  if (truncated) throw new CompletionTruncatedError(result);
  return result;
}

// User message for OpenAI-style APIs: plain text, or text plus images as data URLs.
function openAiUserContent(req: CompletionRequest) {
  if (!req.images?.length) return req.prompt;
  return [
    { type: "text", text: req.prompt },
    ...req.images.map((image) => ({
      type: "image_url",
      image_url: { url: `data:${image.mime};base64,${image.data}` },
    })),
  ];
}

// One client per provider behind a common interface; all are asked for JSON
// output. Claude goes through the official SDK (streaming); OpenAI and Gemini
// use their REST APIs directly.

const DEFAULT_REQUEST_TIMEOUT_MS = 360_000;

function requestTimeoutMs(): number {
  const parsed = Number(process.env.AI_REQUEST_TIMEOUT_MS);
  return Number.isSafeInteger(parsed) && parsed >= 5_000 ? parsed : DEFAULT_REQUEST_TIMEOUT_MS;
}

const CREDIT_EXHAUSTED_RE = /insufficient.*(credit|balance|funds|quota)|balance must be higher|out of credit|account is debtor/i;
const TRANSPORT_CAUSE_RE =
  /^(?:UND_ERR_|ECONNRESET|ETIMEDOUT|EPIPE|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ERR_STREAM_PREMATURE_CLOSE|ERR_SOCKET_CLOSED)/i;
const PRE_CONNECT_CAUSE_RE = /^(?:ENOTFOUND|ECONNREFUSED|EAI_AGAIN|UND_ERR_CONNECT_TIMEOUT)$/i;

function extractCauseCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return undefined;
  const record = error as { code?: unknown; cause?: unknown };
  if (typeof record.code === "string" && record.code) return record.code;
  if (record.cause && typeof record.cause === "object") {
    const cause = record.cause as { code?: unknown; cause?: unknown };
    if (typeof cause.code === "string" && cause.code) return cause.code;
    if (cause.cause && typeof cause.cause === "object") {
      const nested = cause.cause as { code?: unknown };
      if (typeof nested.code === "string" && nested.code) return nested.code;
    }
  }
  return undefined;
}

function classifyTransportError(error: unknown, gatewayKind?: string, signal?: AbortSignal): unknown {
  if (signal?.aborted) return error;
  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
    return error;
  }
  if (error instanceof AiProviderError || error instanceof CompletionTruncatedError) {
    return error;
  }
  const causeCode = extractCauseCode(error);
  const isFetchFailed = error instanceof TypeError && /fetch failed/i.test(error.message);
  if (!isFetchFailed && !(causeCode && TRANSPORT_CAUSE_RE.test(causeCode))) {
    return error;
  }
  const preConnect = Boolean(causeCode && PRE_CONNECT_CAUSE_RE.test(causeCode));
  const message =
    gatewayKind === "arvan"
      ? "اتصال به سرویس هوش مصنوعی پلتفرم موقتاً قطع شد."
      : "اتصال به سرویس هوش مصنوعی موقتاً قطع شد.";
  return new AiProviderError(503, message, {
    gatewayKind,
    reason: "transport_error",
    causeCode,
    preConnect,
  });
}

async function postJson(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  signal?: AbortSignal,
  gatewayKind?: string,
): Promise<any> {
  let response: Response;
  let text: string;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(requestTimeoutMs())])
        : AbortSignal.timeout(requestTimeoutMs()),
    });
    text = await response.text();
  } catch (error) {
    throw classifyTransportError(error, gatewayKind, signal);
  }
  if (!response.ok) {
    const retryAfterMs = parseRetryAfterMs(response.headers.get("retry-after"));
    const rawRequestId = response.headers.get("x-request-id");
    const requestId = rawRequestId && /^[A-Za-z0-9._-]{1,128}$/.test(rawRequestId) ? rawRequestId : undefined;
    if (response.status === 402 || ((response.status === 429 || response.status === 403) && CREDIT_EXHAUSTED_RE.test(text))) {
      const message =
        gatewayKind === "arvan"
          ? "اعتبار سرویس هوش مصنوعی پلتفرم کافی نیست. موجودی سرویس را بررسی کنید یا در بخش تنظیمات کلید API شخصی وارد کنید."
          : "اعتبار سرویس هوش مصنوعی برای مدل انتخاب‌شده کافی نیست. موجودی سرویس را بررسی کنید یا از بخش اتصالات یک کلید شخصی و مدل در دسترس انتخاب کنید؛ سپس دوباره تلاش کنید.";
      throw new AiProviderError(402, message, { gatewayKind, retryAfterMs, reason: "credit" });
    }
    if (response.status === 429) {
      const message =
        gatewayKind === "arvan"
          ? "محدودیت نرخ درخواست سرویس هوش مصنوعی پلتفرم فعال شده است. چند لحظه صبر کنید و دوباره تلاش کنید."
          : "محدودیت نرخ درخواست سرویس هوش مصنوعی بالادست فعال شده است. چند لحظه دیگر دوباره تلاش کنید.";
      throw new AiProviderError(429, message, { gatewayKind, retryAfterMs, reason: "rate_limit" });
    }
    if (gatewayKind === "arvan" && response.status === 404) {
      const message = `مدل انتخاب‌شده در سرویس هوش مصنوعی پلتفرم در دسترس نیست.${requestId ? ` شناسهٔ درخواست: ${requestId}` : ""}`;
      throw new AiProviderError(404, message, { gatewayKind, requestId });
    }
    if (gatewayKind === "arvan" && response.status === 424) {
      const message = `مدل انتخاب‌شده در سرویس هوش مصنوعی پلتفرم موقتاً در دسترس نیست.${requestId ? ` شناسهٔ درخواست: ${requestId}` : ""}`;
      throw new AiProviderError(424, message, { gatewayKind, requestId });
    }
    if (gatewayKind === "arvan" && (response.status === 502 || response.status === 503 || response.status === 504)) {
      const message = `سرویس هوش مصنوعی پلتفرم با خطای موقت HTTP ${response.status} پاسخ داد.${requestId ? ` شناسهٔ درخواست: ${requestId}` : ""}`;
      throw new AiProviderError(response.status, message, {
        gatewayKind,
        requestId,
        retryAfterMs,
        reason: "gateway_error",
      });
    }
    throw new Error(`AI provider error ${response.status}: ${text.slice(0, 500)}`);
  }
  return JSON.parse(text);
}

async function callOpenAI(req: CompletionRequest): Promise<CompletionResult> {
  const data = await postJson(
    "https://api.openai.com/v1/chat/completions",
    { authorization: `Bearer ${req.apiKey}` },
    {
      model: req.model,
      messages: [
        { role: "system", content: req.system },
        { role: "user", content: openAiUserContent(req) },
      ],
      response_format: { type: "json_object" },
      max_completion_tokens: req.maxOutputTokens,
    },
    req.signal,
  );
  return completed(
    {
      text: data.choices?.[0]?.message?.content ?? "",
      model: data.model ?? req.model,
      inputTokens: data.usage?.prompt_tokens ?? 0,
      outputTokens: data.usage?.completion_tokens ?? 0,
      ...(typeof data.usage?.completion_tokens_details?.reasoning_tokens === "number"
        ? { reasoningTokens: data.usage.completion_tokens_details.reasoning_tokens }
        : {}),
    },
    data.choices?.[0]?.finish_reason === "length",
  );
}

// Models that accept the server-side refusal fallback (`fallbacks: "default"`).
const FALLBACK_MODELS = new Set(["claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"]);

async function callAnthropic(req: CompletionRequest): Promise<CompletionResult> {
  const client = new Anthropic({
    apiKey: req.apiKey,
    timeout: requestTimeoutMs(),
    // Each paid attempt must be admitted and accounted for by generateStructured.
    maxRetries: 0,
  });
  const useFallbacks = FALLBACK_MODELS.has(req.model);
  // Streaming avoids HTTP timeouts on large code-generation outputs.
  const message = await client.beta.messages
    .stream(
      {
        model: req.model,
        max_tokens: req.maxOutputTokens,
        system: req.system,
        messages: [
          {
            role: "user",
            content: req.images?.length
              ? [
                  ...req.images.map((image) => ({
                    type: "image" as const,
                    source: {
                      type: "base64" as const,
                      media_type: image.mime as "image/png" | "image/jpeg" | "image/webp" | "image/gif",
                      data: image.data,
                    },
                  })),
                  { type: "text" as const, text: req.prompt },
                ]
              : req.prompt,
          },
        ],
        output_config: { effort: "high" },
        ...(useFallbacks
          ? {
              betas: ["server-side-fallback-2026-07-01"],
              fallbacks: "default" as const,
            }
          : {}),
      },
      { signal: req.signal },
    )
    .finalMessage();

  if (message.stop_reason === "refusal") {
    throw new Error("Claude این درخواست را رد کرد؛ ایده را بازنویسی کنید یا مدل دیگری انتخاب کنید.");
  }
  const text = message.content
    .filter((block): block is Anthropic.Beta.BetaTextBlock => block.type === "text")
    .map((block) => block.text)
    .join("");
  return completed(
    {
      text,
      model: message.model,
      inputTokens: message.usage.input_tokens,
      outputTokens: message.usage.output_tokens,
    },
    message.stop_reason === "max_tokens",
  );
}

async function callGemini(req: CompletionRequest): Promise<CompletionResult> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(req.model)}:generateContent`;
  const data = await postJson(
    url,
    { "x-goog-api-key": req.apiKey },
    {
      systemInstruction: { parts: [{ text: req.system }] },
      contents: [
        {
          role: "user",
          parts: [
            { text: req.prompt },
            ...(req.images ?? []).map((image) => ({
              inlineData: { mimeType: image.mime, data: image.data },
            })),
          ],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
        maxOutputTokens: req.maxOutputTokens,
      },
    },
    req.signal,
  );
  const candidate = data.candidates?.[0];
  const text = (candidate?.content?.parts ?? []).map((part: { text?: string }) => part.text ?? "").join("");
  return completed(
    {
      text,
      model: req.model,
      inputTokens: data.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: (data.usageMetadata?.candidatesTokenCount ?? 0) + (data.usageMetadata?.thoughtsTokenCount ?? 0),
      ...(typeof data.usageMetadata?.thoughtsTokenCount === "number"
        ? { reasoningTokens: data.usageMetadata.thoughtsTokenCount }
        : {}),
    },
    candidate?.finishReason === "MAX_TOKENS",
  );
}

function parseGatewaySse(rawSse: string, fallbackModel: string) {
  let text = "";
  let model = fallbackModel;
  let finishReason: string | null = null;
  let seenDone = false;
  let usage: any = null;
  for (const rawLine of rawSse.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith("data:")) continue;
    const payload = line.slice(5).trim();
    if (!payload) continue;
    if (payload === "[DONE]") {
      seenDone = true;
      continue;
    }
    try {
      const chunk = JSON.parse(payload);
      if (typeof chunk?.model === "string" && chunk.model) model = chunk.model;
      const choice = chunk?.choices?.[0];
      const delta = choice?.delta?.content;
      if (typeof delta === "string") text += delta;
      if (typeof choice?.finish_reason === "string" && choice.finish_reason) {
        finishReason = choice.finish_reason;
      }
      if (chunk?.usage) usage = chunk.usage;
    } catch {
      // Ignore non-JSON keepalive/comment frames in SSE streams.
    }
  }
  // If an intermediate proxy closed the SSE stream mid-output before [DONE] and before
  // any finish_reason, treat partial text as truncated so salvage/continuation can recover it.
  if (!seenDone && !finishReason && text.trim().length > 0) {
    finishReason = "length";
  }
  return {
    model,
    choices: [{ message: { content: text }, finish_reason: finishReason }],
    usage,
  };
}

async function readGatewaySseStream(
  response: Response,
  fallbackModel: string,
  signal?: AbortSignal,
  gatewayKind?: string,
) {
  if (!response.body) {
    try {
      const text = await response.text();
      return parseGatewaySse(text, fallbackModel);
    } catch (error) {
      throw classifyTransportError(error, gatewayKind, signal);
    }
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let accumulated = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) accumulated += decoder.decode(value, { stream: true });
    }
    accumulated += decoder.decode();
    return parseGatewaySse(accumulated, fallbackModel);
  } catch (error) {
    if (!signal?.aborted) {
      const partial = parseGatewaySse(accumulated, fallbackModel);
      const partialText = partial.choices?.[0]?.message?.content ?? "";
      if (partialText.trim().length > 0) {
        return {
          ...partial,
          choices: [{ ...partial.choices[0], finish_reason: "length" }],
        };
      }
    }
    throw classifyTransportError(error, gatewayKind, signal);
  } finally {
    reader.releaseLock();
  }
}

async function postGateway(
  url: string,
  headers: Record<string, string>,
  body: Record<string, unknown>,
  fallbackModel: string,
  signal?: AbortSignal,
  gatewayKind?: string,
): Promise<{ data: any; requestId?: string; avalaiRequestId?: string }> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(requestTimeoutMs())])
        : AbortSignal.timeout(requestTimeoutMs()),
    });
  } catch (error) {
    throw classifyTransportError(error, gatewayKind, signal);
  }
  const rawRequestId = response.headers.get("x-request-id");
  const requestId = rawRequestId && /^[A-Za-z0-9._-]{1,128}$/.test(rawRequestId) ? rawRequestId : undefined;
  const avalaiRequestId = extractAvalaiRequestId(response.headers) ?? undefined;
  const contentType = response.headers.get("content-type") ?? "";
  if (response.ok && contentType.includes("text/event-stream")) {
    return {
      data: await readGatewaySseStream(response, fallbackModel, signal, gatewayKind),
      requestId,
      avalaiRequestId,
    };
  }
  let text: string;
  try {
    text = await response.text();
  } catch (error) {
    throw classifyTransportError(error, gatewayKind, signal);
  }
  if (!response.ok) {
    const retryAfterMs = parseRetryAfterMs(response.headers.get("retry-after"));
    if (response.status === 402 || ((response.status === 429 || response.status === 403) && CREDIT_EXHAUSTED_RE.test(text))) {
      const message =
        gatewayKind === "arvan"
          ? "اعتبار سرویس هوش مصنوعی پلتفرم کافی نیست. موجودی سرویس را بررسی کنید یا در بخش تنظیمات کلید API شخصی وارد کنید."
          : "اعتبار سرویس هوش مصنوعی برای مدل انتخاب‌شده کافی نیست. موجودی سرویس را بررسی کنید یا از بخش اتصالات یک کلید شخصی و مدل در دسترس انتخاب کنید؛ سپس دوباره تلاش کنید.";
      throw new AiProviderError(402, message, { gatewayKind, retryAfterMs, reason: "credit" });
    }
    if (response.status === 429) {
      const message =
        gatewayKind === "arvan"
          ? "محدودیت نرخ درخواست سرویس هوش مصنوعی پلتفرم فعال شده است. چند لحظه صبر کنید و دوباره تلاش کنید."
          : "محدودیت نرخ درخواست سرویس هوش مصنوعی بالادست فعال شده است. چند لحظه دیگر دوباره تلاش کنید.";
      throw new AiProviderError(429, message, { gatewayKind, retryAfterMs, reason: "rate_limit" });
    }
    if (gatewayKind === "arvan" && response.status === 404) {
      const message = `مدل انتخاب‌شده در سرویس هوش مصنوعی پلتفرم در دسترس نیست.${requestId ? ` شناسهٔ درخواست: ${requestId}` : ""}`;
      throw new AiProviderError(404, message, { gatewayKind, requestId });
    }
    if (gatewayKind === "arvan" && response.status === 424) {
      const message = `مدل انتخاب‌شده در سرویس هوش مصنوعی پلتفرم موقتاً در دسترس نیست.${requestId ? ` شناسهٔ درخواست: ${requestId}` : ""}`;
      throw new AiProviderError(424, message, { gatewayKind, requestId });
    }
    if (gatewayKind === "arvan" && (response.status === 502 || response.status === 503 || response.status === 504)) {
      const message = `سرویس هوش مصنوعی پلتفرم با خطای موقت HTTP ${response.status} پاسخ داد.${requestId ? ` شناسهٔ درخواست: ${requestId}` : ""}`;
      throw new AiProviderError(response.status, message, {
        gatewayKind,
        requestId,
        retryAfterMs,
        reason: "gateway_error",
      });
    }
    throw new Error(`AI provider error ${response.status}: ${text.slice(0, 500)}`);
  }
  if (contentType.includes("text/event-stream") || text.trimStart().startsWith("data:")) {
    return { data: parseGatewaySse(text, fallbackModel), requestId, avalaiRequestId };
  }
  return { data: JSON.parse(text), requestId, avalaiRequestId };
}

// OpenAI-compatible gateways (LiteLLM, Arvan, Liara AI, OpenRouter, ...) expose Claude, Gemini and OpenAI models
// behind /chat/completions. Supports optional SSE streaming (AI_GATEWAY_STREAMING=1) to prevent
// intermediate proxy idle timeouts on large code outputs while remaining 100% JSON compatible.
async function callGateway(req: CompletionRequest): Promise<CompletionResult> {
  const url = `${req.gatewayBaseUrl}/chat/completions`;
  const streamingEnabled =
    req.gatewayKind === "litellm" ||
    ["1", "true"].includes((process.env.AI_GATEWAY_STREAMING ?? "").trim().toLowerCase());
  const body: Record<string, unknown> = {
    model: req.model,
    messages: [
      { role: "system", content: req.system },
      { role: "user", content: openAiUserContent(req) },
    ],
    max_tokens: req.maxOutputTokens,
    ...(streamingEnabled ? { stream: true, stream_options: { include_usage: true } } : {}),
  };
  const headers: Record<string, string> = {
    authorization: req.gatewayKind === "arvan" ? `apikey ${req.apiKey.replace(/^apikey\s+/i, "")}` : `Bearer ${req.apiKey}`,
    ...(req.projectId ? { "x-session-id": `proj_${req.projectId}` } : {}),
  };
  let response: Awaited<ReturnType<typeof postGateway>>;
  try {
    response = await postGateway(url, headers, { ...body, response_format: { type: "json_object" } }, req.model, req.signal, req.gatewayKind);
  } catch (error) {
    const retryDisabled = ["1", "true"].includes((process.env.AI_DISABLE_AUTO_RETRY ?? "").trim().toLowerCase());
    if (retryDisabled || !(error instanceof Error) || !/ 400:/.test(error.message)) throw error;
    try {
      response = await postGateway(url, headers, body, req.model, req.signal, req.gatewayKind);
    } catch (secondError) {
      if (!streamingEnabled || !(secondError instanceof Error) || !/ 400:/.test(secondError.message)) throw secondError;
      const { stream: _s, stream_options: _so, ...nonStreamingBody } = body;
      response = await postGateway(url, headers, nonStreamingBody, req.model, req.signal, req.gatewayKind);
    }
  }
  const { data, requestId, avalaiRequestId } = response;
  const choice = data.choices?.[0];
  const exactUsage = parseExactTokenUsage(data.usage);
  return completed(
    {
      text: choice?.message?.content ?? "",
      ...(req.gatewayKind === "arvan" && requestId ? { requestId } : {}),
      ...(avalaiRequestId ? { avalaiRequestId } : {}),
      model: data.model ?? req.model,
      inputTokens: exactUsage.inputTokens,
      ...(exactUsage.cachedInputTokens > 0 ? { cachedInputTokens: exactUsage.cachedInputTokens } : {}),
      ...(exactUsage.cacheWriteTokens > 0 ? { cacheWriteTokens: exactUsage.cacheWriteTokens } : {}),
      outputTokens: exactUsage.billableOutputTokens,
      ...(exactUsage.thinkingTokens > 0 ? { reasoningTokens: exactUsage.thinkingTokens } : {}),
    },
    choice?.finish_reason === "length",
  );
}

export async function callProvider(provider: AiProviderId, req: CompletionRequest): Promise<CompletionResult> {
  return req.gatewayBaseUrl ? callGateway(req) : providerClients[provider](req);
}

export const providerClients: Record<AiProviderId, (req: CompletionRequest) => Promise<CompletionResult>> = {
  openai: callOpenAI,
  anthropic: callAnthropic,
  gemini: callGemini,
};
