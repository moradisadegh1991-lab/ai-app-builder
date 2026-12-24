import { healAndVerifyProject, type StaticVerificationResult } from "../agents/verifier";
import type { AppTemplate } from "../db/schema";
import type { DesignStyleId } from "../design-presets";
import { buildLivePreviewHtml, type LivePreviewResult } from "../preview/bundle";
import { appSpecSchema, type AppSpec } from "../spec";
import { templateLockedPaths } from "../templates";
import { isStarterKitId, STARTER_KIT_IDS, type StarterKitId } from "./ids";
import { CAFE_MENU_KIT } from "./kits/cafe-menu";
import { CLINIC_BOOKING_KIT } from "./kits/clinic-booking";
import { CORPORATE_LANDING_KIT } from "./kits/corporate-landing";
import { FIELD_INSPECTOR_KIT } from "./kits/field-inspector";
import { PHASER_PUZZLE_KIT } from "./kits/phaser-puzzle";
import { PHASER_RUNNER_KIT } from "./kits/phaser-runner";
import { PHASER_SHOOTER_KIT } from "./kits/phaser-shooter";
import { SALES_CRM_KIT } from "./kits/sales-crm";
import { TOMAN_SHOP_KIT } from "./kits/toman-shop";
import type { StarterKitDefinition } from "./types";

export { isStarterKitId, STARTER_KIT_IDS, type StarterKitId };
export { getStarterKitMeta, STARTER_KIT_CATALOG } from "./catalog";
export type { StarterKitCategory, StarterKitDefinition, StarterKitMeta } from "./types";

export const STARTER_KITS: readonly StarterKitDefinition[] = [
  TOMAN_SHOP_KIT,
  CLINIC_BOOKING_KIT,
  CAFE_MENU_KIT,
  CORPORATE_LANDING_KIT,
  SALES_CRM_KIT,
  FIELD_INSPECTOR_KIT,
  PHASER_RUNNER_KIT,
  PHASER_PUZZLE_KIT,
  PHASER_SHOOTER_KIT,
];

const KIT_MAP = new Map<StarterKitId, StarterKitDefinition>(STARTER_KITS.map((kit) => [kit.id, kit]));

export function getStarterKit(id?: string | null): StarterKitDefinition | null {
  if (!id || !isStarterKitId(id)) return null;
  return KIT_MAP.get(id) ?? null;
}

/**
 * Builds a validated AppSpec derived from a Starter Kit, applying any user-provided
 * brand name, custom idea summary, style preset, or primary color override.
 */
export function buildStarterKitSpec(
  kit: StarterKitDefinition,
  overrides: {
    appName?: string;
    customIdea?: string;
    designStyle?: DesignStyleId;
    primaryColor?: string;
    needsBackend?: boolean;
  } = {},
): AppSpec {
  const cleanName = overrides.appName?.trim();
  const cleanIdea = overrides.customIdea?.trim();
  const hasCustomIdea = Boolean(cleanIdea && cleanIdea !== kit.idea.trim());

  return appSpecSchema.parse({
    ...kit.spec,
    appName: cleanName ? cleanName.slice(0, 60) : kit.spec.appName,
    summary: hasCustomIdea ? cleanIdea!.slice(0, 2000) : kit.spec.summary,
    designStyle: overrides.designStyle ?? kit.spec.designStyle,
    primaryColor: overrides.primaryColor ?? kit.spec.primaryColor,
    needsBackend: overrides.needsBackend ?? kit.spec.needsBackend,
    starterKitId: kit.id,
  });
}

/**
 * Deterministically renders and compiles/verifies a Starter Kit through the exact same
 * `healAndVerifyProject` pipeline used for AI-generated projects (zero tokens, <100ms).
 */
export function renderStarterKitProject(
  kit: StarterKitDefinition,
  options: {
    slug: string;
    template?: Exclude<AppTemplate, "expo">;
    spec?: AppSpec;
  },
): StaticVerificationResult {
  const template = options.template ?? kit.defaultTemplate;
  const spec = options.spec ?? buildStarterKitSpec(kit);
  const lockedPaths = new Set(templateLockedPaths(template, options.slug, spec, kit.libraries));

  // If the user customized appName, reflect it smoothly in starter data strings where applicable.
  const customBrand = spec.appName.trim();
  const kitBrand = kit.spec.appName.trim();
  const aiFiles =
    customBrand && customBrand !== kitBrand
      ? kit.files.map((file) => ({
          path: file.path,
          content: file.content.replaceAll(kitBrand, customBrand),
        }))
      : kit.files.map((file) => ({ ...file }));

  return healAndVerifyProject({
    template,
    slug: options.slug,
    spec,
    aiFiles,
    libraries: [...kit.libraries],
    lockedPaths,
  });
}

const previewCache = new Map<StarterKitId, LivePreviewResult>();

/** Compiles and caches the zero-CDN live sandboxed HTML preview for a Starter Kit. */
export async function buildStarterKitPreview(kitId: StarterKitId): Promise<LivePreviewResult> {
  const cached = previewCache.get(kitId);
  if (cached) return cached;

  const kit = getStarterKit(kitId);
  if (!kit) {
    return { ok: false, warnings: [], reason: "no-files", error: "تمپلیت پیدا نشد." };
  }

  const verified = renderStarterKitProject(kit, { slug: `preview-${kit.id}` });
  if (!verified.rendered) {
    return {
      ok: false,
      warnings: [],
      reason: "compile-error",
      error: "آماده‌سازی فایل‌های تمپلیت ناموفق بود.",
    };
  }

  const result = await buildLivePreviewHtml({
    template: kit.defaultTemplate,
    slug: `preview-${kit.id}`,
    spec: kit.spec,
    files: verified.rendered.files,
  });

  if (result.ok) {
    previewCache.set(kitId, result);
  }
  return result;
}
