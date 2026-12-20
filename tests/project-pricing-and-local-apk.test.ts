import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { readdirSync, readFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";
import {
  ORDERED_PROJECT_PROFILES,
  PROJECT_PRICING_PROFILES,
  estimateProjectPrice,
  inferPricingProfile,
} from "../src/lib/billing/project-pricing";
import { localApkFilePath } from "../src/lib/local-apk-builder";

const h = vi.hoisted(() => ({
  database: null as unknown,
  sessionUser: null as schema.User | null,
}));

vi.mock("../src/lib/db", async () => ({
  db: () => h.database,
  schema: await import("../src/lib/db/schema"),
}));

vi.mock("../src/lib/session", () => ({
  requireApiUser: async () => {
    if (!h.sessionUser) throw new Error("Unauthorized");
    return h.sessionUser;
  },
}));

import { POST as cloudApkRoute } from "../src/app/api/projects/[id]/cloud-apk/route";
import { GET as syncBuildRoute } from "../src/app/api/projects/[id]/build/route";
import { GET as downloadApkRoute } from "../src/app/api/projects/[id]/apk/route";

describe("Per-project pricing calculator", () => {
  it("calculates accurate Toman & USDT estimates for all 5 project profiles and 3 model tiers", () => {
    for (const profileId of ORDERED_PROJECT_PROFILES) {
      const profile = PROJECT_PRICING_PROFILES[profileId];
      const economy = estimateProjectPrice({
        profileId,
        modelTier: "economy",
        extraScreens: 0,
        includeApkBuilds: profile.kind === "app" ? 1 : 0,
        hostingCycle: "none",
      });
      const balanced = estimateProjectPrice({
        profileId,
        modelTier: "balanced",
        extraScreens: 2,
        includeApkBuilds: profile.kind === "app" ? 2 : 0,
        hostingCycle: "monthly",
      });
      const flagship = estimateProjectPrice({
        profileId,
        modelTier: "flagship",
        extraScreens: 4,
        includeApkBuilds: profile.kind === "app" ? 3 : 0,
        hostingCycle: "annual",
      });

      expect(economy.totalToman).toBeGreaterThan(0);
      expect(economy.totalUsdt).toBeGreaterThan(0);
      expect(economy.savingsPercent).toBeGreaterThanOrEqual(70);
      expect(balanced.totalToman).toBeGreaterThan(economy.totalToman);
      expect(flagship.totalToman).toBeGreaterThan(balanced.totalToman);
      expect(balanced.hostingToman).toBeGreaterThan(0);
      expect(flagship.hostingToman).toBeGreaterThan(balanced.hostingToman);
      expect(["free", "plus", "pro", "max"]).toContain(flagship.recommendedPlan);
    }
  });

  it("infers the right pricing profile from project kind and backend flag", () => {
    expect(inferPricingProfile("website", false, 60)).toBe("landing");
    expect(inferPricingProfile("website", true, 120)).toBe("business_web");
    expect(inferPricingProfile("app", false, 80)).toBe("offline_app");
    expect(inferPricingProfile("app", true, 120)).toBe("online_app");
  });
});

describe("Native in-server APK builder (zero GitHub required)", () => {
  let client: PGlite;
  let database: ReturnType<typeof drizzle<typeof schema>>;
  let owner: schema.User;
  let appProject: schema.Project;
  let apkTempDir: string;

  beforeAll(async () => {
    client = new PGlite();
    for (const file of readdirSync("drizzle")
      .filter((f) => /^\d.*\.sql$/.test(f))
      .sort()) {
      await client.exec(readFileSync(`drizzle/${file}`, "utf8"));
    }
    database = drizzle(client, { schema });
    h.database = database;
    apkTempDir = await mkdtemp(path.join(tmpdir(), "ideaapp-apk-test-"));
  }, 60000);

  afterAll(async () => {
    await client.close();
    await rm(apkTempDir, { recursive: true, force: true });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  beforeEach(async () => {
    vi.stubEnv("LOCAL_APK_BUILDER_ENABLED", "1");
    vi.stubEnv("LOCAL_APK_STORAGE_DIR", apkTempDir);
    vi.stubEnv("MANAGED_APK_GITHUB_TOKEN", "");
    await client.exec("DELETE FROM rate_limits; DELETE FROM users;");

    [owner] = await database.insert(schema.users).values({ email: "local-apk@example.com" }).returning();
    [appProject] = await database
      .insert(schema.projects)
      .values({
        userId: owner!.id,
        name: "اپلیکیشن حسابداری",
        slug: "hesab-app",
        idea: "اپلیکیشن حسابداری آفلاین",
        kind: "app",
        template: "capacitor",
        hosting: "none",
        aiProvider: "openai",
        status: "generated",
        specApprovedAt: new Date(),
      })
      .returning();

    const [gen] = await database
      .insert(schema.generationJobs)
      .values({
        projectId: appProject!.id,
        kind: "code",
        provider: "openai",
        model: "gpt-test",
        status: "succeeded",
        files: [{ path: "src/App.tsx", content: "export default function App() { return <div>سلام</div>; }\n" }],
        aiFiles: [{ path: "src/App.tsx", content: "export default function App() { return <div>سلام</div>; }\n" }],
        libraries: [],
      })
      .returning();

    await database
      .update(schema.projects)
      .set({ currentGenerationId: gen!.id })
      .where(eq(schema.projects.id, appProject!.id));

    h.sessionUser = owner!;
  });

  it("queues a local in-server APK build without any GitHub token or GitHub integration", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const req = new Request(`http://localhost/api/projects/${appProject.id}/cloud-apk`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    const res = await cloudApkRoute(req, { params: Promise.resolve({ id: appProject.id }) });
    expect(res.status).toBe(202);
    const body = (await res.json()) as { project: { build: { id: string; provider: string; status: string } } };
    expect(body.project.build.id).toBeTruthy();
    expect(body.project.build.provider).toBe("local");
    expect(body.project.build.status).toBe("queued");
    // Zero outbound GitHub HTTP calls
    expect(fetchSpy).not.toHaveBeenCalled();

    // syncBuild returns the local build directly without touching GitHub
    const syncRes = await syncBuildRoute(new Request(`http://localhost/api/projects/${appProject.id}/build`), {
      params: Promise.resolve({ id: appProject.id }),
    });
    expect(syncRes.status).toBe(200);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Mark build as completed + write fake APK bytes to disk, then download directly
    const apkBytes = Buffer.from("PK\x03\x04fake-android-apk-binary");
    await writeFile(localApkFilePath(body.project.build.id), apkBytes);
    await database
      .update(schema.buildJobs)
      .set({
        status: "completed",
        conclusion: "success",
        apkName: "hesab-app.apk",
        apkSizeBytes: apkBytes.length,
      })
      .where(eq(schema.buildJobs.id, body.project.build.id));

    const dlRes = await downloadApkRoute(new Request(`http://localhost/api/projects/${appProject.id}/apk`), {
      params: Promise.resolve({ id: appProject.id }),
    });
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get("content-type")).toBe("application/vnd.android.package-archive");
    expect(dlRes.headers.get("content-disposition")).toContain("hesab-app.apk");
    const downloaded = Buffer.from(await dlRes.arrayBuffer());
    expect(downloaded.equals(apkBytes)).toBe(true);
  });
});
