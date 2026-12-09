import { afterEach, describe, expect, it, vi } from "vitest";
import {
  assessModelWorkload,
  isDisallowedAdaptiveModel,
  parseAdaptiveModelAllowlist,
  selectAdaptiveArvanFallback,
  selectAdaptiveArvanModel,
  type ModelWorkload,
} from "../src/lib/ai/adaptive-routing";
import { resolveRoleModelOverride } from "../src/lib/ai/agent-models";

const simple: ModelWorkload = {
  step: "frontend",
  role: "frontend",
  promptBytes: 1200,
  screens: 2,
  features: ["رزومه"],
  entities: 0,
  modules: 0,
  needsBackend: false,
  writeRoutes: 0,
  tables: 0,
  hasImages: false,
};
const archContract: ModelWorkload = {
  ...simple,
  step: "architecture",
  role: "architect",
  needsBackend: true,
  features: ["ثبت‌نام دوره", "ظرفیت محدود کلاس"],
};
const schemaStep: ModelWorkload = {
  ...archContract,
  step: "backend-schema",
  role: "backend",
};
const logicStep: ModelWorkload = {
  ...archContract,
  step: "backend-logic",
  role: "backend",
};
const booking: ModelWorkload = {
  ...simple,
  step: "backend",
  role: "backend",
  needsBackend: true,
  features: ["رزرو هم‌زمان"],
};
const verifiedModelIds = ["Gemini-2.5-Flash", "Kimi-K2.6", "Gemini-2.5-Pro"];

afterEach(() => vi.unstubAllEnvs());

