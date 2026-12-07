import type { AppTemplate } from "./db/schema";
import { resolveDesignTokens } from "./design-presets";
import type { AppSpec } from "./spec";
import type { GeneratedFile } from "./templates/types";

export type BrandMotifId =
  | "commerce"
  | "clinic"
  | "food"
  | "crm"
  | "field"
  | "education"
  | "corporate"
  | "general";

export interface BrandMotif {
  id: BrandMotifId;
  label: string;
  /** Clean 24x24 viewBox SVG inner geometry (rendered centered inside app icon, splash, and cover). */
  svgPaths: string;
  /** Android VectorDrawable pathData entries scaled into a 24x24 grid (centered inside 108dp adaptive icon). */
  androidVectorPaths: { pathData: string; fill?: boolean; stroke?: boolean }[];
}

export interface GeneratedBrandAssets {
  motif: BrandMotif;
  primaryColor: string;
  accentColor: string;
  surfaceColor: string;
  iconSvg: string;
  adaptiveForegroundSvg: string;
  splashSvg: string;
  coverSvg: string;
}

const MOTIFS: Record<BrandMotifId, BrandMotif> = {
  commerce: {
    id: "commerce",
    label: "فروشگاه و تجارت",
    svgPaths:
      '<path d="M6 8h12l1.2 11a1.6 1.6 0 0 1-1.6 1.8H6.4a1.6 1.6 0 0 1-1.6-1.8L6 8Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="9.5" cy="12" r="1.1" fill="currentColor"/><circle cx="14.5" cy="12" r="1.1" fill="currentColor"/>',
    androidVectorPaths: [
      { pathData: "M6,8 L18,8 L19.2,19 C19.3,19.9 18.6,20.8 17.6,20.8 L6.4,20.8 C5.4,20.8 4.7,19.9 4.8,19 Z", stroke: true },
      { pathData: "M9,8 L9,6.5 C9,4.8 10.3,3.5 12,3.5 C13.7,3.5 15,4.8 15,6.5 L15,8", stroke: true },
    ],
  },
  clinic: {
    id: "clinic",
    label: "کلینیک، سلامت و نوبت‌دهی",
    svgPaths:
      '<rect x="4" y="4" width="16" height="16" rx="4.5" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M12 8.2v7.6M8.2 12h7.6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    androidVectorPaths: [
      { pathData: "M8.5,4 L15.5,4 C18,4 20,6 20,8.5 L20,15.5 C20,18 18,20 15.5,20 L8.5,20 C6,20 4,18 4,15.5 L4,8.5 C4,6 6,4 8.5,4 Z", stroke: true },
      { pathData: "M12,8.2 L12,15.8 M8.2,12 L15.8,12", stroke: true },
    ],
  },
  food: {
    id: "food",
    label: "کافه، رستوران و منو",
    svgPaths:
      '<path d="M5 10h11v5a4.5 4.5 0 0 1-4.5 4.5h-2A4.5 4.5 0 0 1 5 15v-5Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M16 11h1.8a2.2 2.2 0 0 1 0 4.4H16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M8.5 5.2c0 1.2 1 1.4 1 2.5M12.5 5.2c0 1.2 1 1.4 1 2.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    androidVectorPaths: [
      { pathData: "M5,10 L16,10 L16,15 C16,17.5 14,19.5 11.5,19.5 L9.5,19.5 C7,19.5 5,17.5 5,15 Z", stroke: true },
      { pathData: "M16,11 L17.8,11 C19,11 20,12 20,13.2 C20,14.4 19,15.4 17.8,15.4 L16,15.4", stroke: true },
    ],
  },
  crm: {
    id: "crm",
    label: "فروش، CRM و مدیریت مالی",
    svgPaths:
      '<path d="M4.5 18.5h15" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M7.5 15.5v-4M12 15.5V8.5M16.5 15.5V5.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    androidVectorPaths: [
      { pathData: "M4.5,18.5 L19.5,18.5", stroke: true },
      { pathData: "M7.5,15.5 L7.5,11.5 M12,15.5 L12,8.5 M16.5,15.5 L16.5,5.5", stroke: true },
    ],
  },
  field: {
    id: "field",
    label: "بازرسی، چک‌لیست و عملیات میدانی",
    svgPaths:
      '<path d="M12 3.5 19 6.5v5.5c0 4.3-2.9 7.5-7 8.8-4.1-1.3-7-4.5-7-8.8V6.5L12 3.5Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="m8.8 12.2 2.2 2.2 4.4-4.4" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>',
    androidVectorPaths: [
      { pathData: "M12,3.5 L19,6.5 L19,12 C19,16.3 16.1,19.5 12,20.8 C7.9,19.5 5,16.3 5,12 L5,6.5 Z", stroke: true },
      { pathData: "M8.8,12.2 L11,14.4 L15.4,10", stroke: true },
    ],
  },
  education: {
    id: "education",
    label: "آموزش و محتوای تخصصی",
    svgPaths:
      '<path d="M4.5 6.5A2.5 2.5 0 0 1 7 4h11.5v14.5H7A2.5 2.5 0 0 0 4.5 21V6.5Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M4.5 18.5A2.5 2.5 0 0 1 7 16h11.5" fill="none" stroke="currentColor" stroke-width="1.9"/>',
    androidVectorPaths: [
      { pathData: "M4.5,6.5 C4.5,5.1 5.6,4 7,4 L18.5,4 L18.5,18.5 L7,18.5 C5.6,18.5 4.5,19.6 4.5,21 Z", stroke: true },
      { pathData: "M4.5,18.5 C4.5,17.1 5.6,16 7,16 L18.5,16", stroke: true },
    ],
  },
  corporate: {
    id: "corporate",
    label: "شرکتی، خدمات و مشاوره",
    svgPaths:
      '<polygon points="12 3.5 20 8 12 12.5 4 8 12 3.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M4 12.2 12 16.7l8-4.5M4 16.2 12 20.7l8-4.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
    androidVectorPaths: [
      { pathData: "M12,3.5 L20,8 L12,12.5 L4,8 Z", stroke: true },
      { pathData: "M4,12.2 L12,16.7 L20,12.2 M4,16.2 L12,20.7 L20,16.2", stroke: true },
    ],
  },
  general: {
    id: "general",
    label: "محصول دیجیتال مدرن",
    svgPaths:
      '<path d="m12 3.5 2.1 5.6 5.9 2.1-5.9 2.1-2.1 5.7-2.1-5.7-5.9-2.1 5.9-2.1L12 3.5Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>',
    androidVectorPaths: [
      { pathData: "M12,3.5 L14.1,9.1 L20,11.2 L14.1,13.3 L12,19 L9.9,13.3 L4,11.2 L9.9,9.1 Z", stroke: true },
    ],
  },
};

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function clampHex(value: string, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = clampHex(hex, "#4f46e5").slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function mixHex(hexA: string, hexB: string, ratio: number): string {
  const [r1, g1, b1] = parseHexRgb(hexA);
  const [r2, g2, b2] = parseHexRgb(hexB);
  const mix = (a: number, b: number) => Math.max(0, Math.min(255, Math.round(a * (1 - ratio) + b * ratio)));
  const toHex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${toHex(mix(r1, r2))}${toHex(mix(g1, g2))}${toHex(mix(b1, b2))}`;
}

/** Detects the closest visual brand motif from the product spec and optional starter kit ID. */
export function detectBrandMotif(spec: Pick<AppSpec, "appName" | "summary" | "features" | "starterKitId">): BrandMotif {
  if (spec.starterKitId === "toman-shop") return MOTIFS.commerce;
  if (spec.starterKitId === "clinic-booking") return MOTIFS.clinic;
  if (spec.starterKitId === "cafe-menu") return MOTIFS.food;
  if (spec.starterKitId === "sales-crm") return MOTIFS.crm;
  if (spec.starterKitId === "field-inspector") return MOTIFS.field;
  if (spec.starterKitId === "corporate-landing") return MOTIFS.corporate;

  const haystack = `${spec.appName} ${spec.summary} ${spec.features.join(" ")}`.toLowerCase();
  if (/فروشگاه|سبد خرید|کالا|محصول|تومان|shop|store|commerce|cart/.test(haystack)) return MOTIFS.commerce;
  if (/کلینیک|پزشک|نوبت|دندان|درمان|سالن|زیبایی|clinic|doctor|salon|booking|appointment/.test(haystack))
    return MOTIFS.clinic;
  if (/کافه|رستوران|منو|قهوه|غذا|شیرینی|cafe|coffee|restaurant|menu|food/.test(haystack)) return MOTIFS.food;
  if (/crm|فروش|سرنخ|مالی|حسابداری|فاکتور|درآمد|داشبورد|finance|sales|invoice/.test(haystack)) return MOTIFS.crm;
  if (/بازرسی|چک‌لیست|میدانی|ماموریت|تعمیر|انبار|گزارش روزانه|inspect|checklist|field|task/.test(haystack))
    return MOTIFS.field;
  if (/آموزش|دوره|کلاس|مدرسه|آزمون|کتاب|course|learn|academy|school/.test(haystack)) return MOTIFS.education;
  if (/شرکت|آژانس|مشاوره|سازمان|مهندسی|خدمات تخصصی|company|corporate|agency/.test(haystack))
    return MOTIFS.corporate;
  return MOTIFS.general;
}

/**
 * Deterministically generates crisp, XSS-safe Brand & App SVG assets tailored to the product's
 * design preset, brand color, language, and domain motif.
 */
export function generateBrandAssets(
  spec: Pick<AppSpec, "appName" | "summary" | "language" | "primaryColor" | "designStyle" | "features" | "starterKitId">,
): GeneratedBrandAssets {
  const { palette } = resolveDesignTokens(spec.designStyle, spec.primaryColor);
  const primary = clampHex(palette.primary, "#4f46e5");
  const accent = clampHex(palette.accent, mixHex(primary, "#0f172a", 0.25));
  const deep = mixHex(primary, "#090d16", 0.34);
  const lightTint = mixHex(primary, "#ffffff", 0.86);
  const motif = detectBrandMotif(spec);

  const safeName = escapeXml(spec.appName.trim().slice(0, 36) || "Idea2App");
  const safeSummary = escapeXml(spec.summary.trim().slice(0, 86));
  const isRtl = spec.language === "fa";

  const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" role="img" aria-label="${safeName}">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${primary}" />
      <stop offset="100%" stop-color="${deep}" />
    </linearGradient>
    <radialGradient id="glow" cx="25%" cy="20%" r="70%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.26" />
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="512" height="512" rx="116" fill="url(#bg)" />
  <rect width="512" height="512" rx="116" fill="url(#glow)" />
  <rect x="24" y="24" width="464" height="464" rx="96" fill="none" stroke="#ffffff" stroke-opacity="0.18" stroke-width="4" />
  <g transform="translate(124 124) scale(11)" color="#ffffff">
    ${motif.svgPaths}
  </g>
</svg>
`;

  const adaptiveForegroundSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108" width="432" height="432" role="img" aria-label="${safeName}">
  <g transform="translate(27 27) scale(2.25)" color="#ffffff">
    ${motif.svgPaths}
  </g>
</svg>
`;

  const splashSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920" width="1080" height="1920" role="img" aria-label="${safeName}">
  <defs>
    <linearGradient id="splashBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${primary}" />
      <stop offset="100%" stop-color="${deep}" />
    </linearGradient>
  </defs>
  <rect width="1080" height="1920" fill="url(#splashBg)" />
  <circle cx="540" cy="780" r="360" fill="#ffffff" fill-opacity="0.06" />
  <circle cx="540" cy="780" r="245" fill="#ffffff" fill-opacity="0.09" />
  <rect x="404" y="644" width="272" height="272" rx="68" fill="#ffffff" fill-opacity="0.16" stroke="#ffffff" stroke-opacity="0.32" stroke-width="4" />
  <g transform="translate(468 708) scale(6)" color="#ffffff">
    ${motif.svgPaths}
  </g>
  <text x="540" y="1030" text-anchor="middle" fill="#ffffff" font-family="Vazirmatn, Tahoma, system-ui, sans-serif" font-size="60" font-weight="800" direction="${isRtl ? "rtl" : "ltr"}">${safeName}</text>
  <text x="540" y="1104" text-anchor="middle" fill="#ffffff" fill-opacity="0.78" font-family="Vazirmatn, Tahoma, system-ui, sans-serif" font-size="30" font-weight="500" direction="${isRtl ? "rtl" : "ltr"}">${escapeXml(motif.label)}</text>
</svg>
`;

  const coverSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630" role="img" aria-label="${safeName}">
  <defs>
    <linearGradient id="coverBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${primary}" />
      <stop offset="65%" stop-color="${accent}" />
      <stop offset="100%" stop-color="${deep}" />
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#coverBg)" />
  <circle cx="1020" cy="120" r="240" fill="#ffffff" fill-opacity="0.08" />
  <circle cx="160" cy="560" r="220" fill="#ffffff" fill-opacity="0.06" />
  <rect x="72" y="72" width="1056" height="486" rx="36" fill="#ffffff" fill-opacity="0.08" stroke="#ffffff" stroke-opacity="0.22" stroke-width="2" />
  <rect x="${isRtl ? "880" : "124"}" y="205" width="196" height="196" rx="48" fill="#ffffff" fill-opacity="0.18" stroke="#ffffff" stroke-opacity="0.34" stroke-width="3" />
  <g transform="translate(${isRtl ? "924" : "168"} 249) scale(4.5)" color="#ffffff">
    ${motif.svgPaths}
  </g>
  <text x="${isRtl ? "836" : "364"}" y="276" text-anchor="${isRtl ? "end" : "start"}" fill="#ffffff" font-family="Vazirmatn, Tahoma, system-ui, sans-serif" font-size="56" font-weight="800" direction="${isRtl ? "rtl" : "ltr"}">${safeName}</text>
  <text x="${isRtl ? "836" : "364"}" y="346" text-anchor="${isRtl ? "end" : "start"}" fill="${lightTint}" font-family="Vazirmatn, Tahoma, system-ui, sans-serif" font-size="25" font-weight="500" direction="${isRtl ? "rtl" : "ltr"}">${safeSummary}</text>
  <rect x="${isRtl ? "636" : "364"}" y="392" width="200" height="46" rx="23" fill="#ffffff" fill-opacity="0.18" />
  <text x="${isRtl ? "736" : "464"}" y="422" text-anchor="middle" fill="#ffffff" font-family="Vazirmatn, Tahoma, system-ui, sans-serif" font-size="20" font-weight="700" direction="${isRtl ? "rtl" : "ltr"}">${escapeXml(motif.label)}</text>
</svg>
`;

  return {
    motif,
    primaryColor: primary,
    accentColor: accent,
    surfaceColor: clampHex(palette.surface, "#ffffff"),
    iconSvg,
    adaptiveForegroundSvg,
    splashSvg,
    coverSvg,
  };
}

/** Converts an SVG string into an XSS-safe `data:image/svg+xml` URI for `<img>` previews. */
export function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Builds a native Android VectorDrawable XML for `ic_launcher_foreground.xml` (API 26+ Adaptive Icon). */
export function buildAndroidAdaptiveForegroundXml(motif: BrandMotif): string {
  const paths = motif.androidVectorPaths
    .map(
      (entry) => `    <path
      android:pathData="${entry.pathData}"
      android:fillColor="${entry.fill ? "#FFFFFF" : "#00000000"}"
      android:strokeColor="${entry.stroke ? "#FFFFFF" : "#00000000"}"
      android:strokeWidth="1.9"
      android:strokeLineCap="round"
      android:strokeLineJoin="round" />`,
    )
    .join("\n");

  return `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
  android:width="108dp"
  android:height="108dp"
  android:viewportWidth="108"
  android:viewportHeight="108">
  <group
    android:translateX="27"
    android:translateY="27"
    android:scaleX="2.25"
    android:scaleY="2.25">
${paths}
  </group>
</vector>
`;
}

/** Builds a pure-Node script that injects real Android Adaptive Icons & Splash resources into a Capacitor project. */
function buildCapacitorAndroidAssetsScript(assets: GeneratedBrandAssets): string {
  const foregroundXml = buildAndroidAdaptiveForegroundXml(assets.motif);
  const bgXml = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <gradient
    android:type="linear"
    android:angle="315"
    android:startColor="${assets.primaryColor}"
    android:endColor="${mixHex(assets.primaryColor, "#090d16", 0.34)}" />
</shape>
`;
  const adaptiveIconXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background android:drawable="@drawable/ic_launcher_background" />
  <foreground android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
`;
  const splashXml = `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
  <item android:drawable="@drawable/ic_launcher_background" />
  <item
    android:width="144dp"
    android:height="144dp"
    android:gravity="center"
    android:drawable="@drawable/ic_launcher_foreground" />
</layer-list>
`;
  const brandColorsXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <color name="ic_launcher_background">${assets.primaryColor}</color>
  <color name="colorPrimary">${assets.primaryColor}</color>
  <color name="colorPrimaryDark">${mixHex(assets.primaryColor, "#090d16", 0.34)}</color>
  <color name="colorAccent">${assets.accentColor}</color>
</resources>
`;

  return `// Injects real Android Adaptive Icons (API 26+) and Brand Splash Screen into the Capacitor android/ tree.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";

const RES_DIR = "android/app/src/main/res";
const DEFAULT_CAPACITOR_SPLASH_SHA256 = "5cf98b4451bd99b20df26f9e608a46946118be6b0ae90762f9ca1786a30c76ff";

/** Reads a single file from a POSIX tar.gz archive without spawning external tar binaries. */
function readTarGzEntry(archivePath, targetSuffix) {
  if (!existsSync(archivePath)) return null;
  try {
    const tar = gunzipSync(readFileSync(archivePath));
    let offset = 0;
    while (offset + 512 <= tar.length) {
      const header = tar.subarray(offset, offset + 512);
      if (header.every((b) => b === 0)) break;
      const name = header.subarray(0, 100).toString("utf8").replace(/\\0.*$/, "");
      const prefix = header.subarray(345, 500).toString("utf8").replace(/\\0.*$/, "");
      const fullName = (prefix ? \`\${prefix}/\${name}\` : name).replace(/^\\.\\//, "");
      const sizeOctal = header.subarray(124, 136).toString("utf8").replace(/\\0.*$/, "").trim();
      const size = sizeOctal ? parseInt(sizeOctal, 8) : 0;
      const dataStart = offset + 512;
      if (Number.isFinite(size) && size >= 0 && (fullName === targetSuffix || fullName.endsWith(\`/\${targetSuffix}\`))) {
        return tar.subarray(dataStart, dataStart + size);
      }
      offset = dataStart + Math.ceil(Math.max(0, size) / 512) * 512;
    }
  } catch {
    return null;
  }
  return null;
}

function isDefaultCapacitorSplashPng(splashPngPath) {
  const actual = readFileSync(splashPngPath);
  const templateArchive = path.join("node_modules", "@capacitor", "cli", "assets", "android-template.tar.gz");
  const templateSplash = readTarGzEntry(templateArchive, "app/src/main/res/drawable/splash.png");
  if (templateSplash) {
    return actual.equals(templateSplash);
  }
  return createHash("sha256").update(actual).digest("hex") === DEFAULT_CAPACITOR_SPLASH_SHA256;
}

const FILES = ${JSON.stringify(
    {
      "values/ic_launcher_background.xml": brandColorsXml,
      "drawable/ic_launcher_background.xml": bgXml,
      "drawable/ic_launcher_foreground.xml": foregroundXml,
      "drawable-v24/ic_launcher_foreground.xml": foregroundXml,
      "mipmap-anydpi-v26/ic_launcher.xml": adaptiveIconXml,
      "mipmap-anydpi-v26/ic_launcher_round.xml": adaptiveIconXml,
    },
    null,
    2,
  )};
const SPLASH_XML = ${JSON.stringify(splashXml)};

for (const [relPath, content] of Object.entries(FILES)) {
  const fullPath = path.join(RES_DIR, relPath);
  mkdirSync(path.dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, content, "utf8");
}

// Ensure res/drawable contains only a single \`splash\` resource (AAPT2 rejects duplicate splash.png + splash.xml).
// Only replace splash.png when it is the default asset generated by \`cap add android\`; never delete custom assets or other folders.
const drawableDir = path.join(RES_DIR, "drawable");
const defaultSplashPng = path.join(drawableDir, "splash.png");
const brandedSplashXml = path.join(drawableDir, "splash.xml");
mkdirSync(drawableDir, { recursive: true });

if (existsSync(defaultSplashPng)) {
  if (isDefaultCapacitorSplashPng(defaultSplashPng)) {
    unlinkSync(defaultSplashPng);
    writeFileSync(brandedSplashXml, SPLASH_XML, "utf8");
  } else {
    if (existsSync(brandedSplashXml)) unlinkSync(brandedSplashXml);
    console.log("Preserved custom res/drawable/splash.png; skipped writing res/drawable/splash.xml to avoid duplicate splash resources.");
  }
} else {
  writeFileSync(brandedSplashXml, SPLASH_XML, "utf8");
}
console.log("Applied branded Android Adaptive Icon & Splash Screen resources.");
`;
}

/**
 * Builds a zero-dependency Node script (`scripts/generate-expo-assets.mjs`) that writes valid
 * 512x512 RGBA PNGs (`assets/icon.png`, `assets/adaptive-icon.png`, `assets/splash-icon.png`)
 * right before `npx expo prebuild` so Expo APKs ship with real branded launcher icons and splash screens.
 */
export function buildExpoPngAssetsScript(assets: GeneratedBrandAssets): string {
  const [pr, pg, pb] = parseHexRgb(assets.primaryColor);
  const [dr, dg, db] = parseHexRgb(mixHex(assets.primaryColor, "#090d16", 0.34));

  return `// Zero-dependency PNG generator for Expo app icon, Android adaptive icon, and splash screen.
import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const name = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])), 0);
  return Buffer.concat([len, name, data, crc]);
}

function encodePng(width, height, pixelFn) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // filter type: None
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixelFn(x, y, width, height);
      const off = rowStart + 1 + x * 4;
      raw[off] = r;
      raw[off + 1] = g;
      raw[off + 2] = b;
      raw[off + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 6 })), chunk("IEND", Buffer.alloc(0))]);
}

const PR = ${pr}, PG = ${pg}, PB = ${pb};
const DR = ${dr}, DG = ${dg}, DB = ${db};

function renderBrandedMark(x, y, w, h, transparentBg) {
  const nx = (x / w) * 2 - 1;
  const ny = (y / h) * 2 - 1;
  const dist = Math.hypot(nx, ny);
  const t = Math.max(0, Math.min(1, (x + y) / (w + h)));

  // Soft centered diamond + inner ring emblem
  const diamond = Math.abs(nx) + Math.abs(ny);
  const inRing = dist >= 0.34 && dist <= 0.43;
  const inEmblem = diamond <= 0.31 || inRing;

  if (inEmblem) {
    return [255, 255, 255, 255];
  }
  if (transparentBg) {
    return [0, 0, 0, 0];
  }
  const r = Math.round(PR * (1 - t) + DR * t);
  const g = Math.round(PG * (1 - t) + DG * t);
  const b = Math.round(PB * (1 - t) + DB * t);
  return [r, g, b, 255];
}

mkdirSync("assets", { recursive: true });
writeFileSync("assets/icon.png", encodePng(512, 512, (x, y, w, h) => renderBrandedMark(x, y, w, h, false)));
writeFileSync("assets/adaptive-icon.png", encodePng(512, 512, (x, y, w, h) => renderBrandedMark(x, y, w, h, true)));
writeFileSync("assets/splash-icon.png", encodePng(512, 512, (x, y, w, h) => renderBrandedMark(x, y, w, h, true)));
console.log("Generated branded Expo PNG assets (icon.png, adaptive-icon.png, splash-icon.png).");
`;
}

/** Generates all template-owned Brand & App Asset files for Web, Capacitor, or Expo. */
export function brandAssetFiles(template: AppTemplate, spec: AppSpec): GeneratedFile[] {
  const assets = generateBrandAssets(spec);

  if (template === "expo") {
    return [
      { path: "assets/icon.svg", content: assets.iconSvg },
      { path: "assets/adaptive-foreground.svg", content: assets.adaptiveForegroundSvg },
      { path: "assets/splash.svg", content: assets.splashSvg },
      { path: "assets/cover.svg", content: assets.coverSvg },
      { path: "scripts/generate-expo-assets.mjs", content: buildExpoPngAssetsScript(assets) },
    ];
  }

  const webManifest =
    JSON.stringify(
      {
        name: spec.appName,
        short_name: spec.appName.slice(0, 24),
        description: spec.summary.slice(0, 160),
        lang: spec.language,
        dir: spec.language === "fa" ? "rtl" : "ltr",
        start_url: "/",
        display: "standalone",
        background_color: assets.surfaceColor,
        theme_color: assets.primaryColor,
        icons: [
          {
            src: "/brand/icon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any maskable",
          },
        ],
      },
      null,
      2,
    ) + "\n";

  const files: GeneratedFile[] = [
    { path: "public/brand/icon.svg", content: assets.iconSvg },
    { path: "public/brand/splash.svg", content: assets.splashSvg },
    { path: "public/brand/cover.svg", content: assets.coverSvg },
    { path: "public/site.webmanifest", content: webManifest },
  ];

  if (template === "capacitor") {
    files.push({
      path: "scripts/apply-android-assets.mjs",
      content: buildCapacitorAndroidAssetsScript(assets),
    });
  }

  return files;
}
