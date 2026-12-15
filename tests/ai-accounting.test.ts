import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { z } from "zod";
import { generateStructured } from "../src/lib/ai";
import { AiProviderError, CompletionTruncatedError } from "../src/lib/ai/errors";
import { resetModelCircuitBreaker } from "../src/lib/ai/model-circuit-breaker";
const h = vi.hoisted(() => ({
  call: vi.fn(),
  reserve: vi.fn(),
  settle: vi.fn(),
  release: vi.fn(),
  own: vi.fn(),
  enforce: vi.fn(),
  activePlan: vi.fn(),
}));
vi.mock("../src/lib/ai/admin-pricing", async () => {
  const { liaraModelPrice } = await import("../src/lib/ai/liara-pricing");
  return { configuredLiaraPrice: async (gateway: string | undefined, source: string | null, model: string) => { const p = liaraModelPrice(process.env.LIARA_MODEL_PRICING_JSON, gateway, source, model); return p ? { ...p, source: "environment-estimate" as const } : null; } };
});
vi.mock("../src/lib/ai/providers", () => ({ callProvider: h.call }));
vi.mock("../src/lib/integrations/store", () => ({
  getIntegration: h.own,
}));
vi.mock("../src/lib/rate-limit", () => ({ enforce: h.enforce }));
vi.mock("../src/lib/billing/subscription", () => ({
  activePlan: h.activePlan,
  usageSummary: async () => ({
    plan: { name: "Free" },
    window: { used: 0, limit: 100000 },
    week: { used: 0, limit: 300000 },
  }),
}));
vi.mock("../src/lib/workflows/budgets", () => ({
  reserveUsage: h.reserve,
  settleUsage: h.settle,
  releaseUsage: h.release,
  tokenReservation: () => 1000,
}));
const options = {
  userId: "user",
  provider: "openai" as const,
  purpose: "spec" as const,
  system: "Return JSON",
  prompt: "Task",
  schema: z.object({ ok: z.boolean() }),
  maxOutputTokens: 100,
};
beforeEach(() => {
  vi.resetAllMocks();
  resetModelCircuitBreaker();
  h.own.mockResolvedValue(null);
  h.enforce.mockResolvedValue(undefined);
  h.activePlan.mockResolvedValue({ plan: { id: "free", modelTier: "economy" }, currentPeriodEnd: null, isDeveloper: false });
  vi.stubEnv("OPENAI_API_KEY", "test-key");
  vi.stubEnv("AI_GATEWAY_API_KEY", "test-key");
  vi.stubEnv("AI_GATEWAY_BASE_URL", "https://ai.liara.ir/v1");
  vi.stubEnv("OPENAI_ECONOMY_MODEL", "test");
  vi.stubEnv("LIARA_MODEL_PRICING_JSON", JSON.stringify(Object.fromEntries(["openai/test", "openai/economy-model"].map(model => [model, { inputTomanPerMillion: 100000, outputTomanPerMillion: 500000, updatedAt: new Date().toISOString() }]))));
  h.reserve.mockResolvedValue("reservation");
  h.call.mockResolvedValue({
    text: '{"ok":true}',
    model: "test",
    inputTokens: 100,
    outputTokens: 20,
  });
});
afterEach(() => vi.unstubAllEnvs());
describe("AI accounting around provider failures", () => {
  it("chooses the catalog-verified fast Arvan default for each code role", async () => {
    vi.stubEnv("AI_GATEWAY_KIND", "arvan");
    vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
    vi.stubEnv("ARVAN_MODEL_PRICING_JSON", JSON.stringify({ "Gemini-2.5-Flash": { inputTomanPerMillion: 96000, outputTomanPerMillion: 800000, updatedAt: new Date().toISOString() } }));
    h.call.mockResolvedValue({ text: '{"ok":true}', model: "Gemini-2.5-Flash", inputTokens: 100, outputTokens: 20 });
    await generateStructured({ ...options, role: "frontend" });
    expect(h.call).toHaveBeenCalledWith("openai", expect.objectContaining({ model: "Gemini-2.5-Flash", gatewayKind: "arvan" }));
    expect(h.settle).toHaveBeenCalledWith("reservation", expect.objectContaining({ provider: "arvan", model: "Gemini-2.5-Flash" }));
  });
  it("keeps a user's own provider key outside the Arvan gateway", async () => {
    vi.stubEnv("AI_GATEWAY_KIND", "arvan");
    vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
    h.own.mockResolvedValue({ secret: "personal-key", metadata: { model: "personal-model" } });
    await generateStructured({ ...options, role: "frontend" });
    expect(h.call).toHaveBeenCalledWith("openai", expect.objectContaining({ apiKey: "personal-key", model: "personal-model", gatewayBaseUrl: undefined }));
    expect(h.reserve).toHaveBeenCalledWith("user", undefined, 1000, false, undefined);
  });
  it("requires an exact configured Arvan role and tariff before reserving or calling", async () => {
    vi.stubEnv("AI_GATEWAY_KIND", "arvan");
    vi.stubEnv("AI_GATEWAY_BASE_URL", "https://ai.example.test/v1");
    vi.stubEnv("ARVAN_AGENT_FRONTEND_ECONOMY_MODEL", "Kimi-Code");
    vi.stubEnv("ARVAN_MODEL_PRICING_JSON", JSON.stringify({ "Kimi-Code": { inputTomanPerMillion: 304000, outputTomanPerMillion: 1280000, updatedAt: new Date().toISOString() } }));
    h.call.mockResolvedValue({ text: '{"ok":true}', model: "Kimi-Code", inputTokens: 100, outputTokens: 20 });
    await generateStructured({ ...options, role: "frontend" });
    expect(h.call).toHaveBeenCalledWith("openai", expect.objectContaining({ model: "Kimi-Code", gatewayKind: "arvan" }));
    expect(h.settle).toHaveBeenCalledWith("reservation", expect.objectContaining({ estimatedCostToman: 56, model: "Kimi-Code" }));
    h.call.mockClear(); h.reserve.mockClear();
    vi.stubEnv("ARVAN_MODEL_PRICING_JSON", "{}");
    await expect(generateStructured({ ...options, role: "frontend" })).rejects.toMatchObject({ status: 503 });
    expect(h.call).not.toHaveBeenCalled(); expect(h.reserve).not.toHaveBeenCalled();
    vi.stubEnv("ARVAN_MODEL_PRICING_JSON", JSON.stringify({ "Kimi-Code": { inputTomanPerMillion: 304000, outputTomanPerMillion: 1280000, updatedAt: "2020-01-01T00:00:00Z" } }));
    await expect(generateStructured({ ...options, role: "frontend" })).rejects.toMatchObject({ status: 503 });
    expect(h.call).not.toHaveBeenCalled(); expect(h.reserve).not.toHaveBeenCalled();
    await expect(generateStructured({ ...options, role: "backend" })).rejects.toMatchObject({ status: 503 });
    vi.stubEnv("AI_GATEWAY_BASE_URL", "http://ai.example.test/v1");
    await expect(generateStructured({ ...options, role: "frontend" })).rejects.toMatchObject({ status: 503 });
  });

  const truncated = () => new CompletionTruncatedError({
    text: '{"ok":', model: "test", inputTokens: 100, outputTokens: 100,
  });
  it("meters a truncated response, retries once with more room and validates only the complete result", async () => {
    h.call.mockRejectedValueOnce(truncated());
    await expect(generateStructured(options)).resolves.toMatchObject({ data: { ok: true } });
    expect(h.call.mock.calls.map(([, request]) => request.maxOutputTokens)).toEqual([100, 200]);
    expect(h.reserve).toHaveBeenCalledTimes(2);
    expect(h.settle).toHaveBeenCalledTimes(2);
    expect(h.settle.mock.calls[0]![1]).toMatchObject({ inputTokens: 100, outputTokens: 100 });
  });
  it("stops after the bounded retry and never accepts partial output", async () => {
    h.call.mockRejectedValue(truncated());
    await expect(generateStructured(options)).rejects.toBeInstanceOf(CompletionTruncatedError);
    expect(h.call).toHaveBeenCalledTimes(2);
    expect(h.settle).toHaveBeenCalledTimes(2);
  });
  it("requires another budget admission before retrying", async () => {
    h.call.mockRejectedValueOnce(truncated());
    h.reserve.mockResolvedValueOnce("first").mockRejectedValueOnce(new Error("budget exhausted"));
    await expect(generateStructured(options)).rejects.toThrow("budget exhausted");
    expect(h.call).toHaveBeenCalledOnce();
    expect(h.settle).toHaveBeenCalledOnce();
  });
  it("retains an unmetered truncation hold while reserving the retry separately", async () => {
    h.call.mockRejectedValueOnce(new CompletionTruncatedError({ text: "", model: "test", inputTokens: 0, outputTokens: 0 }));
    await generateStructured(options);
    expect(h.reserve).toHaveBeenCalledTimes(2);
    expect(h.settle).toHaveBeenCalledOnce();
    expect(h.release).not.toHaveBeenCalled();
  });
  it("does not retry after cancellation or above the output ceiling", async () => {
    const controller = new AbortController();
    h.call.mockImplementationOnce(async () => { controller.abort(); throw truncated(); });
    await expect(generateStructured({ ...options, signal: controller.signal })).rejects.toThrow();
    expect(h.call).toHaveBeenCalledOnce();
    h.call.mockClear().mockRejectedValue(truncated());
    await expect(generateStructured({ ...options, maxOutputTokens: 32768 })).rejects.toBeInstanceOf(CompletionTruncatedError);
    expect(h.call).toHaveBeenCalledOnce();
  });
  it("reserves before inference and settles measured usage", async () => {
    await expect(generateStructured(options)).resolves.toMatchObject({
      data: { ok: true },
    });
    expect(h.reserve.mock.invocationCallOrder[0]).toBeLessThan(h.call.mock.invocationCallOrder[0]!);
    expect(h.settle).toHaveBeenCalledWith(
      "reservation",
      expect.objectContaining({ inputTokens: 100, outputTokens: 20 }),
    );
  });
  it("retains a hold when a gateway omits its usage", async () => {
    h.call.mockResolvedValue({
      text: '{"ok":true}',
      model: "test",
      inputTokens: 0,
      outputTokens: 0,
    });
    await generateStructured(options);
    expect(h.settle).not.toHaveBeenCalled();
    expect(h.release).not.toHaveBeenCalled();
  });
  it("releases a rejected unauthorized request, but keeps an uncertain timeout reserved", async () => {
    h.call.mockRejectedValue(new Error("AI provider error 401: invalid key"));
    await expect(generateStructured(options)).rejects.toThrow("401");
    expect(h.release).toHaveBeenCalledWith("reservation");
    h.release.mockClear();
    h.call.mockRejectedValue(new Error("timeout"));
    await expect(generateStructured(options)).rejects.toThrow("timeout");
    expect(h.release).not.toHaveBeenCalled();
  });
  it("records paid inference even when the model's JSON is invalid", async () => {
    h.call.mockResolvedValue({
      text: '{"wrong":true}',
      model: "test",
      inputTokens: 100,
      outputTokens: 20,
    });
    await expect(generateStructured(options)).rejects.toMatchObject({
      status: 502,
    });
    expect(h.settle).toHaveBeenCalledOnce();
  });
  it("stores an estimate only for a current, exact Liara text tariff", async () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "test-key");
    vi.stubEnv("AI_GATEWAY_BASE_URL", "https://ai.liara.ir/v1");
    vi.stubEnv("OPENAI_ECONOMY_MODEL", "test");
    vi.stubEnv("LIARA_MODEL_PRICING_JSON", JSON.stringify({ "openai/test": {
      inputTomanPerMillion: 100000, outputTomanPerMillion: 500000, updatedAt: new Date().toISOString(),
    } }));
    h.call.mockResolvedValue({ text: '{"ok":true}', model: "openai/test", inputTokens: 100, outputTokens: 20 });
    await generateStructured({ ...options, role: "frontend" });
    expect(h.settle).toHaveBeenCalledWith("reservation", expect.objectContaining({ estimatedCostToman: 20, gateway: "ai.liara.ir", role: "frontend", tariffSnapshot: expect.objectContaining({ source: "environment-estimate" }) }));
    h.settle.mockClear();
    await expect(generateStructured({ ...options, images: [{ mime: "image/png", data: "abc" }] })).rejects.toMatchObject({ status: 503 });
    expect(h.settle).not.toHaveBeenCalled();
  });
  it("keeps free accounts on the economy role model", async () => {
    vi.stubEnv("AGENT_DESIGNER_MODEL", "expensive-model");
    vi.stubEnv("AGENT_DESIGNER_ECONOMY_MODEL", "economy-model");
    await generateStructured({ ...options, role: "designer" });
    expect(h.call).toHaveBeenCalledWith("openai", expect.objectContaining({ model: "openai/economy-model" }));
  });

  it("reserves with usedPlatformKey=true for developers, skips rate-limit enforce, and never calls the model if reservation fails", async () => {
    vi.stubEnv("AI_GATEWAY_KIND", "arvan");
    vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
    h.activePlan.mockResolvedValue({ plan: { id: "max", modelTier: "standard" }, currentPeriodEnd: null, isDeveloper: true });
    h.call.mockResolvedValue({ text: '{"ok":true}', model: "Kimi-K2.6", inputTokens: 100, outputTokens: 20 });

    await generateStructured({ ...options, role: "frontend", projectId: "proj-1" });
    expect(h.enforce).not.toHaveBeenCalled();
    expect(h.reserve).toHaveBeenCalledWith("user", undefined, 1000, true, expect.objectContaining({ projectId: "proj-1" }));
    expect(h.settle).toHaveBeenCalledOnce();

    h.call.mockClear();
    h.reserve.mockRejectedValueOnce(new Error("reservation rejected"));
    await expect(generateStructured({ ...options, role: "frontend" })).rejects.toThrow("reservation rejected");
    expect(h.call).not.toHaveBeenCalled();
  });

  it("handles Arvan 429 with Retry-After, bounded retries, fallback model, and separate reservations", async () => {
    vi.stubEnv("AI_GATEWAY_KIND", "arvan");
    vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
    h.activePlan.mockResolvedValue({ plan: { id: "max", modelTier: "standard" }, currentPeriodEnd: null, isDeveloper: true });
    h.reserve.mockResolvedValueOnce("res-1").mockResolvedValueOnce("res-2").mockResolvedValueOnce("res-3");
    h.call
      .mockRejectedValueOnce(new AiProviderError(429, "محدودیت نرخ درخواست درگاه هوش مصنوعی آروان", { gatewayKind: "arvan", reason: "rate_limit", retryAfterMs: 0 }))
      .mockRejectedValueOnce(new AiProviderError(429, "محدودیت نرخ درخواست درگاه هوش مصنوعی آروان", { gatewayKind: "arvan", reason: "rate_limit", retryAfterMs: 0 }))
      .mockResolvedValueOnce({ text: '{"ok":true}', model: "Kimi-K2.6", inputTokens: 50, outputTokens: 10 });

    const out = await generateStructured({ ...options, role: "frontend" });
    expect(out).toEqual({ data: { ok: true }, model: "Kimi-K2.6" });
    expect(h.call.mock.calls.map(([, req]) => req.model)).toEqual(["Gemini-2.5-Flash", "Gemini-2.5-Flash", "Kimi-K2.6"]);
    expect(h.release).toHaveBeenCalledWith("res-1");
    expect(h.release).toHaveBeenCalledWith("res-2");
    expect(h.reserve).toHaveBeenCalledTimes(3);
    expect(h.settle).toHaveBeenCalledWith("res-3", expect.objectContaining({ model: "Kimi-K2.6", provider: "arvan" }));
  });

  it("switches immediately to Arvan fallback when Retry-After is too long and stops after bounded retries", async () => {
    vi.stubEnv("AI_GATEWAY_KIND", "arvan");
    vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
    h.activePlan.mockResolvedValue({ plan: { id: "max", modelTier: "standard" }, currentPeriodEnd: null, isDeveloper: true });
    const longWait429 = new AiProviderError(429, "محدودیت نرخ درخواست درگاه هوش مصنوعی آروان", {
      gatewayKind: "arvan",
      reason: "rate_limit",
      retryAfterMs: 60_000,
    });
    const quick429 = new AiProviderError(429, "محدودیت نرخ درخواست درگاه هوش مصنوعی آروان", {
      gatewayKind: "arvan",
      reason: "rate_limit",
      retryAfterMs: 0,
    });
    h.call.mockRejectedValueOnce(longWait429).mockRejectedValueOnce(quick429).mockRejectedValueOnce(quick429);

    await expect(generateStructured({ ...options, role: "architect" })).rejects.toMatchObject({
      status: 429,
      gatewayKind: "arvan",
      reason: "rate_limit",
    });
    expect(h.call.mock.calls.map(([, req]) => req.model)).toEqual(["Kimi-K2.6", "Gemini-2.5-Flash", "Gemini-2.5-Flash"]);
    expect(h.call).toHaveBeenCalledTimes(3);
    expect(h.release).toHaveBeenCalledTimes(3);
  });

  it("falls back once on Arvan 424, retains its uncertain hold, and prices Kimi's canonical model ID", async () => {
    vi.stubEnv("AI_GATEWAY_KIND", "arvan");
    vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
    vi.stubEnv("ARVAN_AGENT_ARCHITECT_MODEL", "Gemini-2.5-Pro");
    vi.stubEnv("ARVAN_FALLBACK_MODEL", "Kimi-K2.6");
    vi.stubEnv("ARVAN_MODEL_PRICING_JSON", JSON.stringify({
      "Gemini-2.5-Pro": { inputTomanPerMillion: 100000, outputTomanPerMillion: 200000, updatedAt: new Date().toISOString() },
      "Kimi-K2.6": { inputTomanPerMillion: 100000, outputTomanPerMillion: 200000, updatedAt: new Date().toISOString() },
    }));
    h.activePlan.mockResolvedValue({ plan: { id: "max", modelTier: "standard" }, currentPeriodEnd: null, isDeveloper: true });
    h.reserve.mockResolvedValueOnce("gemini-hold").mockResolvedValueOnce("kimi-hold");
    h.call.mockRejectedValueOnce(new AiProviderError(424, "آروان ۴۲۴", { gatewayKind: "arvan", requestId: "request-1" }))
      .mockResolvedValueOnce({ text: '{"ok":true}', model: "moonshotai/kimi-k2.6", inputTokens: 1000, outputTokens: 100 });

    await expect(generateStructured({ ...options, role: "architect" })).resolves.toEqual({
      data: { ok: true }, model: "moonshotai/kimi-k2.6",
    });
    expect(h.call.mock.calls.map(([, req]) => req.model)).toEqual(["Gemini-2.5-Pro", "Kimi-K2.6"]);
    expect(h.reserve).toHaveBeenCalledTimes(2);
    expect(h.release).not.toHaveBeenCalled();
    expect(h.settle).toHaveBeenCalledWith("kimi-hold", expect.objectContaining({
      provider: "arvan", model: "moonshotai/kimi-k2.6", estimatedCostToman: 120,
      tariffSnapshot: expect.objectContaining({ source: "environment-estimate" }),
    }));
  });

  it("falls back once on Arvan 404 model-unavailable, releases its pre-inference hold, and settles the fallback", async () => {
    vi.stubEnv("AI_GATEWAY_KIND", "arvan");
    vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
    vi.stubEnv("ARVAN_AGENT_ARCHITECT_MODEL", "Gemini-2.5-Flash");
    vi.stubEnv("ARVAN_FALLBACK_MODEL", "Kimi-K2.6");
    h.activePlan.mockResolvedValue({ plan: { id: "max", modelTier: "standard" }, currentPeriodEnd: null, isDeveloper: true });
    h.reserve.mockResolvedValueOnce("flash-404-hold").mockResolvedValueOnce("kimi-ok-hold");
    h.call
      .mockRejectedValueOnce(new AiProviderError(404, 'AI provider error 404: {"error":"model not available","status":404}', { gatewayKind: "arvan" }))
      .mockResolvedValueOnce({ text: '{"ok":true}', model: "moonshotai/kimi-k2.6", inputTokens: 1000, outputTokens: 100 });

    await expect(generateStructured({ ...options, role: "architect" })).resolves.toEqual({
      data: { ok: true }, model: "moonshotai/kimi-k2.6",
    });
    expect(h.call.mock.calls.map(([, req]) => req.model)).toEqual(["Gemini-2.5-Flash", "Kimi-K2.6"]);
    expect(h.reserve).toHaveBeenCalledTimes(2);
    expect(h.release).toHaveBeenCalledTimes(1);
    expect(h.release).toHaveBeenCalledWith("flash-404-hold");
    expect(h.settle).toHaveBeenCalledWith("kimi-ok-hold", expect.objectContaining({
      provider: "arvan", model: "moonshotai/kimi-k2.6",
    }));
  });

  it("steps through the ordered Arvan fallback chain on repeated 404s without looping", async () => {
    vi.stubEnv("AI_GATEWAY_KIND", "arvan");
    vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
    vi.stubEnv("ARVAN_AGENT_ARCHITECT_MODEL", "Gemini-2.5-Flash");
    vi.stubEnv("ARVAN_FALLBACK_MODEL", "Kimi-K2.6");
    h.activePlan.mockResolvedValue({ plan: { id: "max", modelTier: "standard" }, currentPeriodEnd: null, isDeveloper: true });
    h.call.mockRejectedValue(new AiProviderError(404, 'AI provider error 404: {"error":"model not available","status":404}', { gatewayKind: "arvan" }));

    await expect(generateStructured({ ...options, role: "architect" })).rejects.toMatchObject({ status: 404 });
    expect(h.call.mock.calls.map(([, req]) => req.model)).toEqual([
      "Gemini-2.5-Flash",
      "Kimi-K2.6",
      "Gemini-3.1-Pro-Preview",
    ]);
    expect(h.release).toHaveBeenCalledTimes(3);
  });

  it("proactively bypasses a model in 404 cooldown on subsequent calls without wasting a round-trip", async () => {
    vi.stubEnv("AI_GATEWAY_KIND", "arvan");
    vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
    vi.stubEnv("ARVAN_AGENT_ARCHITECT_MODEL", "Gemini-2.5-Flash");
    vi.stubEnv("ARVAN_FALLBACK_MODEL", "Kimi-K2.6");
    h.activePlan.mockResolvedValue({ plan: { id: "max", modelTier: "standard" }, currentPeriodEnd: null, isDeveloper: true });
    h.call
      .mockRejectedValueOnce(new AiProviderError(404, 'AI provider error 404: {"error":"model not available","status":404}', { gatewayKind: "arvan" }))
      .mockResolvedValueOnce({ text: '{"ok":true}', model: "moonshotai/kimi-k2.6", inputTokens: 1000, outputTokens: 100 })
      .mockResolvedValueOnce({ text: '{"ok":true}', model: "moonshotai/kimi-k2.6", inputTokens: 800, outputTokens: 80 });

    // Call 1: hits 404 on Gemini-2.5-Flash -> opens cooldown -> falls back to Kimi-K2.6
    await expect(generateStructured({ ...options, role: "architect" })).resolves.toEqual({
      data: { ok: true },
      model: "moonshotai/kimi-k2.6",
    });
    // Call 2: proactively routes straight to Kimi-K2.6 without calling Gemini-2.5-Flash again
    await expect(generateStructured({ ...options, role: "architect" })).resolves.toEqual({
      data: { ok: true },
      model: "moonshotai/kimi-k2.6",
    });

    expect(h.call.mock.calls.map(([, req]) => req.model)).toEqual([
      "Gemini-2.5-Flash",
      "Kimi-K2.6",
      "Kimi-K2.6",
    ]);
  });

  it("does not switch back after a second Arvan 424", async () => {
    vi.stubEnv("AI_GATEWAY_KIND", "arvan");
    vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
    h.activePlan.mockResolvedValue({ plan: { id: "max", modelTier: "standard" }, currentPeriodEnd: null, isDeveloper: true });
    h.call.mockRejectedValue(new AiProviderError(424, "آروان ۴۲۴", { gatewayKind: "arvan" }));
    await expect(generateStructured({ ...options, role: "architect" })).rejects.toMatchObject({ status: 424 });
    expect(h.call.mock.calls.map(([, req]) => req.model)).toEqual(["Kimi-K2.6", "Gemini-2.5-Flash"]);
    expect(h.release).not.toHaveBeenCalled();
  });

  it("handles Arvan 424 -> 502 by retaining both holds, never retrying 502, and logging safe correlation metadata", async () => {
    vi.stubEnv("AI_GATEWAY_KIND", "arvan");
    vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
    h.activePlan.mockResolvedValue({ plan: { id: "max", modelTier: "standard" }, currentPeriodEnd: null, isDeveloper: true });
    h.reserve.mockResolvedValueOnce("kimi-424-hold").mockResolvedValueOnce("flash-502-hold");
    h.call
      .mockRejectedValueOnce(new AiProviderError(424, "آروان ۴۲۴", { gatewayKind: "arvan", requestId: "req-424" }))
      .mockRejectedValueOnce(new AiProviderError(502, "درگاه هوش مصنوعی آروان با خطای موقت HTTP 502 پاسخ داد.", {
        gatewayKind: "arvan",
        requestId: "req-502",
        reason: "gateway_error",
      }));
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      await expect(generateStructured({
        ...options,
        role: "architect",
        projectId: "proj-1",
        runId: "run-1",
        prompt: "SECRET_PROMPT_DO_NOT_LOG",
      })).rejects.toMatchObject({
        name: "AiProviderError",
        status: 502,
        gatewayKind: "arvan",
        reason: "gateway_error",
        requestId: "req-502",
      });

      expect(h.call.mock.calls.map(([, req]) => req.model)).toEqual(["Kimi-K2.6", "Gemini-2.5-Flash"]);
      expect(h.call).toHaveBeenCalledTimes(2);
      expect(h.reserve).toHaveBeenCalledTimes(2);
      expect(h.release).not.toHaveBeenCalled();
      expect(h.settle).not.toHaveBeenCalled();

      expect(warnSpy).toHaveBeenCalledTimes(2);
      const firstLog = JSON.parse(String(warnSpy.mock.calls[0]?.[1]));
      const secondLog = JSON.parse(String(warnSpy.mock.calls[1]?.[1]));
      expect(firstLog).toMatchObject({
        reservationId: "kimi-424-hold",
        runId: "run-1",
        projectId: "proj-1",
        role: "architect",
        model: "Kimi-K2.6",
        status: 424,
        requestId: "req-424",
        fallbackAttempt: false,
      });
      expect(secondLog).toMatchObject({
        reservationId: "flash-502-hold",
        runId: "run-1",
        projectId: "proj-1",
        role: "architect",
        model: "Gemini-2.5-Flash",
        status: 502,
        requestId: "req-502",
        fallbackAttempt: true,
      });
      const serialized = warnSpy.mock.calls.flat().join(" ");
      expect(serialized).not.toContain("SECRET_PROMPT_DO_NOT_LOG");
      expect(serialized).not.toContain("test-key");
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("does not retry a direct Arvan 502 and retains its reservation hold", async () => {
    vi.stubEnv("AI_GATEWAY_KIND", "arvan");
    vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
    h.activePlan.mockResolvedValue({ plan: { id: "max", modelTier: "standard" }, currentPeriodEnd: null, isDeveloper: true });
    h.reserve.mockResolvedValueOnce("direct-502-hold");
    h.call.mockRejectedValueOnce(new AiProviderError(502, "درگاه هوش مصنوعی آروان با خطای موقت HTTP 502 پاسخ داد.", {
      gatewayKind: "arvan",
      reason: "gateway_error",
    }));

    await expect(generateStructured({ ...options, role: "architect" })).rejects.toMatchObject({ status: 502 });
    expect(h.call).toHaveBeenCalledTimes(1);
    expect(h.reserve).toHaveBeenCalledTimes(1);
    expect(h.release).not.toHaveBeenCalled();
    expect(h.settle).not.toHaveBeenCalled();
  });

  it("never calls the Arvan 424 fallback if the second reservation is rejected", async () => {
    vi.stubEnv("AI_GATEWAY_KIND", "arvan");
    vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
    h.activePlan.mockResolvedValue({ plan: { id: "max", modelTier: "standard" }, currentPeriodEnd: null, isDeveloper: false });
    h.reserve.mockResolvedValueOnce("gemini-hold").mockRejectedValueOnce(new Error("budget exhausted"));
    h.call.mockRejectedValueOnce(new AiProviderError(424, "آروان ۴۲۴", { gatewayKind: "arvan" }));

    await expect(generateStructured({ ...options, role: "architect" })).rejects.toThrow("budget exhausted");
    expect(h.call).toHaveBeenCalledTimes(1);
    expect(h.reserve).toHaveBeenCalledTimes(2);
    expect(h.release).not.toHaveBeenCalled();
  });

  it("does not route an Arvan 424 fallback to an unpriced model even for a developer", async () => {
    vi.stubEnv("AI_GATEWAY_KIND", "arvan");
    vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
    vi.stubEnv("ARVAN_FALLBACK_MODEL", "unpriced-model");
    h.activePlan.mockResolvedValue({ plan: { id: "max", modelTier: "standard" }, currentPeriodEnd: null, isDeveloper: true });
    h.call.mockRejectedValue(new AiProviderError(424, "آروان ۴۲۴", { gatewayKind: "arvan" }));
    await expect(generateStructured({ ...options, role: "architect" })).rejects.toMatchObject({ status: 424 });
    expect(h.call).toHaveBeenCalledTimes(1);
    expect(h.release).not.toHaveBeenCalled();
  });

  it("does not price an unrecognized model returned by the gateway", async () => {
    vi.stubEnv("AI_GATEWAY_KIND", "arvan");
    vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
    h.call.mockResolvedValue({ text: '{"ok":true}', model: "some-other-model", inputTokens: 1000, outputTokens: 100 });
    await generateStructured({ ...options, role: "frontend" });
    expect(h.settle).toHaveBeenCalledWith("reservation", expect.objectContaining({
      model: "some-other-model", estimatedCostToman: null, tariffSnapshot: null,
    }));
  });

  it("prices input bytes at the input rate and maxOutputTokens at the output rate when computing reservation maxCost", async () => {
    vi.stubEnv("AI_GATEWAY_KIND", "arvan");
    vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
    vi.stubEnv("ARVAN_AGENT_ARCHITECT_ECONOMY_MODEL", "Gemini-2.5-Pro");
    h.call.mockResolvedValue({ text: '{"ok":true}', model: "Gemini-2.5-Pro", inputTokens: 2000, outputTokens: 500 });

    const longPrompt = "الف".repeat(2000); // 12,000 UTF-8 bytes
    await generateStructured({
      ...options,
      role: "architect",
      projectId: "proj-spec",
      system: "Return JSON",
      prompt: longPrompt,
      maxOutputTokens: 8000,
    });

    // Gemini-2.5-Pro public-reference (2x margin):
    // input: 400,000 * 2 = 800,000 toman/M; output: 3,200,000 * 2 = 6,400,000 toman/M.
    // inputBound = Buffer.byteLength("Return JSON" + longPrompt, "utf8") + 4096 = 16,107.
    // Expected maxCost = ceil((16,107 * 800_000 + 8,000 * 6_400_000) / 1_000_000) = 64,086 toman
    // (previously charged all tokens at 6,400,000/M -> 154,285 toman).
    const moneyArg = h.reserve.mock.calls[0]?.[4] as { projectId?: string; amount: number } | undefined;
    expect(moneyArg?.projectId).toBe("proj-spec");
    expect(moneyArg?.amount).toBe(64_086);
  });
});
