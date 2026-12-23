/**
 * Shared client-safe types, categories, and PLG funnel helpers for the Public Showcase Gallery
 * and 1-Click Social Remix loop (P3-4).
 */

export const SHOWCASE_CATEGORIES = [
  { id: "all", label: "همه نمونه‌کارها" },
  { id: "commerce", label: "فروشگاه و کافه" },
  { id: "booking", label: "نوبت‌دهی و خدمات" },
  { id: "business", label: "شرکتی و CRM" },
  { id: "mobile", label: "اپ اندروید (APK)" },
  { id: "game", label: "بازی (Phaser 3)" },
  { id: "content", label: "آموزش و محتوا" },
] as const;

export type ShowcaseCategoryFilter = (typeof SHOWCASE_CATEGORIES)[number]["id"];
export type ShowcaseCategory = Exclude<ShowcaseCategoryFilter, "all">;

export const VALID_SHOWCASE_CATEGORIES = new Set<ShowcaseCategory>([
  "commerce",
  "booking",
  "business",
  "mobile",
  "game",
  "content",
]);

export function isShowcaseCategory(value: string): value is ShowcaseCategory {
  return VALID_SHOWCASE_CATEGORIES.has(value as ShowcaseCategory);
}

export interface ShowcaseItem {
  /** Unique client key (`community:<subdomain>` or `starter-kit:<id>`). */
  key: string;
  sourceType: "community" | "starter-kit";
  /** Subdomain for community items, or StarterKitId for official curated items. */
  sourceId: string;
  title: string;
  tagline: string;
  category: ShowcaseCategory;
  kind: "app" | "website";
  template: "web" | "capacitor" | "expo";
  primaryColor: string;
  designStyle: string | null;
  screens: string[];
  features: string[];
  /** Live zero-auth preview URL (`/sites/<subdomain>` or `/api/showcase/preview/<id>`). */
  previewUrl: string;
  /** External public URL when available (`https://<subdomain>.idea2app.ir`). */
  publicUrl: string | null;
  creatorLabel: string;
  viewsCount: number;
  remixCount: number;
  badge: string;
  /** Idea text used when a signed-out visitor clicks "شبیه این بساز" and signs in. */
  ideaPrompt: string;
  publishedAt: string | null;
}
