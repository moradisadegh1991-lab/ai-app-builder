import type { z } from "zod";
import { DEFAULT_MARKET_USD_TO_TOMAN } from "../billing/exchange-rate";
import { enforceFreeTierRateLimit } from "../billing/free-tier";
import { enforceUserAndProjectSpendCaps } from "../billing/spend-cap";
import { activePlan, usageSummary } from "../billing/subscription";
import { walletBalanceToman } from "../billing/wallet";
import { env } from "../env";
import { HttpError } from "../http";
import { enforce } from "../rate-limit";
import { getIntegration } from "../integrations/store";
import { getRuntimeAiGatewaySettings } from "../platform/settings-store";
import { extractJsonObject } from "./json";
import { attachGatewayUsageMetrics } from "@/ai/reconcile-avalai";
import type { ModelTier } from "@/ai/router";
import { callProvider } from "./providers";
import { AiProviderError, CompletionTruncatedError } from "./errors";
import { estimateToman } from "./cost-estimate";
import { isLiaraGateway, liaraCatalogPrice, parseConfiguredModelPrice } from "./liara-pricing";
import { configuredLiaraPrice } from "./admin-pricing";
import {
  LITELLM_MAX_OUTPUT_TOKENS,
  LITELLM_REASONING_MIN_OUTPUT_TOKENS,
  recommendedLiteLLMMaxOutputTokens,
  resolveRoleModelOverride,
} from "./agent-models";
import {
  isAdaptiveModelRoutingEnabled,
  isPremiumAdaptiveModelsEnabled,
  parseAdaptiveModelAllowlist,
  selectAdaptiveArvanFallback,
  type ModelWorkload,
} from "./adaptive-routing";
import type { BuildQualityProfileId } from "./build-advisor";
import { arvanDefaultModel, arvanFallbackCandidates, arvanReferenceRate, arvanResponseMatchesRequestedModel } from "./arvan-reference";
import { isModelInCooldown, recordModelFailure, recordModelSuccess } from "./model-circuit-breaker";
import { isModelMissingFromCachedCatalog } from "./arvan-catalog-sync";
import { AI_PROVIDERS, AI_PROVIDER_LABELS, type AiProviderId, type CompletionImage } from "./types";
import { recordFinanceAttempt } from "../finance/usage-metadata";
import { reserveUsage, settleUsage, tokenReservation, releaseUsage } from "../workflows/budgets";
import { effectiveRunHardCapToman } from "../workflows/hard-cap";
import { parseRunOverrides, type AgentRole, type RunOverrides } from "../agents/contracts";

export { AI_PROVIDERS, AI_PROVIDER_LABELS, type AiProviderId };

const platformKeys: Record<AiProviderId, () => string | undefined> = {
  openai: env.openaiKey,
  anthropic: env.anthropicKey,
  gemini: env.geminiKey,
};

const defaultModels: Record<AiProviderId, () => string> = {
  openai: env.openaiModel,
  anthropic: env.anthropicModel,
  gemini: env.geminiModel,
};

// Free-plan users get the providers' smaller, cheaper models on central keys.
const economyModels: Record<AiProviderId, () => string> = {
  openai: env.openaiEconomyModel,
  anthropic: env.anthropicEconomyModel,
  gemini: env.geminiEconomyModel,
};

// Vendor prefix of model IDs on OpenAI-compatible gateways, e.g. "google/gemini-3.7-flash".
const gatewayVendors: Record<AiProviderId, string> = {
  openai: "openai",
  anthropic: "anthropic",
  gemini: "google",
};

const arvanEnabled = () => (process.env.AI_GATEWAY_KIND ?? "").trim().toLowerCase() === "arvan";
const litellmEnabled = () => (process.env.AI_GATEWAY_KIND ?? "").trim().toLowerCase() === "litellm";

const gatewayBaseUrl = () => {
  if (litellmEnabled()) {
    const litellmKey = env.litellmApiKey() ?? env.aiGatewayKey();
    const litellmUrl = env.litellmBaseUrl() ?? env.aiGatewayBaseUrl();
    return litellmKey && litellmUrl ? litellmUrl : undefined;
  }
  return env.aiGatewayKey() ? env.aiGatewayBaseUrl() : undefined;
};

const LITELLM_TIER_SLUGS: readonly ModelTier[] = ["tier-fast", "tier-standard", "tier-premium"];

const LITELLM_TIER_USD_PER_MILLION: Record<ModelTier, { inputUsd: number; outputUsd: number }> = {
  "tier-fast": { inputUsd: 0.15, outputUsd: 0.6 },
  "tier-standard": { inputUsd: 0.5, outputUsd: 2.0 },
  "tier-premium": { inputUsd: 3.0, outputUsd: 15.0 },
};

export function isLiteLLMTier(model: string): model is ModelTier {
  return (LITELLM_TIER_SLUGS as readonly string[]).includes(model.trim().toLowerCase());
}

/**
 * Maps any requested model ID, role, or quality profile to one of the 3 LiteLLM slugs
 * (`tier-fast`, `tier-standard`, `tier-premium`) when `AI_GATEWAY_KIND=litellm`.
 */
