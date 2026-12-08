import {
  isAdaptiveModelRoutingEnabled,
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
    economy: boolean;
    runRoleModels?: Partial<Record<AgentRole, string>>;
    qualityProfile?: BuildQualityProfileId;
    workload?: ModelWorkload;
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
  if (opts.arvanEnabled) {
    const adaptive = isAdaptiveModelRoutingEnabled();
    const configured =
      process.env[`ARVAN_AGENT_${role.toUpperCase()}_${suffix}`] ??
      (adaptive || opts.qualityProfile ? process.env[`ARVAN_AGENT_${role.toUpperCase()}_MODEL`] : undefined);
    if (configured !== undefined) return configured;
    if (opts.qualityProfile) {
      const allowGptFlagship = /^(1|true)$/i.test(process.env.AI_ADVISOR_ALLOW_GPT_FLAGSHIP?.trim() ?? "");
      const model = resolveQualityProfileModel(opts.qualityProfile, role, opts.workload?.step, { allowGptFlagship });
      console.info("Build quality profile model selected", {
        step: opts.workload?.step ?? role,
        role,
        qualityProfile: opts.qualityProfile,
        model,
      });
      return model;
    }
    if (opts.workload?.role === role && adaptive) {
      const verifiedModelIds = parseAdaptiveModelAllowlist();
      const choice = selectAdaptiveArvanModel(opts.workload, { verifiedModelIds });
      if (choice) {
        console.info("Adaptive model selected", { step: opts.workload.step, ...choice });
        return choice.model;
      }
    }
    return arvanDefaultModels[role];
  }
  return process.env[`AGENT_${role.toUpperCase()}_${suffix}`];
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
