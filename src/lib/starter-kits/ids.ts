export const STARTER_KIT_IDS = [
  "toman-shop",
  "clinic-booking",
  "cafe-menu",
  "corporate-landing",
  "sales-crm",
  "field-inspector",
  "phaser-runner",
  "phaser-puzzle",
  "phaser-shooter",
] as const;

export type StarterKitId = (typeof STARTER_KIT_IDS)[number];

const KIT_ID_SET = new Set<string>(STARTER_KIT_IDS);

export function isStarterKitId(value: unknown): value is StarterKitId {
  return typeof value === "string" && KIT_ID_SET.has(value);
}