export function mapModelToLiteLLMTier(
  model: string | undefined,
  opts?: { economy?: boolean; role?: AgentRole; qualityProfile?: BuildQualityProfileId },
): ModelTier {
  const normalized = (model ?? "").trim().toLowerCase();
  if (isLiteLLMTier(normalized)) {
    return normalized;
  }
  if (opts?.qualityProfile === "flagship") {
    return "tier-premium";
  }
  if (
    normalized &&
    /(^|[/_-])(opus|sonnet|claude-3\.7|claude-4|claude-5|gpt-5|o1|o3|3\.1-pro|pro-preview|premium)/.test(normalized)
  ) {
    return "tier-premium";
  }
  if (
    opts?.economy ||
    opts?.qualityProfile === "economy" ||
    (normalized && /(^|[/_-])(flash|mini|haiku|nano|lite|fast|economy)/.test(normalized))
  ) {
    return "tier-fast";
  }
  if (opts?.role === "architect" && opts?.qualityProfile === "balanced") {
    return "tier-standard";
  }
  return "tier-standard";
}

/**
 * Returns a valid, fresh Toman tariff quote for LiteLLM tier slugs (`tier-fast`, `tier-standard`, `tier-premium`).
 * Guarantees positive input/output Toman-per-million rates so `estimateToman` always yields > 0.
 */
export function litellmTariff(model: string) {
  const tier = mapModelToLiteLLMTier(model);
  const raw = process.env.LITELLM_MODEL_PRICING_JSON;
  if (raw) {
    const configured = parseConfiguredModelPrice(raw, tier);
    if (configured) {
      return { ...configured, source: "environment-estimate" as const };
    }
  }
  const usdToToman = env.usdToToman() >= 10_000 ? env.usdToToman() : DEFAULT_MARKET_USD_TO_TOMAN;
  const rates = LITELLM_TIER_USD_PER_MILLION[tier];
  return {
    inputTomanPerMillion: Math.max(10_000, Math.round(rates.inputUsd * usdToToman)),
    outputTomanPerMillion: Math.max(40_000, Math.round(rates.outputUsd * usdToToman)),
    updatedAt: new Date().toISOString(),
    source: "environment-estimate" as const,
  };
}

/**
 * Raises `maxOutputTokens` for LiteLLM reasoning tiers (`tier-fast`, `tier-standard`) so DeepSeek
 * reasoning tokens + full frontend/backend code output complete without `CompletionTruncatedError`.
 */
export function resolveLiteLLMMaxOutputTokens(opts: {
  requestedMaxOutputTokens: number;
  model: string;
  role?: AgentRole;
  purpose?: string;
  step?: string;
}): number {
  const tier = mapModelToLiteLLMTier(opts.model);
  const requested = Math.max(1, Math.floor(opts.requestedMaxOutputTokens));
  if (tier === "tier-fast" || tier === "tier-standard") {
    const floor = recommendedLiteLLMMaxOutputTokens(opts.role, {
      purpose: opts.purpose,
      step: opts.step,
    });
    return Math.min(LITELLM_MAX_OUTPUT_TOKENS, Math.max(requested, floor));
  }
  if (opts.role === "frontend" || opts.role === "backend") {
    return Math.min(LITELLM_MAX_OUTPUT_TOKENS, Math.max(requested, LITELLM_REASONING_MIN_OUTPUT_TOKENS));
  }
  return Math.min(LITELLM_MAX_OUTPUT_TOKENS, requested);
}

/**
 * Bounds the pre-call reservation / `estimateToman` output token estimate when LiteLLM reasoning
 * headroom is added, preventing false insufficient-credit rejections while still settling exact
 * measured tokens post-call.
 */
export function resolveLiteLLMReservationOutputTokens(
  requestedMaxOutputTokens: number,
  effectiveMaxOutputTokens: number,
): number {
  const requested = Math.max(1, Math.floor(requestedMaxOutputTokens));
  const effective = Math.max(1, Math.floor(effectiveMaxOutputTokens));
  return Math.min(effective, Math.max(requested, 8_192), 12_000);
}

function validArvanGateway(gateway: string | undefined) {
  try { const u = new URL(gateway ?? ""); return u.protocol === "https:" && !u.username && !u.password && !u.search && !u.hash; } catch { return false; }
}
function gatewayPrice(gateway: string | undefined, source: string | null, model: string) {
  if (litellmEnabled()) {
    return source === "platform" ? Promise.resolve(litellmTariff(model)) : Promise.resolve(null);
  }
  if (!arvanEnabled()) {
    if (source === "platform" && isLiteLLMTier(model)) {
      return Promise.resolve(litellmTariff(model));
    }
    return configuredLiaraPrice(gateway, source, model);
  }
  if (source !== "platform" || !validArvanGateway(gateway)) return Promise.resolve(null);
  return Promise.resolve(arvanTariff(model));
}

function arvanTariff(model: string) {
  const raw = process.env.ARVAN_MODEL_PRICING_JSON;
  if (!raw) return arvanReferenceRate(model);
  const price = parseConfiguredModelPrice(raw, model);
  return price ? { ...price, source: "environment-estimate" as const } : null;
}

