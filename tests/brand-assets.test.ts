import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { healAndVerifyProject } from "@/lib/agents/verifier";
import {
  buildAndroidAdaptiveForegroundXml,
  detectBrandMotif,
  generateBrandAssets,
  svgToDataUri,
} from "@/lib/brand-assets";
import { appSpecSchema } from "@/lib/spec";
import { renderProject, templateLockedPaths } from "@/lib/templates";

describe("Brand & App Assets Generator (P2-4)", () => {
  it("detects domain-appropriate visual motifs across Persian/English ideas and Starter Kits", () => {
    expect(
      detectBrandMotif({
        appName: "فروشگاه قهوه باران",
        summary: "فروشگاه آنلاین دانه قهوه با سبد خرید تومانی",
        features: ["سبد خرید"],
      }).id,
    ).toBe("commerce");

    expect(
      detectBrandMotif({
        appName: "کلینیک لبخند",
        summary: "رزرو نوبت دندانپزشکی",
        features: ["نوبت‌دهی"],
      }).id,
    ).toBe("clinic");

    expect(
      detectBrandMotif({
        appName: "کافه دارچین",
        summary: "منوی دیجیتال نوشیدنی و غذا",
        features: ["منوی QR"],
      }).id,
    ).toBe("food");

    expect(
      detectBrandMotif({
        appName: "CRM هوشمند",
        summary: "مدیریت سرنخ‌های فروش و فاکتور",
        features: ["قیف فروش"],
      }).id,
    ).toBe("crm");

    expect(
      detectBrandMotif({
        appName: "اپ نامشخص",
        summary: "تست استارترکیت",
        features: ["تست"],
        starterKitId: "field-inspector",
      }).id,
    ).toBe("field");
  });

  it("generates XSS-safe SVG icon, adaptive foreground, splash, and cover tailored to brand colors", () => {
    const spec = appSpecSchema.parse({
      appName: 'کافه <script>alert(1)</script> "آفتاب"',
      summary: "منوی دیجیتال گرم و صمیمی با سفارش سریع روی میز.",
      language: "fa",
      primaryColor: "#c2410c",
      designStyle: "warm-friendly",
      screens: [{ name: "منو", purpose: "نمایش منو", elements: [] }],
      features: ["منوی دیجیتال"],
    });

    const assets = generateBrandAssets(spec);
    expect(assets.motif.id).toBe("food");
    expect(assets.primaryColor).toBe("#c2410c");
    expect(assets.iconSvg).toContain("<svg");
    expect(assets.iconSvg).toContain("#c2410c");
    expect(assets.iconSvg).not.toContain("<script>");
    expect(assets.coverSvg).not.toContain("<script>");
    expect(assets.splashSvg).toContain("viewBox=\"0 0 1080 1920\"");
    expect(assets.coverSvg).toContain("viewBox=\"0 0 1200 630\"");
    expect(svgToDataUri(assets.iconSvg).startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);

    const xml = buildAndroidAdaptiveForegroundXml(assets.motif);
    expect(xml).toContain('android:viewportWidth="108"');
    expect(xml).toContain("<path");
  });

  it("wires real Web/PWA brand assets and executes Capacitor Android Adaptive Icon injector cleanly", () => {
    const spec = appSpecSchema.parse({
      appName: "بازرسی میدانی سپهر",
      summary: "اپلیکیشن چک‌لیست بازرسی روزانه تیم فنی.",
      language: "fa",
      primaryColor: "#087a63",
      designStyle: "minimal-clean",
      screens: [{ name: "چک‌لیست", purpose: "ثبت گزارش", elements: [] }],
      features: ["چک‌لیست آفلاین"],
      businessModules: ["seo-pack"],
    });

    const appTsx = `export default function App() { return <main className="p-4"><h1>بازرسی میدانی سپهر</h1></main>; }`;
    const locked = new Set(templateLockedPaths("capacitor", "sepehr-field", spec, []));
    const verified = healAndVerifyProject({
      template: "capacitor",
      slug: "sepehr-field",
      spec,
      aiFiles: [{ path: "src/App.tsx", content: appTsx }],
      libraries: [],
      lockedPaths: locked,
    });

    expect(verified.verification.status, verified.verification.log).toBe("passed");
    const files = verified.rendered!.files;
    const byPath = new Map(files.map((f) => [f.path, f.content]));

    expect(byPath.has("public/brand/icon.svg")).toBe(true);
    expect(byPath.has("public/brand/splash.svg")).toBe(true);
    expect(byPath.has("public/brand/cover.svg")).toBe(true);
    expect(byPath.has("public/site.webmanifest")).toBe(true);
    expect(byPath.get("index.html")).toContain('href="/brand/icon.svg"');
    expect(byPath.get("index.html")).toContain('href="/site.webmanifest"');
    expect(byPath.get("index.html")).toContain("/brand/cover.svg");
    expect(byPath.get("scripts/ci-build.sh")).toContain("node scripts/apply-android-assets.mjs");

    // Actually execute the generated Capacitor Android assets script in an isolated temp workspace
    const dir = mkdtempSync(path.join(tmpdir(), "idea2app-cap-assets-"));
    try {
      const scriptPath = path.join(dir, "apply-android-assets.mjs");
      writeFileSync(scriptPath, byPath.get("scripts/apply-android-assets.mjs")!, "utf8");
      execFileSync(process.execPath, [scriptPath], { cwd: dir });

      const fgXml = readFileSync(path.join(dir, "android/app/src/main/res/drawable/ic_launcher_foreground.xml"), "utf8");
      const adaptiveXml = readFileSync(path.join(dir, "android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml"), "utf8");
      const splashXml = readFileSync(path.join(dir, "android/app/src/main/res/drawable/splash.xml"), "utf8");
      const colorsXml = readFileSync(path.join(dir, "android/app/src/main/res/values/ic_launcher_background.xml"), "utf8");

      expect(fgXml).toContain("<vector");
      expect(adaptiveXml).toContain("<adaptive-icon");
      expect(splashXml).toContain("<layer-list");
      expect(colorsXml).toContain("#087a63");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("configures Expo app.json adaptiveIcon/splash and generates valid binary PNGs via zero-dependency script", () => {
    const spec = appSpecSchema.parse({
      appName: "فروشگاه همراه نگین",
      summary: "اپلیکیشن فروشگاهی اندروید با طراحی مدرن.",
      language: "fa",
      primaryColor: "#4f46e5",
      designStyle: "modern-vibrant",
      screens: [{ name: "خانه", purpose: "ویترین", elements: [] }],
      features: ["خرید محصول"],
    });

    const rendered = renderProject({
      template: "expo",
      slug: "negin-mobile",
      spec,
      aiFiles: [{ path: "App.tsx", content: `import { Text } from "react-native"; export default function App() { return <Text>سلام</Text>; }` }],
      requestedLibraries: [],
    });

    const byPath = new Map(rendered.files.map((f) => [f.path, f.content]));
    const appJson = JSON.parse(byPath.get("app.json")!) as {
      expo: {
        icon: string;
        splash: { image: string; backgroundColor: string };
        android: { adaptiveIcon: { foregroundImage: string; backgroundColor: string } };
      };
    };

    expect(appJson.expo.icon).toBe("./assets/icon.png");
    expect(appJson.expo.splash.image).toBe("./assets/splash-icon.png");
    expect(appJson.expo.splash.backgroundColor).toBe("#4f46e5");
    expect(appJson.expo.android.adaptiveIcon.foregroundImage).toBe("./assets/adaptive-icon.png");
    expect(appJson.expo.android.adaptiveIcon.backgroundColor).toBe("#4f46e5");
    expect(byPath.get("scripts/ci-build.sh")).toContain("node scripts/generate-expo-assets.mjs");

    // Actually execute the generated zero-dependency Expo PNG generator script
    const dir = mkdtempSync(path.join(tmpdir(), "idea2app-expo-assets-"));
    try {
      const scriptPath = path.join(dir, "generate-expo-assets.mjs");
      writeFileSync(scriptPath, byPath.get("scripts/generate-expo-assets.mjs")!, "utf8");
      execFileSync(process.execPath, [scriptPath], { cwd: dir });

      const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      for (const rel of ["assets/icon.png", "assets/adaptive-icon.png", "assets/splash-icon.png"]) {
        const buf = readFileSync(path.join(dir, rel));
        expect(buf.subarray(0, 8).equals(pngMagic), `${rel} must be a valid PNG`).toBe(true);
        expect(buf.length).toBeGreaterThan(500);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