describe("opt-in decoupled adaptive Arvan routing (no GPT/Claude)", () => {
  it("selects models by stage complexity and required capability from the configurable allowlist", () => {
    const policy = { verifiedModelIds };
    expect(selectAdaptiveArvanModel(simple, policy)).toMatchObject({
      model: "Gemini-2.5-Flash",
      tier: "light",
      capability: "fast_ui",
    });
    expect(selectAdaptiveArvanModel(archContract, policy)).toMatchObject({
      model: "Kimi-K2.6",
      tier: "complex",
      reason: "sensitive-server-logic",
      capability: "contract_reasoning",
    });
    expect(selectAdaptiveArvanModel(schemaStep, policy)).toMatchObject({
      model: "Kimi-K2.6",
      tier: "complex",
      reason: "sensitive-server-logic",
      capability: "contract_reasoning",
    });
    expect(selectAdaptiveArvanModel(logicStep, policy)).toMatchObject({
      model: "Kimi-K2.6",
      tier: "complex",
      reason: "sensitive-server-logic",
      capability: "code_logic",
    });
    expect(selectAdaptiveArvanModel(booking, policy)).toMatchObject({
      model: "Kimi-K2.6",
      tier: "complex",
      reason: "sensitive-server-logic",
    });
    expect(assessModelWorkload({ ...simple, features: ["محاسبهٔ علمی"] }).tier).toBe("complex");
    expect(assessModelWorkload({ ...booking, features: ["Basic CRUD"], writeRoutes: 5 }).tier).toBe("complex");
    expect(assessModelWorkload({ ...booking, features: ["Basic CRUD"] }).tier).toBe("light");
  });

  it("promotes capacity-limited education without promoting a read-only capacity display", () => {
    const policy = { verifiedModelIds };
    expect(selectAdaptiveArvanModel({ ...booking, features: ["ثبت‌نام دوره", "ظرفیت محدود کلاس"] }, policy)?.model).toBe(
      "Kimi-K2.6",
    );
    expect(selectAdaptiveArvanModel({ ...booking, features: ["class enrollment with limited seats"] }, policy)?.model).toBe(
      "Kimi-K2.6",
    );
    expect(selectAdaptiveArvanModel({ ...booking, features: ["معرفی کلاس و نمایش ظرفیت سالن"] }, policy)?.model).toBe(
      "Gemini-2.5-Flash",
    );
  });

  it("decouples automatic model selection from commercial plans (economy vs paid choose the same model)", () => {
    vi.stubEnv("AI_ADAPTIVE_MODEL_ROUTING", "1");
    vi.stubEnv("AI_ADAPTIVE_ARVAN_MODELS", verifiedModelIds.join(","));

    const paidLogic = resolveRoleModelOverride("backend", { arvanEnabled: true, economy: false, workload: logicStep });
    const freeLogic = resolveRoleModelOverride("backend", { arvanEnabled: true, economy: true, workload: logicStep });
    expect(paidLogic).toBe("Kimi-K2.6");
    expect(freeLogic).toBe("Kimi-K2.6");

    const paidArch = resolveRoleModelOverride("architect", { arvanEnabled: true, economy: false, workload: archContract });
    const freeArch = resolveRoleModelOverride("architect", { arvanEnabled: true, economy: true, workload: archContract });
    expect(paidArch).toBe("Kimi-K2.6");
    expect(freeArch).toBe("Kimi-K2.6");
  });

  it("strictly excludes GPT and Claude from adaptive routing and experimental fallback even if listed in allowlist", () => {
    expect(isDisallowedAdaptiveModel("GPT-5.4")).toBe(true);
    expect(isDisallowedAdaptiveModel("openai/gpt-5.4")).toBe(true);
    expect(isDisallowedAdaptiveModel("Claude-Sonnet-4.6")).toBe(true);
    expect(isDisallowedAdaptiveModel("anthropic/claude-sonnet-4.6")).toBe(true);
    expect(isDisallowedAdaptiveModel("Kimi-K2.6")).toBe(false);
    expect(isDisallowedAdaptiveModel("Gemini-2.5-Pro")).toBe(true);
    expect(isDisallowedAdaptiveModel("google/gemini-2.5-pro")).toBe(true);

    expect(parseAdaptiveModelAllowlist("Gemini-2.5-Flash,GPT-5.4,Claude-Sonnet-4.6,Kimi-K2.6,Gemini-2.5-Pro")).toEqual([
      "Gemini-2.5-Flash",
      "Kimi-K2.6",
    ]);

    // If allowlist contains ONLY GPT/Claude + Flash, complex step must NOT pick GPT/Claude or silently downgrade to Flash.
    expect(
      selectAdaptiveArvanModel(logicStep, {
        verifiedModelIds: ["Gemini-2.5-Flash", "GPT-5.4", "Claude-Sonnet-4.6"],
      }),
    ).toBeUndefined();

    // Experimental fallback picks only verified non-GPT/non-Claude alternatives matching tier/capability.
    expect(
      selectAdaptiveArvanFallback("Kimi-K2.6", logicStep, [
        "Gemini-2.5-Flash",
        "GPT-5.4",
        "Claude-Sonnet-4.6",
        "Kimi-K2.6",
        "Gemini-2.5-Pro",
      ]),
    ).toBeUndefined();
    expect(
      selectAdaptiveArvanFallback("Gemini-2.5-Pro", archContract, [
        "Gemini-2.5-Flash",
        "GPT-5.4",
        "Claude-Sonnet-4.6",
        "Kimi-K2.6",
        "Gemini-2.5-Pro",
      ]),
    ).toBe("Kimi-K2.6");
    expect(selectAdaptiveArvanFallback("Kimi-K2.6", logicStep, ["Gemini-2.5-Flash", "GPT-5.4", "Claude-Sonnet-4.6"])).toBeUndefined();
  });

  it("does not promote unverified model IDs or vision calls", () => {
    expect(selectAdaptiveArvanModel(booking, { verifiedModelIds: ["Gemini-2.5-Flash"] })).toBeUndefined();
    expect(selectAdaptiveArvanModel({ ...simple, hasImages: true }, { verifiedModelIds })).toBeUndefined();
  });

  it("preserves manual override precedence and rolls back to legacy defaults when flag is disabled", () => {
    vi.stubEnv("AI_ADAPTIVE_ARVAN_MODELS", verifiedModelIds.join(","));
    const opts = { arvanEnabled: true, economy: false, workload: archContract };

    vi.stubEnv("AI_ADAPTIVE_MODEL_ROUTING", "0");
    const legacy = resolveRoleModelOverride("architect", opts);

    vi.stubEnv("AI_ADAPTIVE_MODEL_ROUTING", "1");
    expect(resolveRoleModelOverride("architect", opts)).toBe("Kimi-K2.6");
    // Explicit env override wins over adaptive routing (even on economy plan)
    vi.stubEnv("ARVAN_AGENT_ARCHITECT_MODEL", "Kimi-K2.6");
    expect(resolveRoleModelOverride("architect", opts)).toBe("Kimi-K2.6");
    expect(resolveRoleModelOverride("architect", { ...opts, economy: true })).toBe("Kimi-K2.6");
    // Per-run manual override has highest precedence (even if user explicitly picks a model)
    expect(resolveRoleModelOverride("architect", { ...opts, runRoleModels: { architect: "Gemini-2.5-Flash" } })).toBe(
      "Gemini-2.5-Flash",
    );

    vi.unstubAllEnvs();
    vi.stubEnv("AI_ADAPTIVE_MODEL_ROUTING", "0");
    expect(resolveRoleModelOverride("architect", opts)).toBe(legacy);
  });
});
