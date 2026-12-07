import { afterEach, describe, expect, it, vi } from "vitest";
import { assessModelWorkload, selectAdaptiveArvanModel, type ModelWorkload } from "../src/lib/ai/adaptive-routing";
import { resolveRoleModelOverride } from "../src/lib/ai/agent-models";

const simple: ModelWorkload = {
  step: "frontend", role: "frontend", promptBytes: 1200, screens: 2, features: ["رزومه"],
  entities: 0, modules: 0, needsBackend: false, writeRoutes: 0, tables: 0, hasImages: false,
};
const booking: ModelWorkload = { ...simple, step: "backend", role: "backend", needsBackend: true, features: ["رزرو هم‌زمان"] };
const verifiedModelIds = ["Gemini-2.5-Flash", "GPT-5.4"];

afterEach(() => vi.unstubAllEnvs());

describe("opt-in adaptive Arvan stage routing", () => {
  it("uses a lightweight model for simple sites and a stronger one for critical data logic", () => {
    const policy = { economy: false, verifiedModelIds };
    expect(selectAdaptiveArvanModel(simple, policy)?.model).toBe("Gemini-2.5-Flash");
    expect(selectAdaptiveArvanModel(booking, policy)).toMatchObject({ model: "GPT-5.4", reason: "sensitive-server-logic" });
    expect(assessModelWorkload({ ...simple, features: ["محاسبهٔ علمی"] }).tier).toBe("complex");
    expect(assessModelWorkload({ ...booking, features: ["Basic CRUD"], writeRoutes: 5 }).tier).toBe("complex");
    expect(assessModelWorkload({ ...booking, features: ["Basic CRUD"] }).tier).toBe("light");
  });
  it("promotes capacity-limited education without promoting a read-only capacity display", () => {
    const policy = { economy: false, verifiedModelIds };
    expect(selectAdaptiveArvanModel({ ...booking, features: ["ثبت‌نام دوره", "ظرفیت محدود کلاس"] }, policy)?.model).toBe("GPT-5.4");
    expect(selectAdaptiveArvanModel({ ...booking, features: ["class enrollment with limited seats"] }, policy)?.model).toBe("GPT-5.4");
    expect(selectAdaptiveArvanModel({ ...booking, features: ["معرفی کلاس و نمایش ظرفیت سالن"] }, policy)?.model).toBe("Gemini-2.5-Flash");
  });
  it("does not promote economy plans, unverified model IDs, or vision calls", () => {
    expect(selectAdaptiveArvanModel(booking, { economy: true, verifiedModelIds })?.model).toBe("Gemini-2.5-Flash");
    expect(selectAdaptiveArvanModel(booking, { economy: false, verifiedModelIds: ["Gemini-2.5-Flash"] })).toBeUndefined();
    expect(selectAdaptiveArvanModel({ ...simple, hasImages: true }, { economy: false, verifiedModelIds })).toBeUndefined();
  });
  it("keeps explicit overrides and rolls back to existing defaults when disabled", () => {
    vi.stubEnv("AI_ADAPTIVE_ARVAN_MODELS", verifiedModelIds.join(","));
    const opts = { arvanEnabled: true, economy: false, workload: booking };
    vi.stubEnv("AI_ADAPTIVE_MODEL_ROUTING", "0");
    const legacy = resolveRoleModelOverride("backend", opts);
    vi.stubEnv("AI_ADAPTIVE_MODEL_ROUTING", "1");
    expect(resolveRoleModelOverride("backend", opts)).toBe("GPT-5.4");
    vi.stubEnv("ARVAN_AGENT_BACKEND_MODEL", "Kimi-K2.6");
    expect(resolveRoleModelOverride("backend", opts)).toBe("Kimi-K2.6");
    expect(resolveRoleModelOverride("backend", { ...opts, runRoleModels: { backend: "Gemini-2.5-Flash" } })).toBe("Gemini-2.5-Flash");
    vi.unstubAllEnvs();
    vi.stubEnv("AI_ADAPTIVE_MODEL_ROUTING", "0");
    expect(resolveRoleModelOverride("backend", opts)).toBe(legacy);
  });
});
