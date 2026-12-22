import { mkdtemp, readFile, rm, stat, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { prepareLocalApkWorkspace } from "../src/lib/local-apk-builder";
import { appSpecSchema } from "../src/lib/spec";
import { sanitizeAiFiles } from "../src/lib/templates";
import { CAPACITOR_BUILD_SCRIPT, capacitorFiles } from "../src/lib/templates/capacitor";
import { ANDROID_BUILD_SCRIPT_PATH, BUILD_SCRIPT_PATH } from "../src/lib/templates/common";
import { EXPO_BUILD_SCRIPT, expoFiles } from "../src/lib/templates/expo";
import type { TemplateContext } from "../src/lib/templates/vite";

const sampleCtx: TemplateContext = {
  slug: "sample-app",
  packageId: "com.idea2app.sample_app",
  spec: appSpecSchema.parse({
    appName: "اپلیکیشن نمونه",
    summary: "خلاصه نمونه",
    language: "fa",
    targetUsers: "کاربران عمومی",
    primaryColor: "#10b981",
    designStyle: "modern-vibrant",
    needsBackend: false,
    screens: [{ name: "خانه", purpose: "صفحه اصلی", elements: ["دکمه شروع"] }],
    features: ["ویژگی اول"],
    dataModel: [],
    businessModules: [],
  }),
  dependencies: {},
  scripts: {},
  androidPermissions: [],
};

describe("Local APK Builder & Android Scaffold Scripts", () => {
  it("emits ONLY executable scripts/build-android.sh (with --include=dev) in new Capacitor and Expo scaffolds", () => {
    const cap = capacitorFiles(sampleCtx);
    const capAndroid = cap.find((f) => f.path === ANDROID_BUILD_SCRIPT_PATH);
    const capCi = cap.find((f) => f.path === BUILD_SCRIPT_PATH);
    expect(capAndroid?.executable).toBe(true);
    expect(capAndroid?.content).toContain("dist-apk/app.apk");
    expect(capAndroid?.content).toContain("--include=dev");
    expect(capCi).toBeUndefined();

    const exp = expoFiles(sampleCtx, false);
    const expAndroid = exp.find((f) => f.path === ANDROID_BUILD_SCRIPT_PATH);
    const expCi = exp.find((f) => f.path === BUILD_SCRIPT_PATH);
    expect(expAndroid?.executable).toBe(true);
    expect(expAndroid?.content).toContain("dist-apk/app.apk");
    expect(expAndroid?.content).toContain("--include=dev");
    expect(expCi).toBeUndefined();

    // AI files cannot overwrite scripts/build-android.sh
    const locked = new Set(cap.map((f) => f.path));
    const sanitized = sanitizeAiFiles(
      "capacitor",
      [
        { path: "src/App.tsx", content: "export default function App() { return null; }" },
        { path: ANDROID_BUILD_SCRIPT_PATH, content: "#!/bin/bash\necho hacked" },
      ],
      false,
      locked,
    );
    expect(sanitized.files.some((f) => f.path === ANDROID_BUILD_SCRIPT_PATH)).toBe(false);
  });

  it("aliases scripts/ci-build.sh to executable scripts/build-android.sh for legacy snapshots", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "ideaapp-apk-test-"));
    try {
      await writeFile(path.join(dir, "package.json"), '{"name":"legacy"}', "utf8");
      await writeFile(path.join(dir, "capacitor.config.json"), '{"appId":"com.test.app"}', "utf8");
      await mkdir(path.join(dir, "scripts"), { recursive: true });
      await writeFile(path.join(dir, "scripts", "ci-build.sh"), "#!/usr/bin/env bash\necho legacy-ci\n", "utf8");

      const res = await prepareLocalApkWorkspace(dir, "capacitor");
      expect(res.ok).toBe(true);
      expect(res.scriptSource).toBe("ci-build-alias");

      const scriptPath = path.join(dir, ANDROID_BUILD_SCRIPT_PATH);
      const content = await readFile(scriptPath, "utf8");
      expect(content).toContain("echo legacy-ci");
      const st = await stat(scriptPath);
      expect((st.mode & 0o111) !== 0).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("injects canonical platform build script when neither build-android.sh nor ci-build.sh exists", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "ideaapp-apk-inject-"));
    try {
      await writeFile(path.join(dir, "package.json"), '{"name":"old-cap"}', "utf8");
      await writeFile(path.join(dir, "capacitor.config.json"), '{"appId":"com.test.app"}', "utf8");

      const res = await prepareLocalApkWorkspace(dir, "capacitor");
      expect(res.ok).toBe(true);
      expect(res.scriptSource).toBe("platform-injected");

      const content = await readFile(path.join(dir, ANDROID_BUILD_SCRIPT_PATH), "utf8");
      expect(content).toBe(CAPACITOR_BUILD_SCRIPT);

      // Also verify Expo injection
      const expoDir = await mkdtemp(path.join(os.tmpdir(), "ideaapp-apk-expo-"));
      try {
        await writeFile(path.join(expoDir, "package.json"), '{"name":"old-expo"}', "utf8");
        await writeFile(path.join(expoDir, "app.json"), '{"expo":{"name":"x"}}', "utf8");
        const expoRes = await prepareLocalApkWorkspace(expoDir, "expo");
        expect(expoRes.ok).toBe(true);
        expect(expoRes.scriptSource).toBe("platform-injected");
        expect(await readFile(path.join(expoDir, ANDROID_BUILD_SCRIPT_PATH), "utf8")).toBe(EXPO_BUILD_SCRIPT);
      } finally {
        await rm(expoDir, { recursive: true, force: true });
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("reports exact missing file error when package.json or capacitor.config.json is missing", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "ideaapp-apk-missing-"));
    try {
      const noPkg = await prepareLocalApkWorkspace(dir, "capacitor");
      expect(noPkg.ok).toBe(false);
      expect(noPkg.error).toContain("package.json");

      await writeFile(path.join(dir, "package.json"), '{"name":"x"}', "utf8");
      const noCap = await prepareLocalApkWorkspace(dir, "capacitor");
      expect(noCap.ok).toBe(false);
      expect(noCap.error).toContain("capacitor.config.json");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
