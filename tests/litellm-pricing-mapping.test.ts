import { afterEach, describe, expect, it } from "vitest";
import {
  LITELLM_CODEGEN_OUTPUT_TOKENS,
  LITELLM_REASONING_MIN_OUTPUT_TOKENS,
  recommendedLiteLLMMaxOutputTokens,
  resolveRoleModelOverride,
} from "../src/lib/ai/agent-models";
import { estimateToman } from "../src/lib/ai/cost-estimate";
import {
  isLiteLLMTier,
  litellmTariff,
  mapModelToLiteLLMTier,
  resolveLiteLLMMaxOutputTokens,
  resolveLiteLLMReservationOutputTokens,
} from "../src/lib/ai/index";

const originalEnv = { ...process.env };

afterEach(() => {
  process.env = { ...originalEnv };
});

describe("LiteLLM gateway tier mapping and Toman tariff quotes", () => {
  it("maps requested models, economy flags, and quality profiles to LiteLLM slugs", () => {
    expect(isLiteLLMTier("tier-fast")).toBe(true);
    expect(isLiteLLMTier("tier-standard")).toBe(true);
    expect(isLiteLLMTier("tier-premium")).toBe(true);
    expect(isLiteLLMTier("Claude-Sonnet-4.6")).toBe(false);

    // Direct LiteLLM slugs are preserved
    expect(mapModelToLiteLLMTier("tier-fast")).toBe("tier-fast");
    expect(mapModelToLiteLLMTier("tier-standard")).toBe("tier-standard");
    expect(mapModelToLiteLLMTier("tier-premium")).toBe("tier-premium");

    // Provider/Arvan model names map to the right LiteLLM tier
    expect(mapModelToLiteLLMTier("Gemini-2.5-Flash")).toBe("tier-fast");
    expect(mapModelToLiteLLMTier("openai/gpt-4o-mini")).toBe("tier-fast");
    expect(mapModelToLiteLLMTier("Claude-Sonnet-4.6")).toBe("tier-premium");
    expect(mapModelToLiteLLMTier("anthropic/claude-sonnet-5-5")).toBe("tier-premium");
    expect(mapModelToLiteLLMTier("Gemini-3.1-Pro-Preview")).toBe("tier-premium");
    expect(mapModelToLiteLLMTier("deepseek-v4-pro")).toBe("tier-standard");
    expect(mapModelToLiteLLMTier("openai/gpt-4o")).toBe("tier-standard");

    // Economy and qualityProfile overrides
    expect(mapModelToLiteLLMTier("deepseek-v4-pro", { economy: true })).toBe("tier-fast");
    expect(mapModelToLiteLLMTier("deepseek-v4-pro", { qualityProfile: "economy" })).toBe("tier-fast");
    expect(mapModelToLiteLLMTier("deepseek-v4-pro", { qualityProfile: "flagship" })).toBe("tier-premium");
  });

  it("produces valid positive Toman quotes and estimateToman > 0 for all three LiteLLM tiers", () => {
    process.env.AI_GATEWAY_KIND = "litellm";

    for (const tier of ["tier-fast", "tier-standard", "tier-premium"] as const) {
      const quote = litellmTariff(tier);
      expect(quote.inputTomanPerMillion).toBeGreaterThan(0);
      expect(quote.outputTomanPerMillion).toBeGreaterThan(0);
      expect(Date.parse(quote.updatedAt)).not.toBeNaN();

      const maxCost = estimateToman(quote, 8_192, 4_096);
      expect(maxCost).not.toBeNull();
      expect(maxCost!).toBeGreaterThan(0);
    }

    // Tier ordering: fast < standard < premium
    expect(litellmTariff("tier-fast").outputTomanPerMillion).toBeLessThan(
      litellmTariff("tier-standard").outputTomanPerMillion,
    );
    expect(litellmTariff("tier-standard").outputTomanPerMillion).toBeLessThan(
      litellmTariff("tier-premium").outputTomanPerMillion,
    );
  });

  it("respects LITELLM_MODEL_PRICING_JSON when configured", () => {
    const nowIso = new Date().toISOString();
    process.env.LITELLM_MODEL_PRICING_JSON = JSON.stringify({
      "tier-standard": {
        inputTomanPerMillion: 75_000,
        outputTomanPerMillion: 250_000,
        updatedAt: nowIso,
      },
    });

    const quote = litellmTariff("tier-standard");
    expect(quote.inputTomanPerMillion).toBe(75_000);
    expect(quote.outputTomanPerMillion).toBe(250_000);
    expect(estimateToman(quote, 10_000, 4_000)).toBe(1750);
  });

  it("resolves LiteLLM tier slugs in resolveRoleModelOverride when litellmEnabled is true", () => {
    expect(
      resolveRoleModelOverride("architect", { arvanEnabled: false, litellmEnabled: true, economy: false }),
    ).toBe("tier-standard");
    expect(
      resolveRoleModelOverride("frontend", { arvanEnabled: false, litellmEnabled: true, economy: true }),
    ).toBe("tier-fast");
    expect(
      resolveRoleModelOverride("reviewer", {
        arvanEnabled: false,
        litellmEnabled: true,
        economy: false,
        qualityProfile: "flagship",
      }),
    ).toBe("tier-premium");
  });

  it("raises maxOutputTokens for LiteLLM DeepSeek tiers (16384 min, 24576 for backend/frontend codegen) while keeping reservation bounded", () => {
    expect(recommendedLiteLLMMaxOutputTokens("architect", { purpose: "spec" })).toBe(
      LITELLM_REASONING_MIN_OUTPUT_TOKENS,
    );
    expect(recommendedLiteLLMMaxOutputTokens("backend", { purpose: "code" })).toBe(
      LITELLM_CODEGEN_OUTPUT_TOKENS,
    );
    expect(recommendedLiteLLMMaxOutputTokens("frontend", { step: "frontend" })).toBe(
      LITELLM_CODEGEN_OUTPUT_TOKENS,
    );

    // Planning/spec on tier-fast or tier-standard gets at least 16384
    expect(
      resolveLiteLLMMaxOutputTokens({
        requestedMaxOutputTokens: 3500,
        model: "tier-fast",
        role: "architect",
        purpose: "spec",
      }),
    ).toBe(16_384);

    // Backend & Frontend codegen on tier-standard / tier-fast get 24576
    expect(
      resolveLiteLLMMaxOutputTokens({
        requestedMaxOutputTokens: 12000,
        model: "tier-standard",
        role: "backend",
        purpose: "code",
        step: "backend-logic",
      }),
    ).toBe(24_576);

    expect(
      resolveLiteLLMMaxOutputTokens({
        requestedMaxOutputTokens: 16000,
        model: "tier-fast",
        role: "frontend",
        purpose: "code",
      }),
    ).toBe(24_576);

    // Reservation output tokens stay bounded (<= 12,000) so estimateToman stays positive & reasonable
    const reservationOut = resolveLiteLLMReservationOutputTokens(12_000, 24_576);
    expect(reservationOut).toBe(12_000);
    const quote = litellmTariff("tier-standard");
    const boundedCost = estimateToman(quote, 12_000, reservationOut);
    const rawUnboundedCost = estimateToman(quote, 12_000, 24_576);
    expect(boundedCost).not.toBeNull();
    expect(boundedCost!).toBeGreaterThan(0);
    expect(boundedCost!).toBeLessThan(rawUnboundedCost!);
  });
});
