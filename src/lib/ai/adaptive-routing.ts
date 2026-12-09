import type { AgentRole } from "../agents/contracts";

export interface ModelWorkload {
  step: string;
  role: AgentRole;
  promptBytes: number;
  screens: number;
  features: readonly string[];
  entities: number;
  modules: number;
  needsBackend: boolean;
  writeRoutes: number;
  tables: number;
  hasImages: boolean;
}

export type ModelRouteClass = "light" | "complex";
export type ModelRouteReason = "small-step" | "sensitive-server-logic" | "large-step";
export type ModelCapability = "structured_json" | "fast_ui" | "code_logic" | "contract_reasoning" | "vision";

export interface AdaptiveModelProfile {
  id: string;
  tier: ModelRouteClass;
  capabilities: readonly ModelCapability[];
}

/**
 * Verified non-GPT, non-Claude Arvan model capability registry used by opt-in adaptive routing.
 * Selection is driven purely by stage complexity, required capabilities, and the configurable
 * allowlist (`AI_ADAPTIVE_ARVAN_MODELS`) — never by the caller's commercial plan tier.
 */
export const ADAPTIVE_MODEL_PROFILES: readonly AdaptiveModelProfile[] = [
  {
    id: "Gemini-2.5-Flash",
    tier: "light",
    capabilities: ["structured_json", "fast_ui", "code_logic", "vision"],
  },
  {
    id: "Gemini-2.5-Flash-lite",
    tier: "light",
    capabilities: ["structured_json", "fast_ui"],
  },
  {
    id: "Kimi-K2.6",
    tier: "complex",
    capabilities: ["structured_json", "fast_ui", "code_logic", "contract_reasoning"],
  },
  {
    id: "Gemini-2.5-Pro",
    tier: "complex",
    capabilities: ["structured_json", "fast_ui", "code_logic", "contract_reasoning", "vision"],
  },
  {
    id: "Gemini-3.1-Pro-Preview",
    tier: "complex",
    capabilities: ["structured_json", "fast_ui", "code_logic", "contract_reasoning", "vision"],
  },
];

const PROFILE_BY_ID = new Map(ADAPTIVE_MODEL_PROFILES.map((profile) => [profile.id, profile]));

const DISALLOWED_ADAPTIVE_MODEL_RE =
  /(?:^|\/)(?:gpt(?:[-.\s]|$)|o[134](?:[-.\s]|$)|claude(?:[-.\s]|$))|^(?:openai|anthropic)\//i;

/** Opt-in flag controlling decoupled adaptive routing and staged backend generation. */
export function isAdaptiveModelRoutingEnabled(raw = process.env.AI_ADAPTIVE_MODEL_ROUTING): boolean {
  return /^(1|true)$/i.test(raw?.trim() ?? "");
}

/** Blocks GPT and Claude family models from automatic adaptive routing and experimental fallback. */
export function isDisallowedAdaptiveModel(modelId: string): boolean {
  return DISALLOWED_ADAPTIVE_MODEL_RE.test(modelId.trim());
}

