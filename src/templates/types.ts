export type PersianTemplateSlug =
  | "instagram-minishop"
  | "clinic-booking"
  | "cafe-digital-menu"
  | "lead-gen-landing"
  | "corporate-rtl";

export interface PersianStarterTemplate {
  slug: PersianTemplateSlug;
  titleFa: string;
  categoryFa: string;
  taglineFa: string;
  descriptionFa: string;
  accentColor: string;
  featuresFa: string[];
  files: Record<string, string>;
}
