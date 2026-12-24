import { describe, expect, it } from "vitest";
import { ROLE_PROMPTS } from "../src/lib/agents/prompts";
import { ALLOWED_LIBRARIES } from "../src/lib/templates/libraries";
import {
  buildStarterKitPreview,
  getStarterKit,
  renderStarterKitProject,
} from "../src/lib/starter-kits";

describe("Phase 2: Dedicated Phaser 3 Game Studio (Beta)", () => {
  it("allowlists phaser@^3.88.2 for both web and capacitor APK targets", () => {
    expect(ALLOWED_LIBRARIES.web.phaser).toBe("^3.88.2");
    expect(ALLOWED_LIBRARIES.capacitor.phaser).toBe("^3.88.2");
  });

  it("compiles and verifies phaser-runner (Desert Runner) with real Phaser 3 dependency and playable preview", async () => {
    const kit = getStarterKit("phaser-runner");
    expect(kit).not.toBeNull();
    expect(kit!.category).toBe("game");

    const rendered = renderStarterKitProject(kit!, {
      slug: "desert-runner-test",
      template: "capacitor",
    });
    expect(rendered.verification.status).toBe("passed");
    expect(rendered.rendered).not.toBeNull();

    const pkgFile = rendered.rendered!.files.find((f) => f.path === "package.json");
    expect(pkgFile?.content).toContain('"phaser"');

    const preview = await buildStarterKitPreview("phaser-runner");
    expect(preview.ok).toBe(true);
    expect(preview.html?.toLowerCase()).toContain("<!doctype html>");
  }, 30_000);

  it("compiles and verifies phaser-puzzle (Gem Match) with real Phaser 3 dependency and playable preview", async () => {
    const kit = getStarterKit("phaser-puzzle");
    expect(kit).not.toBeNull();
    expect(kit!.category).toBe("game");

    const rendered = renderStarterKitProject(kit!, {
      slug: "gem-match-test",
      template: "capacitor",
    });
    expect(rendered.verification.status).toBe("passed");
    expect(rendered.rendered).not.toBeNull();

    const pkgFile = rendered.rendered!.files.find((f) => f.path === "package.json");
    expect(pkgFile?.content).toContain('"phaser"');

    const preview = await buildStarterKitPreview("phaser-puzzle");
    expect(preview.ok).toBe(true);
    expect(preview.html?.toLowerCase()).toContain("<!doctype html>");
  }, 30_000);

  it("compiles and verifies phaser-shooter (Space Shooter) with real Phaser 3 dependency and playable preview", async () => {
    const kit = getStarterKit("phaser-shooter");
    expect(kit).not.toBeNull();
    expect(kit!.category).toBe("game");

    const rendered = renderStarterKitProject(kit!, {
      slug: "space-shooter-test",
      template: "capacitor",
    });
    expect(rendered.verification.status).toBe("passed");
    expect(rendered.rendered).not.toBeNull();

    const pkgFile = rendered.rendered!.files.find((f) => f.path === "package.json");
    expect(pkgFile?.content).toContain('"phaser"');

    const preview = await buildStarterKitPreview("phaser-shooter");
    expect(preview.ok).toBe(true);
    expect(preview.html?.toLowerCase()).toContain("<!doctype html>");
  }, 30_000);

  it("includes static Phaser 3 Game Studio architecture rules in frontend agent system prompt", () => {
    expect(ROLE_PROMPTS.frontend).toContain("Phaser 3 Game Studio");
    expect(ROLE_PROMPTS.frontend).toContain("Phaser.Scale.FIT");
    expect(ROLE_PROMPTS.frontend).toContain("game.destroy(true)");
  });
});
