import { describe, expect, it, vi } from "vitest";
import {
  arvanReference,
  arvanReferenceRate,
  arvanDefaultModels,
  arvanFallbackModel,
  arvanRoleRecommendations,
  arvanResponseMatchesRequestedModel,
  estimateReferencePrice,
} from "../src/lib/ai/arvan-reference";

describe("Arvan public reference prices", () => {
  it("covers recommended roles with dated nonzero prices", () => {
    expect(arvanReference.models.length).toBeGreaterThan(50);
    expect(arvanReference.retrievedAt).toBe("2026-11-22");
    for (const item of arvanRoleRecommendations) expect(estimateReferencePrice(item.model, 10000, 3000)).toBeGreaterThan(0);
    expect(estimateReferencePrice("Gemini 2.5 Pro", 10000, 3000)).toBe(13600);
    expect(estimateReferencePrice("Kimi K2.6", 10000, 3000)).toBe(6880);
  });
  it("maps only catalog-verified Arvan IDs to reference rates, matches canonical response IDs, and respects expiry", async () => {
    const { estimateToman } = await import("../src/lib/ai/cost-estimate");
    expect(arvanDefaultModels.frontend).toBe("Gemini-2.5-Flash");
    expect(arvanDefaultModels.backend).toBe("Gemini-2.5-Flash");
    expect(arvanDefaultModels.architect).toBe("Kimi-K2.6");
    expect(arvanDefaultModels.debugger).toBe("Kimi-K2.6");
    expect(arvanReferenceRate("Gemini-2.5-Pro")).toMatchObject({ inputTomanPerMillion: 400000, outputTomanPerMillion: 3200000 });
    expect(arvanReferenceRate("Gemini-2.5-Flash")).toMatchObject({ inputTomanPerMillion: 96000, outputTomanPerMillion: 800000 });
    expect(arvanReferenceRate("Claude-Sonnet-4.6")).toMatchObject({ inputTomanPerMillion: 960000, outputTomanPerMillion: 4800000 });
    expect(arvanReferenceRate("GPT-5.4")).toMatchObject({ inputTomanPerMillion: 800000, outputTomanPerMillion: 4800000 });
    expect(arvanReferenceRate("unknown")).toBeNull();
    expect(arvanReferenceRate("gemini-2.5-pro")).toBeNull();
    expect(arvanResponseMatchesRequestedModel("Gemini-2.5-Pro", "google/gemini-2.5-pro")).toBe(true);
    expect(arvanResponseMatchesRequestedModel("Gemini-2.5-Flash", "google/gemini-2.5-flash")).toBe(true);
    expect(arvanResponseMatchesRequestedModel("Kimi-K2.6", "moonshotai/kimi-k2.6")).toBe(true);
    expect(arvanResponseMatchesRequestedModel("Claude-Sonnet-4.6", "anthropic/claude-sonnet-4.6")).toBe(true);
    expect(arvanResponseMatchesRequestedModel("GPT-5.4", "gpt-5.4-2026-03-05")).toBe(true);
    expect(arvanResponseMatchesRequestedModel("Gemini-2.5-Flash", "google/gemini-2.5-pro")).toBe(false);
    expect(estimateToman(arvanReferenceRate("Gemini-2.5-Pro"), 2, 6, Date.parse("2026-12-23T00:00:00Z"))).toBeNull();
  });
  it("excludes the known 424 route even when configured as an automatic fallback", () => {
    vi.stubEnv("ARVAN_AGENT_FRONTEND_FALLBACK_MODEL", "google/gemini-2.5-pro");
    vi.stubEnv("ARVAN_FALLBACK_MODEL", "Gemini-2.5-Pro");
    try {
      expect(arvanFallbackModel("frontend", "Gemini-2.5-Flash")).toBe("Kimi-K2.6");
      expect(arvanFallbackModel("frontend", "Kimi-K2.6")).toBe("Gemini-2.5-Flash");
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("does not treat unknown models or invalid usage as free", () => {
    expect(estimateReferencePrice("unknown", 10000, 3000)).toBeNull();
    expect(estimateReferencePrice("Gemini 2.5 Pro", -1, 1)).toBeNull();
  });
});
