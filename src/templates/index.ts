import { CAFE_DIGITAL_MENU_TEMPLATE } from "./cafe-digital-menu";
import { CLINIC_BOOKING_TEMPLATE } from "./clinic-booking";
import { CORPORATE_RTL_TEMPLATE } from "./corporate-rtl";
import { INSTAGRAM_MINISHOP_TEMPLATE } from "./instagram-minishop";
import { LEAD_GEN_LANDING_TEMPLATE } from "./lead-gen-landing";
import type { PersianStarterTemplate, PersianTemplateSlug } from "./types";

export * from "./types";

export const PERSIAN_STARTER_TEMPLATES: readonly PersianStarterTemplate[] = Object.freeze([
  INSTAGRAM_MINISHOP_TEMPLATE,
  CLINIC_BOOKING_TEMPLATE,
  CAFE_DIGITAL_MENU_TEMPLATE,
  LEAD_GEN_LANDING_TEMPLATE,
  CORPORATE_RTL_TEMPLATE,
]);

const TEMPLATE_BY_SLUG: Readonly<Record<PersianTemplateSlug, PersianStarterTemplate>> = Object.freeze({
  "instagram-minishop": INSTAGRAM_MINISHOP_TEMPLATE,
  "clinic-booking": CLINIC_BOOKING_TEMPLATE,
  "cafe-digital-menu": CAFE_DIGITAL_MENU_TEMPLATE,
  "lead-gen-landing": LEAD_GEN_LANDING_TEMPLATE,
  "corporate-rtl": CORPORATE_RTL_TEMPLATE,
});

export function listPersianStarterTemplates(): readonly PersianStarterTemplate[] {
  return PERSIAN_STARTER_TEMPLATES;
}

export function getPersianStarterTemplate(slug: string): PersianStarterTemplate | null {
  const normalized = slug.trim().toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(TEMPLATE_BY_SLUG, normalized)) {
    return null;
  }
  return TEMPLATE_BY_SLUG[normalized as PersianTemplateSlug];
}
