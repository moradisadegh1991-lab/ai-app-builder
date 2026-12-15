import { describe, expect, it } from "vitest";
import {
  buildStudioCheckpoints,
  CAPABILITY_CHIPS,
  composeIdeaWithCapabilities,
  getCapabilityChipsForProduct,
  LUCKY_IDEAS,
  pickLuckyIdea,
} from "@/lib/studio-prompt";

describe("Google AI Studio–inspired prompt & workspace helpers", () => {
  it("filters capability chips cleanly by product type", () => {
    const webChips = getCapabilityChipsForProduct("website");
    const appChips = getCapabilityChipsForProduct("app");

    expect(webChips.some((c) => c.id === "cart-checkout")).toBe(true);
    expect(webChips.some((c) => c.id === "offline-ready")).toBe(false);
    expect(appChips.some((c) => c.id === "offline-ready")).toBe(true);
    expect(appChips.some((c) => c.id === "dark-light")).toBe(true);
  });

  it("composes selected capability chips into the idea without duplicating existing snippets", () => {
    const base = "یک فروشگاه قهوه تخصصی با قیمت تومانی";
    const first = composeIdeaWithCapabilities(base, ["cart-checkout", "dark-light", "cart-checkout"], "fa");
    expect(first).toContain("امکانات کلیدی انتخاب‌شده:");
    expect(first).toContain("سبد خرید کشویی");
    expect(first).toContain("حالت تاریک");

    // Calling again with already-present snippets should be idempotent.
    const second = composeIdeaWithCapabilities(first, ["cart-checkout", "dark-light"], "fa");
    expect(second).toBe(first);

    // Supports English and Arabic labels too.
    const en = composeIdeaWithCapabilities("A clinic booking portal", ["booking-calendar"], "en");
    expect(en).toContain("Selected key capabilities:");
    expect(en).toContain("interactive date & time-slot booking");
  });

  it("picks a non-repeating 'I'm Feeling Lucky' idea for each product type and language", () => {
    for (const productType of ["website", "webapp", "app"] as const) {
      const first = pickLuckyIdea(productType, "fa", "", 0);
      expect(first.productType).toBe(productType);
      expect(first.idea.fa.length).toBeGreaterThan(40);
      expect(first.suggestedChips.length).toBeGreaterThan(0);

      const second = pickLuckyIdea(productType, "fa", first.idea.fa, 0);
      expect(second.id).not.toBe(first.id);
    }

    // Verify all entries have trilingual titles and ideas.
    for (const entry of LUCKY_IDEAS) {
      expect(entry.title.fa.trim().length).toBeGreaterThan(0);
      expect(entry.title.ar.trim().length).toBeGreaterThan(0);
      expect(entry.title.en.trim().length).toBeGreaterThan(0);
      expect(entry.idea.fa.trim().length).toBeGreaterThan(20);
      expect(entry.idea.ar.trim().length).toBeGreaterThan(20);
      expect(entry.idea.en.trim().length).toBeGreaterThan(20);
    }

    expect(CAPABILITY_CHIPS.every((c) => c.label.fa && c.label.ar && c.label.en)).toBe(true);
  });

  it("builds chronological Studio checkpoints from newest-first project generations", () => {
    const checkpoints = buildStudioCheckpoints({
      generations: [
        {
          id: "gen-2",
          kind: "edit",
          provider: "arvan",
          model: "gpt-4o",
          notes: "افزودن حالت تاریک",
          fileCount: 14,
          createdAt: "2026-12-15T12:05:00.000Z",
          isCurrent: true,
        },
        {
          id: "gen-1",
          kind: "code",
          provider: "arvan",
          model: "gpt-4o",
          notes: "ساخت نسخه اول",
          fileCount: 12,
          createdAt: "2026-12-15T12:00:00.000Z",
          isCurrent: false,
        },
      ],
    });

    expect(checkpoints).toHaveLength(2);
    expect(checkpoints[0]).toMatchObject({
      id: "gen-1",
      versionNumber: 1,
      kind: "code",
      summary: "ساخت نسخه اول",
      isCurrent: false,
    });
    expect(checkpoints[1]).toMatchObject({
      id: "gen-2",
      versionNumber: 2,
      kind: "edit",
      summary: "افزودن حالت تاریک",
      isCurrent: true,
    });
  });
});
