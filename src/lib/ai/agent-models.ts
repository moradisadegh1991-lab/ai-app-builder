import {
  isAdaptiveModelRoutingEnabled,
  isPremiumAdaptiveModelsEnabled,
  parseAdaptiveModelAllowlist,
  selectAdaptiveArvanModel,
  type ModelWorkload,
} from "./adaptive-routing";
import { resolveQualityProfileModel, type BuildQualityProfileId } from "./build-advisor";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { AGENT_LABELS, AGENT_MODEL_ID_REGEX, AGENT_ROLES, type AgentRole } from "@/lib/agents/contracts";
import { HttpError } from "@/lib/http";
import { arvanDefaultModels, arvanReference, estimateReferencePrice } from "./arvan-reference";

const MODEL_ID_REGEX = AGENT_MODEL_ID_REGEX;

export const agentModelOverridesSchema = z.object({
  overrides: z.partialRecord(
    z.enum(AGENT_ROLES),
    z.string().trim().regex(MODEL_ID_REGEX, "شناسه مدل نامعتبر است.").nullable(),
  ),
});

export type AgentModelOverrides = Partial<Record<AgentRole, string>>;

const DATA_DIR = path.join(process.cwd(), ".data");
const OVERRIDES_FILE = path.join(DATA_DIR, "agent-models.json");

let memoryCache: AgentModelOverrides | null = null;

function readOverridesFromDisk(): AgentModelOverrides {
  if (memoryCache) return memoryCache;
  try {
    if (!existsSync(OVERRIDES_FILE)) {
      memoryCache = {};
      return memoryCache;
    }
    const raw = JSON.parse(readFileSync(OVERRIDES_FILE, "utf8")) as unknown;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      memoryCache = {};
      return memoryCache;
    }
    const clean: AgentModelOverrides = {};
    for (const role of AGENT_ROLES) {
      const val = (raw as Record<string, unknown>)[role];
      if (typeof val === "string" && MODEL_ID_REGEX.test(val.trim())) {
        clean[role] = val.trim();
      }
    }
    memoryCache = clean;
    return memoryCache;
  } catch {
    memoryCache = {};
    return memoryCache;
  }
}

export function clearAgentModelCache() {
  memoryCache = null;
}

export function getAgentModelOverrides(): AgentModelOverrides {
  return { ...readOverridesFromDisk() };
}

export function saveAgentModelOverrides(input: Partial<Record<AgentRole, string | null>>): AgentModelOverrides {
  const parsed = agentModelOverridesSchema.parse({ overrides: input });
  const current = readOverridesFromDisk();
  const next: AgentModelOverrides = { ...current };

  for (const role of AGENT_ROLES) {
    if (role in parsed.overrides) {
      const val = parsed.overrides[role];
      if (!val) delete next[role];
      else next[role] = val.trim();
    }
  }

  memoryCache = next;
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(OVERRIDES_FILE, JSON.stringify(next, null, 2), "utf8");
  } catch {
    // In read-only serverless environments, keep in-memory override without crashing.
  }
  return { ...next };
}

/**
 * Resolves the configured model for a specific agent role, prioritizing:
 * 1) Per-run model override (strictly scoped to one workflow run)
 * 2) Saved Developer/Admin global override
 * 3) Environment variable (ARVAN_AGENT_<ROLE>_... or AGENT_<ROLE>_...)
 * 4) Opt-in adaptive Arvan recommendation for the current workload
 * 5) Default Arvan role model (when Arvan gateway is enabled)
 */