/** Parses the configurable allowlist (`AI_ADAPTIVE_ARVAN_MODELS`), always excluding GPT/Claude models. */
export function parseAdaptiveModelAllowlist(raw = process.env.AI_ADAPTIVE_ARVAN_MODELS): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of (raw ?? "").split(",")) {
    const id = part.trim();
    if (!id || seen.has(id) || isDisallowedAdaptiveModel(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

const sensitiveLogic =
  /رزرو|هم[‌ -]?زمان|موجودی|محاسب|پرداخت|سطح دسترسی|تراکنش|\b(?:bookings?|reservations?|concurren\w*|inventory|calculat\w*|payments?|permissions?|transactions?)\b/i;

export function hasCapacityConstraint(features: readonly string[]): boolean {
  const text = features.join(" ");
  const enrolls = /ثبت[‌\s-]*نام|پذیرش|\b(?:enrol\w*|registration|sign[ -]?up|admission)\b/i.test(text);
  const limits = /ظرفیت|سهمیه|تعداد جا|صندلی|\b(?:capacity|seats?|spots?|quota)\b/i.test(text);
  return enrolls && limits;
}

export function requiredCapabilityForWorkload(w: ModelWorkload, tier: ModelRouteClass): ModelCapability {
  if (w.hasImages) return "vision";
  if (w.role === "architect" || w.step === "architecture" || w.step === "backend-schema") {
    return tier === "complex" ? "contract_reasoning" : "structured_json";
  }
  if (w.role === "backend" || w.role === "debugger" || w.step === "backend-logic") {
    return "code_logic";
  }
  if (w.role === "frontend") {
    return tier === "complex" ? "code_logic" : "fast_ui";
  }
  return "structured_json";
}

export function assessModelWorkload(w: ModelWorkload): { tier: ModelRouteClass; reason: ModelRouteReason } {
  const isBackendOrContractStep =
    w.role === "backend" ||
    w.step === "backend-schema" ||
    w.step === "backend-logic" ||
    (w.role === "architect" && w.step === "architecture");

  if (
    w.needsBackend &&
    isBackendOrContractStep &&
    (w.features.some((feature) => sensitiveLogic.test(feature)) || hasCapacityConstraint(w.features))
  ) {
    return { tier: "complex", reason: "sensitive-server-logic" };
  }

  if (
    w.role === "frontend" &&
    w.step !== "frontend-foundation" &&
    w.features.some((feature) => /محاسب|شبیه[‌ -]?سازی|\b(?:calculat\w*|simulat\w*)\b/i.test(feature))
  ) {
    return { tier: "complex", reason: "large-step" };
  }

  if (
    w.promptBytes >= (w.role === "backend" || w.role === "debugger" ? 36_000 : 60_000) ||
    ((w.role === "backend" || w.role === "architect") && (w.writeRoutes >= 4 || w.tables >= 5 || w.entities >= 6)) ||
    (w.role === "frontend" &&
      w.step !== "frontend-foundation" &&
      (w.screens >= 7 || w.features.length >= 16 || w.modules >= 5))
  ) {
    return { tier: "complex", reason: "large-step" };
  }

  return { tier: "light", reason: "small-step" };
}

function preferredCandidateOrder(
  workload: ModelWorkload,
  tier: ModelRouteClass,
  capability: ModelCapability,
): readonly string[] {
  if (capability === "vision") {
    return tier === "complex"
      ? ["Gemini-2.5-Pro", "Gemini-3.1-Pro-Preview", "Gemini-2.5-Flash"]
      : ["Gemini-2.5-Flash", "Gemini-2.5-Pro", "Gemini-3.1-Pro-Preview"];
  }
  if (tier === "light") {
    return ["Gemini-2.5-Flash", "Gemini-2.5-Flash-lite", "Kimi-K2.6", "Gemini-2.5-Pro", "Gemini-3.1-Pro-Preview"];
  }
  // Complex tier: never downgrade to light-only models; rank by stage specialization.
  if (capability === "contract_reasoning") {
    return ["Gemini-2.5-Pro", "Kimi-K2.6", "Gemini-3.1-Pro-Preview"];
  }
  if (workload.role === "backend" || workload.role === "debugger" || workload.step === "backend-logic") {
    return ["Kimi-K2.6", "Gemini-2.5-Pro", "Gemini-3.1-Pro-Preview"];
  }
  return ["Kimi-K2.6", "Gemini-2.5-Pro", "Gemini-3.1-Pro-Preview"];
}

export interface AdaptiveModelDecision {
  model: string;
  tier: ModelRouteClass;
  reason: ModelRouteReason;
  capability: ModelCapability;
}

/**
 * Selects a verified non-GPT/non-Claude Arvan model based strictly on stage complexity,
 * stage capability requirements, and the configurable allowlist (`verifiedModelIds`).
 * Commercial plan tier is intentionally ignored here; spend/call guards enforce budgets.
 */
export function selectAdaptiveArvanModel(
  workload: ModelWorkload,
  options: { verifiedModelIds: readonly string[] },
): AdaptiveModelDecision | undefined {
  // Vision keeps existing provider policy unless a verified vision-capable model is explicitly allowed.
  if (workload.hasImages) return undefined;

  const allowed = new Set(
    options.verifiedModelIds
      .map((id) => id.trim())
      .filter((id) => id.length > 0 && !isDisallowedAdaptiveModel(id)),
  );
  if (allowed.size === 0) return undefined;

  const decision = assessModelWorkload(workload);
  const capability = requiredCapabilityForWorkload(workload, decision.tier);
  const ranked = preferredCandidateOrder(workload, decision.tier, capability);

  for (const candidateId of ranked) {
    if (!allowed.has(candidateId) || isDisallowedAdaptiveModel(candidateId)) continue;
    const profile = PROFILE_BY_ID.get(candidateId);
    if (!profile) continue;
    if (!profile.capabilities.includes(capability)) continue;
    // Never silently downgrade a complex step to a light-only model.
    if (decision.tier === "complex" && profile.tier !== "complex") continue;
    return { model: candidateId, ...decision, capability };
  }

  return undefined;
}

/**
 * Selects an experimental fallback model when adaptive routing is enabled.
 * Strictly excludes GPT/Claude models and respects the configurable allowlist and stage tier.
 */
export function selectAdaptiveArvanFallback(
  currentModel: string,
  workload: ModelWorkload | undefined,
  verifiedModelIds: readonly string[],
): string | undefined {
  const allowed = new Set(
    verifiedModelIds
      .map((id) => id.trim())
      .filter((id) => id.length > 0 && id !== currentModel && !isDisallowedAdaptiveModel(id)),
  );
  if (allowed.size === 0) return undefined;

  const decision = workload ? assessModelWorkload(workload) : { tier: "complex" as const, reason: "large-step" as const };
  const capability = workload ? requiredCapabilityForWorkload(workload, decision.tier) : "structured_json";
  const ranked = workload
    ? preferredCandidateOrder(workload, decision.tier, capability)
    : ["Kimi-K2.6", "Gemini-2.5-Pro", "Gemini-3.1-Pro-Preview", "Gemini-2.5-Flash"];

  for (const candidateId of ranked) {
    if (!allowed.has(candidateId) || isDisallowedAdaptiveModel(candidateId)) continue;
    const profile = PROFILE_BY_ID.get(candidateId);
    if (!profile) continue;
    if (!profile.capabilities.includes(capability)) continue;
    if (decision.tier === "complex" && profile.tier !== "complex") continue;
    return candidateId;
  }

  return undefined;
}