function hasCurrentArvanTariff(model: string) {
  return estimateToman(arvanTariff(model), 1, 1) !== null;
}

/** Accepts both full gateway IDs ("google/gemini-3.7-flash") and bare names ("gemini-3.7-flash"). */
function gatewayModel(provider: AiProviderId, model: string) {
  if (litellmEnabled()) return mapModelToLiteLLMTier(model);
  return arvanEnabled() || model.includes("/") ? model : `${gatewayVendors[provider]}/${model}`;
}

export function isAiProvider(value: string): value is AiProviderId {
  return (AI_PROVIDERS as readonly string[]).includes(value);
}

interface ResolvedKey {
  apiKey: string;
  gatewayBaseUrl?: string;
  usedPlatformKey: boolean;
  model: string;
}

/** A user's own key always wins; otherwise the platform key, within the plan's limits. */
async function resolveKey(userId: string, provider: AiProviderId): Promise<ResolvedKey> {
  const own = await getIntegration(userId, provider);
  if (own) {
    return {
      apiKey: own.secret,
      usedPlatformKey: false,
      model: own.metadata.model || defaultModels[provider](),
    };
  }
  const runtimeAi = await getRuntimeAiGatewaySettings().catch(() => null);
  const useRuntimeLiteLLM = runtimeAi ? runtimeAi.gatewayKind === "litellm" : litellmEnabled();
  const useRuntimeArvan = runtimeAi ? runtimeAi.gatewayKind === "arvan" : arvanEnabled();
  const gateway = runtimeAi?.gatewayBaseUrl || gatewayBaseUrl();
  if (useRuntimeArvan && !validArvanGateway(gateway)) throw new HttpError(503, "نشانی امن سرویس هوش مصنوعی پلتفرم تنظیم نشده است.");
  const runtimeProviderKey =
    provider === "openai"
      ? runtimeAi?.openaiApiKey
      : provider === "anthropic"
        ? runtimeAi?.anthropicApiKey
        : runtimeAi?.geminiApiKey;
  const platformKey = useRuntimeLiteLLM
    ? (runtimeAi?.gatewayApiKey || env.litellmApiKey() || env.aiGatewayKey())
    : gateway
      ? (runtimeAi?.gatewayApiKey || env.aiGatewayKey())
      : (runtimeProviderKey || platformKeys[provider]());
  if (!platformKey) {
    throw new HttpError(
      400,
      `کلید ${AI_PROVIDER_LABELS[provider]} روی پلتفرم تنظیم نشده است. در صفحه تنظیمات کلید شخصی خود را وارد کنید.`,
    );
  }
  const { plan } = await activePlan(userId);
  const model = useRuntimeLiteLLM
    ? plan.modelTier === "economy"
      ? (runtimeAi?.fastModel || "tier-fast")
      : (runtimeAi?.standardModel || "tier-standard")
    : gateway && useRuntimeArvan
      ? arvanDefaultModel
      : plan.modelTier === "economy"
        ? economyModels[provider]()
        : defaultModels[provider]();
  return gateway
    ? {
        apiKey: platformKey,
        gatewayBaseUrl: gateway,
        usedPlatformKey: true,
        model: gatewayModel(provider, model),
      }
    : { apiKey: platformKey, usedPlatformKey: true, model };
}

function formatReset(iso: string | null) {
  if (!iso) return "";
  const date = new Date(iso);
  return ` (آزاد شدن: ${date.toLocaleString("fa-IR", { timeZone: "Asia/Tehran", dateStyle: "short", timeStyle: "short" })})`;
}

/**
 * Blocks a call when the 5-hour or weekly token window of the plan is used up and the user
 * has no purchased token credit left. Whether the credit covers the call is decided
 * atomically by `reserve_ai_usage`.
 */
async function safeWalletBalanceToman(userId: string): Promise<number> {
  try {
    return await walletBalanceToman(userId);
  } catch {
    return 0;
  }
}

async function assertWithinPlan(userId: string): Promise<{ hasWalletOrCredit: boolean }> {
  const usage = await usageSummary(userId);
  if (usage.creditTokens > 0) return { hasWalletOrCredit: true };
  const overWindow = usage.window.used >= usage.window.limit;
  const overWeek = usage.week.used >= usage.week.limit;
  if (overWindow || overWeek) {
    if ((await safeWalletBalanceToman(userId)) > 0) return { hasWalletOrCredit: true };
    const hint = "برای ادامه، کیف پول را شارژ کنید، بستهٔ توکن بخرید، طرح را ارتقا دهید یا کلید API شخصی وارد کنید.";
    if (overWindow) {
      throw new HttpError(
        429,
        `سقف مصرف ۵ ساعته طرح «${usage.plan.name}» پر شده است${formatReset(usage.window.resetsAt)}. ${hint}`,
      );
    }
    throw new HttpError(
      429,
      `سقف مصرف هفتگی طرح «${usage.plan.name}» پر شده است${formatReset(usage.week.resetsAt)}. ${hint}`,
    );
  }
  return { hasWalletOrCredit: false };
}

