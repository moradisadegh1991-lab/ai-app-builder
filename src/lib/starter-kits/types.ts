import type { IconName } from "@/components/ui/Icon";
import type { AppTemplate } from "../db/schema";
import type { DesignStyleId } from "../design-presets";
import type { AppSpec } from "../spec";
import type { GeneratedFile } from "../templates/types";
import type { StarterKitId } from "./ids";

export type StarterKitCategory = "commerce" | "booking" | "business" | "mobile" | "game";

/** Lightweight metadata safe for client bundles (gallery UI). */
export interface StarterKitMeta {
  id: StarterKitId;
  title: string;
  subtitle: string;
  category: StarterKitCategory;
  badge: string;
  icon: IconName;
  kind: "website" | "app";
  defaultTemplate: Exclude<AppTemplate, "expo">;
  needsCloud: boolean;
  designStyle: DesignStyleId;
  primaryColor: string;
  highlights: [string, string, string];
  screenNames: string[];
  idea: string;
}

/** Full server-side Starter Kit definition with real verified source files. */
export interface StarterKitDefinition extends StarterKitMeta {
  spec: AppSpec;
  libraries: string[];
  files: GeneratedFile[];
}
