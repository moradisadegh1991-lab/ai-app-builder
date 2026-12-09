import { z } from "zod";
import type { AppSpec } from "./spec";
import type { architectureSchema } from "./agents/contracts";

export const DESIGN_FLOW_LIMIT = 5;

export const designFlowSchema = z.object({
  revision: z.uuid().optional(),
  screens: z.array(z.string().min(1).max(80)).min(1).max(DESIGN_FLOW_LIMIT),
  buttons: z.array(z.string().trim().min(1).max(80)).max(DESIGN_FLOW_LIMIT - 1),
}).strict();

export type DesignFlow = z.infer<typeof designFlowSchema>;

export function validateDesignFlow(flow: DesignFlow, screens: readonly { name: string }[]) {
  return flow.screens[0] === screens[0]?.name
    && flow.buttons.length === flow.screens.length - 1
    && new Set(flow.screens).size === flow.screens.length
    && flow.screens.every(name => screens.filter(screen => screen.name === name).length === 1);
}

export function designButtonLabel(screen: string, language: AppSpec["language"]) {
  return (language === "fa" ? `رفتن به ${screen}` : `Go to ${screen}`).slice(0, 80);
}

export function suggestedDesignFlow(spec: AppSpec): DesignFlow | undefined {
  const available = spec.screens.filter(screen => spec.screens.filter(other => other.name === screen.name).length === 1);
  if (!available.length || available[0] !== spec.screens[0]) return undefined;
  const screens = available.slice(0, 3).map(screen => screen.name);
  return { screens, buttons: screens.slice(1).map(screen => designButtonLabel(screen, spec.language)) };
}

export function approvedDesignJourneys(spec: AppSpec): z.infer<typeof architectureSchema>["journeys"] {
  const flow = spec.designFlow;
  if (!flow?.revision || !validateDesignFlow(flow, spec.screens)) return [];
  return [{
    name: "Approved design flow",
    steps: flow.screens.flatMap((screen, index) => {
      const expected = { action: "expectHeading" as const, name: screen };
      return index === 0 ? [expected] : [
        { action: "click" as const, role: "button" as const, name: flow.buttons[index - 1]!, exact: true },
        expected,
      ];
    }),
  }];
}
