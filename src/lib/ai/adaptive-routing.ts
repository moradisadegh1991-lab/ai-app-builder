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

const sensitiveLogic =
  /رزرو|هم[‌ -]?زمان|موجودی|محاسب|پرداخت|سطح دسترسی|تراکنش|\b(?:bookings?|reservations?|concurren\w*|inventory|calculat\w*|payments?|permissions?|transactions?)\b/i;

function hasCapacityConstraint(features: readonly string[]): boolean {
  const text = features.join(" ");
  const enrolls = /ثبت[‌\s-]*نام|پذیرش|\b(?:enrol\w*|registration|sign[ -]?up|admission)\b/i.test(text);
  const limits = /ظرفیت|سهمیه|تعداد جا|صندلی|\b(?:capacity|seats?|spots?|quota)\b/i.test(text);
  return enrolls && limits;
}

export function assessModelWorkload(w: ModelWorkload): { tier: ModelRouteClass; reason: ModelRouteReason } {
  if (
    w.needsBackend &&
    (w.role === "backend" || (w.role === "architect" && w.step === "architecture")) &&
    (w.features.some((feature) => sensitiveLogic.test(feature)) || hasCapacityConstraint(w.features))
  ) return { tier: "complex", reason: "sensitive-server-logic" };

  if (
    w.role === "frontend" && w.step !== "frontend-foundation" &&
    w.features.some((feature) => /محاسب|شبیه[‌ -]?سازی|\b(?:calculat\w*|simulat\w*)\b/i.test(feature))
  ) return { tier: "complex", reason: "large-step" };

  if (
    w.promptBytes >= (w.role === "backend" || w.role === "debugger" ? 36_000 : 60_000) ||
    ((w.role === "backend" || w.role === "architect") && (w.writeRoutes >= 4 || w.tables >= 5 || w.entities >= 6)) ||
    (w.role === "frontend" && w.step !== "frontend-foundation" &&
      (w.screens >= 7 || w.features.length >= 16 || w.modules >= 5))
  ) return { tier: "complex", reason: "large-step" };

  return { tier: "light", reason: "small-step" };
}

export function selectAdaptiveArvanModel(
  workload: ModelWorkload,
  options: { economy: boolean; verifiedModelIds: readonly string[] },
): { model: string; tier: ModelRouteClass; reason: ModelRouteReason } | undefined {
  // Vision keeps its existing provider policy; do not infer vision availability from a model list.
  if (workload.hasImages) return undefined;
  const decision = assessModelWorkload(workload);
  const candidate = decision.tier === "complex" && !options.economy ? "GPT-5.4" : "Gemini-2.5-Flash";
  // Never guess a model ID or downgrade complex work just because the intended model is missing.
  if (!options.verifiedModelIds.includes(candidate)) return undefined;
  return { model: candidate, ...decision };
}