/** Lists providers with where their key would come from, for the UI. */
export async function providerAvailability(userId: string) {
  const { plan } = await activePlan(userId);
  return Promise.all(
    AI_PROVIDERS.map(async (id) => {
      const own = await getIntegration(userId, id);
      const source: "user" | "platform" | null = own
        ? "user"
        : gatewayBaseUrl() || platformKeys[id]()
          ? "platform"
          : null;
      const baseModel = plan.modelTier === "economy" ? economyModels[id]() : defaultModels[id]();
      const platformModel = gatewayBaseUrl() && arvanEnabled() ? arvanDefaultModel : gatewayBaseUrl() ? gatewayModel(id, baseModel) : baseModel;
      const model = own ? own.metadata.model || defaultModels[id]() : platformModel;
      const configured = await gatewayPrice(gatewayBaseUrl(), source, model);
      const price = configured
        ? { inputPerMillion: configured.inputTomanPerMillion, outputPerMillion: configured.outputTomanPerMillion, currency: "IRT" as const, updatedAt: configured.updatedAt, source: configured.source }
        : isLiaraGateway(gatewayBaseUrl(), source) ? await liaraCatalogPrice(model) : null;
      return {
        id,
        label: AI_PROVIDER_LABELS[id],
        model,
        price,
        available: source !== null,
        source,
      };
    }),
  );
}

export interface StructuredCallOptions<T> {
  userId: string;
  projectId?: string;
  provider: AiProviderId;
  purpose: "spec" | "code" | "fix" | "edit";
  system: string;
  prompt: string;
  /** Reference images sent along with the prompt (vision). */
  images?: CompletionImage[];
  schema: z.ZodType<T>;
  maxOutputTokens: number;
  runId?: string;
  role?: AgentRole;
  workload?: ModelWorkload;
  signal?: AbortSignal;
  /** Optional user-selected budget/quality profile resolved authoritatively on the server. */
  qualityProfile?: BuildQualityProfileId;
  /** Optional overrides scoped strictly to this single workflow run. */
  runOverrides?: RunOverrides;
}

const MAX_ARVAN_RATE_LIMIT_RETRIES = 2;
const MAX_RETRY_AFTER_WAIT_MS = 15_000;
const DEFAULT_ARVAN_RETRY_WAIT_MS = 1_000;
const MAX_TRANSPORT_RETRIES = 2;
const MAX_GATEWAY_ERROR_RETRIES = 2;
const MAX_SCHEMA_RETRIES = 2;

function envFlagEnabled(value: string | undefined): boolean {
  const normalized = (value ?? "").trim().toLowerCase();
  return normalized === "1" || normalized === "true";
}

const autoFallbackDisabled = () => envFlagEnabled(process.env.AI_DISABLE_AUTO_FALLBACK);
const autoRetryDisabled = () => envFlagEnabled(process.env.AI_DISABLE_AUTO_RETRY);
const resilientRecoveryEnabled = () => envFlagEnabled(process.env.AI_RESILIENT_RECOVERY);

