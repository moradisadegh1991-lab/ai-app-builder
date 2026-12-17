import { afterEach, describe, expect, it, vi } from "vitest";
import { callProvider } from "../src/lib/ai/providers";
import { CompletionTruncatedError } from "../src/lib/ai/errors";

const request = {
  apiKey: "gateway-key",
  gatewayBaseUrl: "https://ai.example.test/api/abc/v1",
  model: "google/gemini-3.7-flash",
  system: "Return JSON.",
  prompt: "Make a todo app",
  maxOutputTokens: 1000,
};

const ok = (content: string, finish = "stop") =>
  new Response(
    JSON.stringify({
      model: "google/gemini-3.7-flash",
      choices: [{ message: { content }, finish_reason: finish }],
      usage: { prompt_tokens: 12, completion_tokens: 34 },
    }),
  );

afterEach(() => vi.unstubAllGlobals());

describe("OpenAI-compatible gateway", () => {
  it("authenticates Arvan with apikey and keeps its exact model identifier", async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok('{"a":1}'));
    vi.stubGlobal("fetch", fetchMock);
    await callProvider("gemini", { ...request, gatewayKind: "arvan", model: "Gemini-2.5-Pro" });
    const init = fetchMock.mock.calls[0]![1];
    expect(init.headers.authorization).toBe("apikey gateway-key");
    expect(JSON.parse(init.body).model).toBe("Gemini-2.5-Pro");
  });

  it("meters Arvan prompt and completion tokens when alternate counters are zero", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      model: "Gemini-2.5-Pro", choices: [{ message: { content: "{}" }, finish_reason: "stop" }],
      usage: { prompt_tokens: 2, completion_tokens: 6, input_tokens: 0, output_tokens: 0,
        completion_tokens_details: { reasoning_tokens: 5 } },
    }))));
    const result = await callProvider("gemini", { ...request, gatewayKind: "arvan", model: "Gemini-2.5-Pro" });
    expect(result).toMatchObject({ model: "Gemini-2.5-Pro", inputTokens: 2, outputTokens: 6 });
  });

  it("posts to {base}/chat/completions with the gateway key and reads usage", async () => {
    const fetchMock = vi.fn().mockResolvedValue(ok('{"a":1}'));
    vi.stubGlobal("fetch", fetchMock);

    const result = await callProvider("gemini", request);

    expect(fetchMock.mock.calls[0]![0]).toBe("https://ai.example.test/api/abc/v1/chat/completions");
    const init = fetchMock.mock.calls[0]![1];
    expect(init.headers.authorization).toBe("Bearer gateway-key");
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ model: "google/gemini-3.7-flash", max_tokens: 1000, response_format: { type: "json_object" } });
    expect(result).toEqual({ text: '{"a":1}', model: "google/gemini-3.7-flash", inputTokens: 12, outputTokens: 34 });
  });

  it("retries once without JSON mode when the gateway answers 400", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("response_format is not supported", { status: 400 }))
      .mockResolvedValueOnce(ok('{"a":2}'));
    vi.stubGlobal("fetch", fetchMock);

    const result = await callProvider("anthropic", request);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body)).not.toHaveProperty("response_format");
    expect(result.text).toBe('{"a":2}');
  });

  it("does not retry other errors", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("bad key", { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(callProvider("openai", request)).rejects.toThrow(/401/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports insufficient provider credit without exposing the raw gateway response or retrying", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"error":{"message":"balance 221514.13760000002 tomans"}}', { status: 402 }));
    vi.stubGlobal("fetch", fetchMock);
    const error = await callProvider("gemini", request).catch((value: unknown) => value);
    expect(error).toMatchObject({ status: 402, message: expect.stringContaining("اعتبار سرویس هوش مصنوعی") });
    expect(String(error)).not.toContain("221514");
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("classifies Arvan 429 rate limits with Retry-After separately from credit exhaustion", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response('{"error":{"message":"Too many requests"}}', {
          status: 429,
          headers: { "retry-after": "3" },
        }),
      ),
    );
    const rateErr = await callProvider("gemini", { ...request, gatewayKind: "arvan", model: "Gemini-2.5-Pro" }).catch((v: unknown) => v);
    expect(rateErr).toMatchObject({
      name: "AiProviderError",
      status: 429,
      gatewayKind: "arvan",
      reason: "rate_limit",
      retryAfterMs: 3000,
      message: expect.stringContaining("سرویس هوش مصنوعی پلتفرم"),
    });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response('{"error":{"message":"Insufficient balance for this request"}}', { status: 429 }),
      ),
    );
    const creditErr = await callProvider("gemini", { ...request, gatewayKind: "arvan", model: "Gemini-2.5-Pro" }).catch((v: unknown) => v);
    expect(creditErr).toMatchObject({
      name: "AiProviderError",
      status: 402,
      gatewayKind: "arvan",
      reason: "credit",
      message: expect.stringContaining("اعتبار سرویس هوش مصنوعی پلتفرم"),
    });
  });

  it("throws AiProviderError(404) with safe request ID on Arvan model-unavailable 404", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response('{"error":"model not available","status":404}', {
      status: 404,
      headers: { "x-request-id": "arvan-404-req-9" },
    })));
    const error = await callProvider("openai", { ...request, gatewayKind: "arvan", model: "Gemini-2.5-Flash" }).catch((v: unknown) => v);
    expect(error).toMatchObject({
      name: "AiProviderError",
      status: 404,
      gatewayKind: "arvan",
      requestId: "arvan-404-req-9",
      message: expect.stringContaining("arvan-404-req-9"),
    });
  });

  it("treats an abrupt mid-stream SSE cutoff (no [DONE] and no finish_reason) as CompletionTruncatedError for salvage", async () => {
    const partialSse = [
      'data: {"model":"moonshotai/kimi-k2.6","choices":[{"delta":{"content":"{\\"files\\":[{\\"path\\":\\"src/App.tsx\\",\\"content\\":\\"export default function App(){return null}\\"}"},"finish_reason":null}]}',
      "",
    ].join("\n");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(partialSse, {
      status: 200,
      headers: { "content-type": "text/event-stream" },
    })));
    const error = await callProvider("openai", { ...request, gatewayKind: "arvan", model: "Kimi-K2.6" }).catch((v: unknown) => v);
    expect(error).toMatchObject({
      name: "CompletionTruncatedError",
      completion: expect.objectContaining({
        model: "moonshotai/kimi-k2.6",
        text: expect.stringContaining("src/App.tsx"),
      }),
    });
  });

  it("preserves a safe Arvan request ID on a 424 without exposing the upstream body", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response('{"error":"failed dependency","secret":"upstream detail"}', {
      status: 424,
      headers: { "x-request-id": "f61fe2a9041e1901793899f666ab7915" },
    })));
    const error = await callProvider("openai", { ...request, gatewayKind: "arvan", model: "Gemini-2.5-Pro" }).catch((v: unknown) => v);
    expect(error).toMatchObject({
      name: "AiProviderError", status: 424, gatewayKind: "arvan",
      requestId: "f61fe2a9041e1901793899f666ab7915",
      message: expect.stringContaining("f61fe2a9041e1901793899f666ab7915"),
    });
    expect(String(error)).not.toContain("upstream detail");
  });

  it.each([502, 503, 504])("sanitizes Arvan HTTP %i HTML/nginx gateway errors without retrying", async (status) => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        `<html>\r\n<head><title>${status} Bad Gateway</title></head>\r\n<body><center><h1>${status} Bad Gateway</h1></center><hr><center>nginx</center></body>\r\n</html>`,
        { status, headers: { "content-type": "text/html", "x-request-id": `arvan-${status}-req` } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const error = await callProvider("openai", { ...request, gatewayKind: "arvan", model: "Kimi-K2.6" }).catch((v: unknown) => v);
    expect(error).toMatchObject({
      name: "AiProviderError",
      status,
      gatewayKind: "arvan",
      reason: "gateway_error",
      requestId: `arvan-${status}-req`,
      message: expect.stringContaining(`HTTP ${status}`),
    });
    expect(String(error)).toContain(`arvan-${status}-req`);
    expect(String(error)).not.toMatch(/<html|nginx|Bad Gateway/i);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports a truncated answer instead of returning partial JSON", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(ok('{"a":', "length")));
    await expect(callProvider("openai", request)).rejects.toMatchObject({
      name: "CompletionTruncatedError", completion: { inputTokens: 12, outputTokens: 34 },
    });
  });
  it("detects truncation on direct OpenAI requests as well", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(ok('{"a":1}', "length")));
    await expect(callProvider("openai", { ...request, gatewayBaseUrl: undefined })).rejects.toBeInstanceOf(CompletionTruncatedError);
  });
  it("accounts for Gemini reasoning even when it exhausts the output before emitting JSON", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [] } }],
      usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 0, thoughtsTokenCount: 4000 },
    }))));
    await expect(callProvider("gemini", { ...request, gatewayBaseUrl: undefined })).rejects.toMatchObject({
      completion: { text: "", inputTokens: 50, outputTokens: 4000 },
    });
  });

  it("supports SSE streaming on OpenAI-compatible gateways when AI_GATEWAY_STREAMING=1", async () => {
    vi.stubEnv("AI_GATEWAY_STREAMING", "1");
    const sseBody = [
      'data: {"model":"google/gemini-2.5-flash","choices":[{"delta":{"content":"{\\"files\\":["}}]}',
      'data: {"model":"google/gemini-2.5-flash","choices":[{"delta":{"content":"]}"},"finish_reason":"stop"}]}',
      'data: {"model":"google/gemini-2.5-flash","choices":[],"usage":{"prompt_tokens":120,"completion_tokens":45}}',
      "data: [DONE]",
      "",
    ].join("\n\n");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(sseBody, { status: 200, headers: { "content-type": "text/event-stream" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    try {
      const result = await callProvider("gemini", { ...request, gatewayKind: "arvan", model: "Gemini-2.5-Flash" });
      const sent = JSON.parse(String(fetchMock.mock.calls[0]![1]?.body));
      expect(sent.stream).toBe(true);
      expect(sent.stream_options).toEqual({ include_usage: true });
      expect(result).toEqual({
        text: '{"files":[]}',
        model: "google/gemini-2.5-flash",
        inputTokens: 120,
        outputTokens: 45,
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