export function resolveRoleModelOverride(
  role: AgentRole,
  opts: {
    arvanEnabled: boolean;
    litellmEnabled?: boolean;
    economy: boolean;
    runRoleModels?: Partial<Record<AgentRole, string>>;
    qualityProfile?: BuildQualityProfileId;
    workload?: ModelWorkload;
    canUseAutomaticModel?: (model: string) => boolean;
  },
): string | undefined {
  const perRun = opts.runRoleModels?.[role]?.trim();
  if (perRun) {
    if (!MODEL_ID_REGEX.test(perRun)) {
      throw new HttpError(400, "شناسه مدل اختصاصی این اجرا نامعتبر است.");
    }
    return perRun;
  }
  const saved = readOverridesFromDisk()[role];
  if (saved) return saved;
  const suffix = opts.economy ? "ECONOMY_MODEL" : "MODEL";
  if (opts.litellmEnabled) {
    const configured = process.env[`LITELLM_AGENT_${role.toUpperCase()}_${suffix}`] ??
      process.env[`AGENT_${role.toUpperCase()}_${suffix}`];
    if (configured) return configured;
    if (opts.qualityProfile === "flagship") return "tier-premium";
    if (opts.economy || opts.qualityProfile === "economy") return "tier-fast";
    return "tier-standard";
  }
  if (opts.arvanEnabled) {
    const adaptive = isAdaptiveModelRoutingEnabled();
    // Commercial tier affects only existing admin env overrides. Automatic routing
    // consumes the same verified catalogue and workload signals for every plan.
    const configured = process.env[`ARVAN_AGENT_${role.toUpperCase()}_${suffix}`] ??
      (adaptive ? process.env[`ARVAN_AGENT_${role.toUpperCase()}_MODEL`] : undefined);
    if (configured !== undefined) return configured;
    if (adaptive) {
      const verifiedModelIds = parseAdaptiveModelAllowlist().filter(id => opts.canUseAutomaticModel?.(id) ?? true);
      if (opts.qualityProfile && !opts.workload?.hasImages) {
        const model = resolveQualityProfileModel(opts.qualityProfile, role, opts.workload?.step);
        if (verifiedModelIds.includes(model)) return model;
      }
      if (opts.workload?.role === role) {
        const choice = selectAdaptiveArvanModel(opts.workload, { verifiedModelIds });
        if (choice) return choice.model;
      }
    }
    if (isPremiumAdaptiveModelsEnabled()) {
      return opts.workload?.hasImages ? "Gemini-3.1-Pro-Preview" : "Claude-Sonnet-4.6";
    }
    return opts.workload?.hasImages ? "Gemini-2.5-Flash" : arvanDefaultModels[role];
  }
  return process.env[`AGENT_${role.toUpperCase()}_${suffix}`];
}

export const LITELLM_REASONING_MIN_OUTPUT_TOKENS = 16_384;
export const LITELLM_CODEGEN_OUTPUT_TOKENS = 24_576;
export const LITELLM_MAX_OUTPUT_TOKENS = 32_768;

/**
 * Returns the recommended minimum `maxOutputTokens` for LiteLLM agent roles so DeepSeek
 * reasoning models (`tier-fast`, `tier-standard`) have enough budget for both `reasoning_content`
 * and complete structured JSON/code output without hitting `CompletionTruncatedError`.
 */
export function recommendedLiteLLMMaxOutputTokens(
  role: AgentRole | undefined,
  opts?: { purpose?: string; step?: string },
): number {
  const isCodeGen =
    role === "frontend" ||
    role === "backend" ||
    role === "debugger" ||
    opts?.purpose === "code" ||
    opts?.purpose === "fix" ||
    opts?.purpose === "edit" ||
    Boolean(opts?.step && /(frontend|backend|code|fix|edit)/i.test(opts.step));
  return isCodeGen ? LITELLM_CODEGEN_OUTPUT_TOKENS : LITELLM_REASONING_MIN_OUTPUT_TOKENS;
}

function lookupCatalogEstimate(modelId: string): number | null {
  // Try exact match or hyphen-to-space normalized match against Arvan reference catalog.
  const exact = estimateReferencePrice(modelId, 10_000, 3_000);
  if (exact !== null) return exact;
  const spaced = modelId.replace(/-/g, " ");
  return estimateReferencePrice(spaced, 10_000, 3_000);
}

export interface AgentModelConfigItem {
  role: AgentRole;
  label: string;
  activeModel: string;
  defaultArvanModel: string;
  overrideModel: string | null;
  source: "override" | "env" | "default";
  estimatedStepCostToman: number | null;
}

export interface AgentModelsPayload {
  arvanEnabled: boolean;
  retrievedAt: string;
  arvanSourceUrl: string;
  roles: AgentModelConfigItem[];
  catalog: typeof arvanReference.models;
}

export function listAgentModelConfigs(): AgentModelsPayload {
  const arvanEnabled = process.env.AI_GATEWAY_KIND === "arvan";
  const overrides = readOverridesFromDisk();

  const roles: AgentModelConfigItem[] = AGENT_ROLES.map((role) => {
    const overrideModel = overrides[role] ?? null;
    const envModel = arvanEnabled
      ? process.env[`ARVAN_AGENT_${role.toUpperCase()}_MODEL`]
      : process.env[`AGENT_${role.toUpperCase()}_MODEL`];
    const defaultArvanModel = arvanDefaultModels[role];

    const activeModel = overrideModel ?? envModel ?? defaultArvanModel;
    const source: AgentModelConfigItem["source"] = overrideModel
      ? "override"
      : envModel
        ? "env"
        : "default";

    return {
      role,
      label: AGENT_LABELS[role],
      activeModel,
      defaultArvanModel,
      overrideModel,
      source,
      estimatedStepCostToman: lookupCatalogEstimate(activeModel),
    };
  });

  return {
    arvanEnabled,
    retrievedAt: arvanReference.retrievedAt,
    arvanSourceUrl: arvanReference.source,
    roles,
    catalog: arvanReference.models,
  };
}
