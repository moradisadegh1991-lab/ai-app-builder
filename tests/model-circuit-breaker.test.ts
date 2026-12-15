import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getActiveModelCooldowns,
  isModelInCooldown,
  recordModelFailure,
  recordModelSuccess,
  resetModelCircuitBreaker,
} from "../src/lib/ai/model-circuit-breaker";

describe("Arvan model circuit breaker", () => {
  beforeEach(() => {
    resetModelCircuitBreaker();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    resetModelCircuitBreaker();
  });

  it("opens immediately on HTTP 404, expires into half-open after TTL, and clears on success", () => {
    const t0 = 1_700_000_000_000;
    expect(isModelInCooldown("Gemini-2.5-Flash", t0)).toBe(false);

    const opened = recordModelFailure("Gemini-2.5-Flash", 404, t0);
    expect(opened).toBe(true);
    expect(isModelInCooldown("Gemini-2.5-Flash", t0 + 1_000)).toBe(true);
    expect(isModelInCooldown("gemini-2.5-flash", t0 + 1_000)).toBe(true);
    expect(getActiveModelCooldowns(t0 + 1_000)).toHaveLength(1);

    // After default 15-minute cooldown expires, model is allowed as a half-open probe.
    expect(isModelInCooldown("Gemini-2.5-Flash", t0 + 15 * 60_000 + 1)).toBe(false);
    expect(getActiveModelCooldowns(t0 + 15 * 60_000 + 1)).toHaveLength(0);

    // Recording success immediately clears active cooldown.
    recordModelFailure("Gemini-2.5-Flash", 404, t0 + 20 * 60_000);
    expect(isModelInCooldown("Gemini-2.5-Flash", t0 + 20 * 60_000 + 100)).toBe(true);
    recordModelSuccess("Gemini-2.5-Flash");
    expect(isModelInCooldown("Gemini-2.5-Flash", t0 + 20 * 60_000 + 100)).toBe(false);
  });

  it("requires 3 consecutive HTTP 424 failures before opening cooldown and resets on success", () => {
    const t0 = 1_700_000_000_000;
    expect(recordModelFailure("Kimi-K2.6", 424, t0)).toBe(false);
    expect(isModelInCooldown("Kimi-K2.6", t0 + 100)).toBe(false);

    expect(recordModelFailure("Kimi-K2.6", 424, t0 + 200)).toBe(false);
    expect(isModelInCooldown("Kimi-K2.6", t0 + 300)).toBe(false);

    // Success resets consecutive count.
    recordModelSuccess("Kimi-K2.6");
    expect(recordModelFailure("Kimi-K2.6", 424, t0 + 400)).toBe(false);
    expect(recordModelFailure("Kimi-K2.6", 424, t0 + 500)).toBe(false);
    expect(recordModelFailure("Kimi-K2.6", 424, t0 + 600)).toBe(true);
    expect(isModelInCooldown("Kimi-K2.6", t0 + 700)).toBe(true);
  });
});
