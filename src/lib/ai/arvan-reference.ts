import snapshot from "./arvan-price-snapshot.json";
import type { AgentRole } from "../agents/contracts";

/** Display names from the public price list are not API model identifiers. */
export const arvanReference = snapshot;
// Catalog-verified ArvanCloud AIaaS request IDs (confirmed against GET /v1/models
// and arvancloud.ir/fa/pricing/aiaas).
// Keep long UI output on Flash. Kimi replaces the Pro route that returned HTTP 424.
export const arvanDefaultModels: Record<AgentRole, string> = {
  architect: "Kimi-K2.6",
  designer: "Gemini-2.5-Flash",
  frontend: "Gemini-2.5-Flash",
  backend: "Gemini-2.5-Flash",
  reviewer: "Kimi-K2.6",
  debugger: "Kimi-K2.6",
};
export const arvanDefaultModel = "Gemini-2.5-Pro";

/** Known 424 route. Keep its tariff for historical accounting and explicit selections. */
export function isRetiredArvanAutoRoute(model: string): boolean {
  return /^(?:google\/)?gemini-2\.5-pro$/i.test(model.trim());
}

/** Ordered verified fallback models on Arvan gateway when the primary model is unavailable. */
export function arvanFallbackCandidates(
  role: AgentRole | undefined,
  currentModel: string,
  excludedModels?: ReadonlySet<string>,
): string[] {
  const envRole = role ? process.env[`ARVAN_AGENT_${role.toUpperCase()}_FALLBACK_MODEL`]?.trim() : undefined;
  const envGlobal = process.env.ARVAN_FALLBACK_MODEL?.trim();
  const premium = /^(1|true)$/i.test(process.env.AI_ALLOW_PREMIUM_MODELS?.trim() ?? "");
  const orderedDefaults = premium
    ? ["Claude-Sonnet-4.6", "GPT-5.4", "Gemini-3.1-Pro-Preview", "Claude-Opus-4.6", "Gemini-3-Flash-Preview"]
    : arvanResponseMatchesRequestedModel("Gemini-2.5-Flash", currentModel)
      ? ["Kimi-K2.6", "Gemini-3.1-Pro-Preview"]
      : ["Gemini-2.5-Flash", "Kimi-K2.6", "Gemini-3.1-Pro-Preview"];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const candidate of [envRole, envGlobal, ...orderedDefaults]) {
    if (!candidate) continue;
    if (seen.has(candidate)) continue;
    if (arvanResponseMatchesRequestedModel(candidate, currentModel)) continue;
    if (isRetiredArvanAutoRoute(candidate)) continue;
    if (excludedModels && [...excludedModels].some((m) => arvanResponseMatchesRequestedModel(candidate, m))) continue;
    seen.add(candidate);
    out.push(candidate);
  }
  return out;
}

/** Verified fallback model on Arvan gateway when the primary model is unavailable. */
export function arvanFallbackModel(role: AgentRole | undefined, currentModel: string): string | undefined {
  return arvanFallbackCandidates(role, currentModel)[0];
}

/**
 * Catalog-verified ArvanCloud AIaaS request IDs (confirmed against GET /v1/models
 * and arvancloud.ir/fa/pricing/aiaas) mapped to their exact snapshot pricing name
 * and canonical upstream response model IDs observed from Arvan.
 * Unknown model IDs fail closed (null tariff).
 */
export const ARVAN_VERIFIED_MODELS: Record<
  string,
  { priceName: string; responseIds: readonly string[] }
> = {
  "Gemini-2.5-Pro": {
    priceName: "Gemini 2.5 Pro",
    responseIds: ["google/gemini-2.5-pro"],
  },
  "Gemini-2.5-Flash": {
    priceName: "Gemini 2.5 Flash",
    responseIds: ["google/gemini-2.5-flash"],
  },
  "Kimi-K2.6": {
    priceName: "Kimi K2.6",
    responseIds: ["moonshotai/kimi-k2.6"],
  },
  "Claude-Sonnet-4.6": {
    priceName: "Claude Sonnet 4.6",
    responseIds: ["anthropic/claude-sonnet-4.6"],
  },
  "Claude-Opus-4.6": {
    priceName: "Claude Opus 4.6",
    responseIds: ["anthropic/claude-opus-4.6"],
  },
  "Claude-Opus-4.7": {
    priceName: "Claude Opus 4.7",
    responseIds: ["anthropic/claude-opus-4.7"],
  },
  "GPT-5.4": {
    priceName: "GPT-5.4",
    responseIds: ["openai/gpt-5.4", "gpt-5.4-2026-03-05"],
  },
  "GPT-5.2-Codex": {
    priceName: "GPT-5.2 Codex",
    responseIds: ["openai/gpt-5.2-codex"],
  },
  "Gemini-3.1-Pro-Preview": {
    priceName: "Gemini 3.1 Pro Preview",
    responseIds: ["google/gemini-3.1-pro-preview"],
  },
  "Gemini-3-Flash-Preview": {
    priceName: "Gemini 3 Flash Preview",
    responseIds: ["google/gemini-3-flash-preview"],
  },
};

/** Arvan may return a vendor-prefixed canonical ID (e.g. google/gemini-2.5-pro) for a catalog request ID. */
export function arvanResponseMatchesRequestedModel(requested: string, returned: string): boolean {
  if (requested === returned) return true;
  const entry = ARVAN_VERIFIED_MODELS[requested];
  return Boolean(entry?.responseIds.includes(returned));
}

/** Only exact, catalog-verified Arvan IDs have snapshot prices. Unknown IDs must fail closed. */
export function arvanReferenceRate(model: string) {
  const entry = ARVAN_VERIFIED_MODELS[model];
  if (!entry) return null;
  const price = snapshot.models.find((item) => item.name === entry.priceName);
  return price
    ? {
        inputTomanPerMillion: price.inputTomanPerMillion,
        outputTomanPerMillion: price.outputTomanPerMillion,
        updatedAt: `${snapshot.retrievedAt}T00:00:00Z`,
        source: "public-reference" as const,
      }
    : null;
}

export const arvanRoleRecommendations = [
  { role: "معمار محصول", model: "Kimi K2.6" },
  { role: "طراح UI/UX", model: "Gemini 2.5 Flash" },
  { role: "توسعه‌دهنده رابط کاربری", model: "Gemini 2.5 Flash" },
  { role: "توسعه‌دهنده سرور", model: "Gemini 2.5 Flash" },
  { role: "ارزیاب کیفیت", model: "Kimi K2.6" },
  { role: "متخصص رفع خطا", model: "Kimi K2.6" },
] as const;

/** Public-list example only: no rounding per token and no external API call. */
export function estimateReferencePrice(model: string, inputTokens: number, outputTokens: number): number | null {
  const price = snapshot.models.find(entry => entry.name === model);
  if (!price || !Number.isSafeInteger(inputTokens) || inputTokens < 0 || !Number.isSafeInteger(outputTokens) || outputTokens < 0) return null;
  const amount = Math.ceil((inputTokens * price.inputTomanPerMillion + outputTokens * price.outputTomanPerMillion) / 1_000_000);
  return Number.isSafeInteger(amount) ? amount : null;
}