function waitForRetry(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) {
    signal?.throwIfAborted();
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal!.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

const MAX_ARVAN_404_FALLBACKS = 2;

function isArvanModelHealthy(model: string): boolean {
  return !isModelInCooldown(model) && !isModelMissingFromCachedCatalog(model);
}

function resolveArvanFallbackCandidate(
  role: AgentRole | undefined,
  currentModel: string,
  workload: ModelWorkload | undefined,
  excludedModels?: ReadonlySet<string>,
): string | undefined {
  if (isAdaptiveModelRoutingEnabled()) {
    const adaptive = selectAdaptiveArvanFallback(
      currentModel,
      workload,
      parseAdaptiveModelAllowlist().filter(hasCurrentArvanTariff),
      excludedModels,
      isArvanModelHealthy,
    );
    if (adaptive) return adaptive;
    if (!(resilientRecoveryEnabled() && isPremiumAdaptiveModelsEnabled())) {
      return undefined;
    }
  }
  const candidates = arvanFallbackCandidates(role, currentModel, excludedModels);
  return candidates.find(isArvanModelHealthy) ?? candidates[0];
}

/**
 * Runs one model call that must return JSON matching `schema`, enforcing the
 * plan's usage windows and recording token usage for cost control.
 */
export async function generateStructured<T>(options: StructuredCallOptions<T>): Promise<{ data: T; model: string }> {
  const runOverrides = parseRunOverrides(options.runOverrides);
  const disableFallback = autoFallbackDisabled() || Boolean(runOverrides?.disableAutoFallback || options.images?.length);
  const disableRetry = autoRetryDisabled() || Boolean(runOverrides?.disableAutoRetry);
  const { plan: callerPlan, isDeveloper } = await activePlan(options.userId);
  // A burst guard on top of the plan's token windows (developers are never request-throttled).
  if (!isDeveloper) {
    await enforce("ai", options.userId, 60, 3600, "درخواست هوش مصنوعی");
  }
  const key = await resolveKey(options.userId, options.provider);
  let hasWalletOrCredit = false;
  if (key.usedPlatformKey && !isDeveloper) {
    ({ hasWalletOrCredit } = await assertWithinPlan(options.userId));
    if (callerPlan.id === "free" && !hasWalletOrCredit) {
      hasWalletOrCredit = (await safeWalletBalanceToman(options.userId)) > 0;
    }
    await enforceFreeTierRateLimit({
      userId: options.userId,
      planId: callerPlan.id,
      isDeveloper,
      usedPlatformKey: key.usedPlatformKey,
      hasWalletOrCredit,
    });
    try {
      await enforceUserAndProjectSpendCaps(options.userId, options.projectId);
    } catch (error) {
      if (error instanceof HttpError) throw error;
    }
  }
  const useArvan = Boolean(key.usedPlatformKey && key.gatewayBaseUrl && arvanEnabled());
  const useLiteLLMMode = Boolean(key.usedPlatformKey && litellmEnabled());
  if (options.role) {
    const economy = !isDeveloper && key.usedPlatformKey && callerPlan.modelTier === "economy";
    const model = resolveRoleModelOverride(options.role, {
      arvanEnabled: useArvan,
      litellmEnabled: useLiteLLMMode,
      economy,
      runRoleModels: runOverrides?.roleModels,
      qualityProfile: options.qualityProfile,
      workload: options.workload,
      canUseAutomaticModel: hasCurrentArvanTariff,
    });
    if (useArvan && !model)
      throw new HttpError(503, "مدل این نقش هنوز روی سرویس هوش مصنوعی تنظیم نشده است.");
    if (useLiteLLMMode) {
      key.model = mapModelToLiteLLMTier(model ?? key.model, {
        economy,
        role: options.role,
        qualityProfile: options.qualityProfile,
      });
    } else if (model) {
      key.model = key.gatewayBaseUrl ? gatewayModel(options.provider, model) : model;
    }
  } else if (useLiteLLMMode) {
    const economy = !isDeveloper && key.usedPlatformKey && callerPlan.modelTier === "economy";
    key.model = mapModelToLiteLLMTier(key.model, {
      economy,
      qualityProfile: options.qualityProfile,
    });
  }
  const hasExplicitRunModel = Boolean(options.role && runOverrides?.roleModels?.[options.role]?.trim());
  if (useArvan && !disableFallback && !hasExplicitRunModel && !isArvanModelHealthy(key.model)) {
    const healthyCandidate = resolveArvanFallbackCandidate(options.role, key.model, options.workload);
    if (
      healthyCandidate &&
      isArvanModelHealthy(healthyCandidate) &&
      Boolean(await gatewayPrice(key.gatewayBaseUrl, "platform", healthyCandidate))
    ) {
      key.model = healthyCandidate;
    }
  }
  let effectivePrompt = options.prompt;
  let maxOutputTokens = useLiteLLMMode
    ? resolveLiteLLMMaxOutputTokens({
        requestedMaxOutputTokens: options.maxOutputTokens,
        model: key.model,
        role: options.role,
        purpose: options.purpose,
        step: options.workload?.step,
      })
    : options.maxOutputTokens;
  let truncationRetries = 0;
  let arvanRateLimitRetries = 0;
  let arvan404Fallbacks = 0;
  let transportRetries = 0;
  let gatewayErrorRetries = 0;
  let schemaRetries = 0;
  let truncationFallbackUsed = false;
  let switchedToFallback = false;
  const triedModels = new Set<string>([key.model]);
  // Bounded retries: at most one retry for output truncation and bounded retries
  // (respecting Retry-After and fallback model) for Arvan gateway 429s,
  // and one fallback attempt for a 424 upstream dependency or 404 model-unavailable failure.
  // Every attempt is separately reserved before calling the provider.
  for (;;) {
    options.signal?.throwIfAborted();
    const reservationOutputTokens = useLiteLLMMode
      ? resolveLiteLLMReservationOutputTokens(options.maxOutputTokens, maxOutputTokens)
      : maxOutputTokens;
    const reserved = tokenReservation(options.system, effectivePrompt, reservationOutputTokens, options.images);
    // Refuse platform-funded calls when model pricing or vision billing is unknown (non-developers).
    const quote = key.usedPlatformKey && !options.images?.length
      ? await gatewayPrice(key.gatewayBaseUrl, "platform", key.model)
      : key.usedPlatformKey && useLiteLLMMode
        ? litellmTariff(key.model)
        : null;
    // Public catalogue rates are estimates; apply a 2x margin for tier differences
    // while pricing input and output with their respective rates (input bytes + protocol
    // overhead at input rate, maxOutputTokens at output rate). It is not an invoice guarantee.
    const rateMargin = quote?.source === "public-reference" ? 2 : 1;
    const maxRateQuote = quote
      ? {
          ...quote,
          inputTomanPerMillion: rateMargin * quote.inputTomanPerMillion,
          outputTomanPerMillion: rateMargin * quote.outputTomanPerMillion,
        }
      : null;
    // Include a fixed allowance for protocol overhead; unknown image charges are not estimated.
    const inputTokenBound = Buffer.byteLength(options.system + effectivePrompt, "utf8") + (options.images?.length ?? 0) * 4096 + 4096;
    const maxCost = key.usedPlatformKey ? estimateToman(maxRateQuote, inputTokenBound, reservationOutputTokens) : null;
    const runHardCap = key.usedPlatformKey ? effectiveRunHardCapToman(runOverrides?.runHardCapToman) : null;
    if (key.usedPlatformKey && (!isDeveloper || runHardCap !== null) && (!maxCost || maxCost < 1))
      throw new HttpError(503, "قیمت معتبر این مدل در دسترس نیست؛ بعداً تلاش کنید یا کلید شخصی وارد کنید.");
    if (runHardCap !== null && !options.runId)
      throw new HttpError(409, "سقف هزینهٔ تجمعی فقط برای اجرای دارای شناسهٔ اجرا (runId) قابل اعمال است.");
    const moneyReservation = maxCost
      ? { projectId: options.projectId, amount: maxCost }
      : options.projectId
        ? { projectId: options.projectId, amount: 0 }
        : undefined;
    const reservationPolicy =
      runOverrides?.runHardCapToman !== undefined || runOverrides?.maxGatewayCalls !== undefined
        ? {
            runHardCapToman: runOverrides.runHardCapToman,
            maxGatewayCalls: runOverrides.maxGatewayCalls,
          }
        : undefined;
    const reservation = reservationPolicy
      ? await reserveUsage(
          options.userId,
          options.runId,
          reserved,
          key.usedPlatformKey,
          moneyReservation,
          reservationPolicy,
        )
      : await reserveUsage(
          options.userId,
          options.runId,
          reserved,
          key.usedPlatformKey,
          moneyReservation,
        );
    // On an interrupted call, retain the hold: the remote provider may have billed it.
    let result;
    let truncated: CompletionTruncatedError | undefined;
    try {
      const litellmBaseUrl = env.litellmBaseUrl() ?? (useLiteLLMMode ? key.gatewayBaseUrl : undefined);
      const useLiteLLM = Boolean(litellmBaseUrl && key.usedPlatformKey && !useArvan);
      result = await callProvider(options.provider, {
        apiKey: useLiteLLM ? (env.litellmApiKey() ?? key.apiKey) : key.apiKey,
        gatewayBaseUrl: useLiteLLM ? litellmBaseUrl : key.gatewayBaseUrl,
        gatewayKind: useLiteLLM ? "litellm" : useArvan ? "arvan" : undefined,
        projectId: options.projectId,
        model: key.model,
        system: options.system,
        prompt: effectivePrompt,
        images: options.images,
        maxOutputTokens,
        signal: options.signal,
      });
    } catch (error) {
      if (error instanceof CompletionTruncatedError) {
        result = error.completion;
        truncated = error;
      } else {
        const status =
          error instanceof Error && "status" in error
            ? Number(error.status)
            : Number(String(error).match(/AI provider error (\d{3}):/)?.[1]);
        const isTransportError =
          (error instanceof AiProviderError && error.reason === "transport_error") ||
          (error instanceof TypeError && /fetch failed/i.test(error.message));
        const preConnectTransport =
          error instanceof AiProviderError && error.reason === "transport_error" && Boolean(error.preConnect);
        if (useArvan && options.runId) await recordFinanceAttempt(reservation, {
          model: key.model, role: options.role, step: options.workload?.step,
          requestId: error instanceof AiProviderError ? error.requestId : undefined,
          httpStatus: Number.isFinite(status) ? status : undefined,
        });
        // Rejections before inference consume no generated tokens. Unknown failures keep their hold.
        const releasedBeforeInference = [400, 401, 402, 403, 404, 422, 429].includes(status) || preConnectTransport;
        if (releasedBeforeInference) {
          await releaseUsage(reservation);
        } else if (key.usedPlatformKey) {
          // Record non-sensitive correlation metadata so retained holds can be reconciled against gateway invoices.
          console.warn(
            "AI call failed with retained reservation",
            JSON.stringify({
              reservationId: reservation,
              runId: options.runId ?? null,
              projectId: options.projectId ?? null,
              role: options.role ?? null,
              purpose: options.purpose,
              gateway: key.gatewayBaseUrl ? new URL(key.gatewayBaseUrl).hostname : null,
              model: key.model,
              maxOutputTokens,
              status: Number.isFinite(status) ? status : null,
              requestId: error instanceof AiProviderError ? (error.requestId ?? null) : null,
              causeCode: error instanceof AiProviderError ? (error.causeCode ?? null) : null,
              fallbackAttempt: switchedToFallback,
            }),
          );
        }
        if (useArvan && (status === 404 || status === 424)) {
          recordModelFailure(key.model, status);
        }
        if (useArvan && isTransportError) {
          recordModelFailure(key.model, 599);
        }
        if (
          useArvan &&
          resilientRecoveryEnabled() &&
          (status === 502 || status === 503 || status === 504 || (error instanceof Error && error.name === "TimeoutError"))
        ) {
          recordModelFailure(key.model, Number.isFinite(status) ? status : 504);
        }
        if (
          useArvan &&
          !disableFallback &&
          error instanceof AiProviderError &&
          error.status === 404 &&
          arvan404Fallbacks < MAX_ARVAN_404_FALLBACKS
        ) {
          const candidate = resolveArvanFallbackCandidate(options.role, key.model, options.workload, triedModels);
          const priced = candidate && Boolean(await gatewayPrice(key.gatewayBaseUrl, "platform", candidate));
          if (priced && candidate) {
            // 404 was released before inference (zero cost); step through the ordered fallback chain.
            triedModels.add(candidate);
            arvan404Fallbacks++;
            key.model = candidate;
            switchedToFallback = true;
            continue;
          }
        }
        if (
          useArvan &&
          !disableFallback &&
          error instanceof AiProviderError &&
          error.status === 424 &&
          !switchedToFallback
        ) {
          const candidate = resolveArvanFallbackCandidate(options.role, key.model, options.workload, triedModels);
          const priced = candidate && Boolean(await gatewayPrice(key.gatewayBaseUrl, "platform", candidate));
          if (priced && candidate) {
            // A 424 may have billed upstream; retain its hold and reserve the alternate call separately.
            triedModels.add(candidate);
            key.model = candidate;
            switchedToFallback = true;
            continue;
          }
        }
        if (
          useArvan &&
          !disableRetry &&
          error instanceof AiProviderError &&
          error.status === 429 &&
          error.reason === "rate_limit" &&
          arvanRateLimitRetries < MAX_ARVAN_RATE_LIMIT_RETRIES
        ) {
          arvanRateLimitRetries++;
          const candidate =
            !switchedToFallback && !disableFallback
              ? resolveArvanFallbackCandidate(options.role, key.model, options.workload)
              : undefined;
          const fallbackQuote =
            candidate && (isDeveloper || Boolean(await gatewayPrice(key.gatewayBaseUrl, "platform", candidate)));
          const usableFallback = fallbackQuote ? candidate : undefined;
          if (error.retryAfterMs !== undefined && error.retryAfterMs > MAX_RETRY_AFTER_WAIT_MS && usableFallback) {
            key.model = usableFallback;
            switchedToFallback = true;
            continue;
          }
          const waitMs = Math.min(error.retryAfterMs ?? DEFAULT_ARVAN_RETRY_WAIT_MS, MAX_RETRY_AFTER_WAIT_MS);
          await waitForRetry(waitMs, options.signal);
          if (arvanRateLimitRetries === MAX_ARVAN_RATE_LIMIT_RETRIES && usableFallback) {
            key.model = usableFallback;
            switchedToFallback = true;
          }
          continue;
        }
        if (
          isTransportError &&
          !disableRetry &&
          !options.signal?.aborted &&
          transportRetries < MAX_TRANSPORT_RETRIES
        ) {
          transportRetries++;
          await waitForRetry(process.env.VITEST ? 0 : 1000 * transportRetries, options.signal);
          if (useArvan && !disableFallback) {
            const candidate = resolveArvanFallbackCandidate(options.role, key.model, options.workload, triedModels);
            const fallbackQuote =
              candidate && (isDeveloper || !key.usedPlatformKey || Boolean(await gatewayPrice(key.gatewayBaseUrl, "platform", candidate)));
            if (fallbackQuote && candidate) {
              triedModels.add(candidate);
              key.model = candidate;
              switchedToFallback = true;
            }
          }
          continue;
        }
        const isResilientGatewayError =
          (error instanceof AiProviderError && error.reason === "gateway_error" && [502, 503, 504].includes(error.status)) ||
          (error instanceof Error && error.name === "TimeoutError");
        if (
          resilientRecoveryEnabled() &&
          isResilientGatewayError &&
          !disableRetry &&
          !options.signal?.aborted &&
          gatewayErrorRetries < MAX_GATEWAY_ERROR_RETRIES
        ) {
          gatewayErrorRetries++;
          const waitMs = process.env.VITEST
            ? 0
            : Math.min(
                error instanceof AiProviderError && error.retryAfterMs ? error.retryAfterMs : 1500 * gatewayErrorRetries,
                MAX_RETRY_AFTER_WAIT_MS,
              );
          await waitForRetry(waitMs, options.signal);
          if (useArvan && !disableFallback) {
            const candidate = resolveArvanFallbackCandidate(options.role, key.model, options.workload, triedModels);
            const fallbackQuote =
              candidate && (isDeveloper || !key.usedPlatformKey || Boolean(await gatewayPrice(key.gatewayBaseUrl, "platform", candidate)));
            if (fallbackQuote && candidate) {
              triedModels.add(candidate);
              key.model = candidate;
              switchedToFallback = true;
            }
          }
          continue;
        }
        throw error;
      }
    }
    if (useArvan) recordModelSuccess(key.model);
    const inputTokens = Number(result.inputTokens),
      outputTokens = Number(result.outputTokens);
    // Some compatible gateways omit usage. Keep the conservative hold instead of
    // treating an unmetered response as free and allowing the quota to be bypassed.
    if (
      Number.isSafeInteger(inputTokens) &&
      Number.isSafeInteger(outputTokens) &&
      inputTokens >= 0 &&
      outputTokens >= 0 &&
      inputTokens + outputTokens > 0
    ) {
      const usedLiteLLM = Boolean(
        (env.litellmBaseUrl() ?? (useLiteLLMMode ? key.gatewayBaseUrl : undefined)) && key.usedPlatformKey && !useArvan,
      );
      // Preserve whether a tariff came from saved rates or provisional environment estimates.
      // Vision and other providers remain unknown instead of reporting a false zero.
      const tariff = (useLiteLLMMode || !options.images?.length) && (useArvan
        ? arvanResponseMatchesRequestedModel(key.model, result.model)
        : usedLiteLLM
          ? Boolean(quote)
          : result.model === key.model)
        ? quote
        : null;
      const estimatedCostToman = estimateToman(tariff, inputTokens, outputTokens);
      await settleUsage(reservation, {
        projectId: options.projectId,
        provider: usedLiteLLM ? "litellm/avalai" : useArvan ? "arvan" : options.provider,
        model: result.model,
        purpose: options.purpose,
        inputTokens,
        outputTokens,
        runId: options.runId,
        role: options.role,
        stepKey: options.workload?.step,
        requestId: usedLiteLLM ? (result.avalaiRequestId ?? result.requestId) : useArvan ? result.requestId : undefined,
        gateway: usedLiteLLM ? "litellm" : key.gatewayBaseUrl ? new URL(key.gatewayBaseUrl).hostname : undefined,
        estimatedCostToman,
        tariffSnapshot: tariff && estimatedCostToman !== null ? { ...tariff, source: tariff.source } : null,
      });
      if (
        result.cachedInputTokens ||
        result.cacheWriteTokens ||
        result.reasoningTokens ||
        (usedLiteLLM && result.avalaiRequestId)
      ) {
        await attachGatewayUsageMetrics(reservation, {
          cachedInputTokens: result.cachedInputTokens,
          cacheWriteTokens: result.cacheWriteTokens,
          thinkingTokens: result.reasoningTokens,
          providerRequestId: usedLiteLLM ? (result.avalaiRequestId ?? null) : undefined,
          gateway: usedLiteLLM ? "litellm" : undefined,
        }).catch(() => undefined);
      }
    } else if (useArvan && options.runId) {
      await recordFinanceAttempt(reservation, {
        model: key.model, role: options.role, step: options.workload?.step, requestId: result.requestId, httpStatus: 200,
      });
    }

    if (truncated) {
      if (disableRetry) throw truncated;
      const nextLimit = Math.min(maxOutputTokens * 2, 32768);
      if (truncationRetries < 1 && nextLimit > maxOutputTokens) {
        truncationRetries++;
        maxOutputTokens = nextLimit;
        continue;
      }
      if (
        resilientRecoveryEnabled() &&
        useArvan &&
        !disableFallback &&
        !truncationFallbackUsed &&
        !options.signal?.aborted
      ) {
        const candidate = resolveArvanFallbackCandidate(options.role, key.model, options.workload, triedModels);
        const priced = candidate && Boolean(await gatewayPrice(key.gatewayBaseUrl, "platform", candidate));
        if (priced && candidate) {
          truncationFallbackUsed = true;
          triedModels.add(candidate);
          key.model = candidate;
          switchedToFallback = true;
          effectivePrompt = `${options.prompt}\n\n[CONCISE JSON MODE]: Keep string values and comments concise so the entire valid JSON object completes well within the output token limit.`;
          continue;
        }
      }
      throw truncated;
    }
    let extracted: unknown;
    let extractError: unknown;
    try {
      extracted = extractJsonObject(result.text);
    } catch (error) {
      extractError = error;
    }
    const parsed = extractError ? null : options.schema.safeParse(extracted);
    if (!parsed || !parsed.success) {
      const isEmptyOutput = result.text.trim().length === 0;
      if (useArvan && resilientRecoveryEnabled() && (isEmptyOutput || Boolean(extractError))) {
        recordModelFailure(key.model, 599);
      }
      const errorDetail = extractError
        ? extractError instanceof Error
          ? extractError.message
          : String(extractError)
        : parsed!.error.issues
            .slice(0, 5)
            .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
            .join("; ");
      if (
        resilientRecoveryEnabled() &&
        !disableRetry &&
        !options.signal?.aborted &&
        schemaRetries < MAX_SCHEMA_RETRIES
      ) {
        schemaRetries++;
        effectivePrompt = `${options.prompt}\n\n[JSON REPAIR #${schemaRetries}]: Your previous output was invalid (${errorDetail.slice(0, 400)}). Return ONLY a single valid JSON object strictly matching the required schema, with no markdown fences or commentary.`;
        if ((isEmptyOutput || Boolean(extractError) || schemaRetries >= 2) && useArvan && !disableFallback) {
          const candidate = resolveArvanFallbackCandidate(options.role, key.model, options.workload, triedModels);
          const fallbackQuote =
            candidate && (isDeveloper || !key.usedPlatformKey || Boolean(await gatewayPrice(key.gatewayBaseUrl, "platform", candidate)));
          if (fallbackQuote && candidate) {
            triedModels.add(candidate);
            key.model = candidate;
            switchedToFallback = true;
          }
        }
        continue;
      }
      if (extractError) throw extractError;
      throw new HttpError(502, `خروجی مدل با ساختار مورد انتظار مطابقت نداشت (${errorDetail}). دوباره تلاش کنید.`);
    }
    return { data: parsed.data, model: result.model };
  }
}
