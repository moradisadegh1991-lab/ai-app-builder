export const DESIGN_STYLE_IDS = [
  "minimal-clean",
  "modern-vibrant",
  "corporate-formal",
  "luxury-dark-gold",
  "warm-friendly",
] as const;

export type DesignStyleId = (typeof DESIGN_STYLE_IDS)[number];

export interface DesignStylePalette {
  surface: string;
  mutedSurface: string;
  card: string;
  border: string;
  text: string;
  mutedText: string;
  accent: string;
  mode: "light" | "dark";
}

export interface DesignStylePreset {
  id: DesignStyleId;
  label: string;
  enLabel: string;
  tagline: string;
  bestFor: string;
  recommendedPrimary: string;
  palette: DesignStylePalette;
  tokens: {
    radius: string;
    cardRadiusPx: number;
    shadow: string;
    density: string;
    buttonStyle: string;
    navigationStyle: string;
  };
  promptGuidance: string;
}

export const DEFAULT_DESIGN_STYLE: DesignStyleId = "minimal-clean";

export const DESIGN_STYLE_PRESETS: readonly DesignStylePreset[] = [
  {
    id: "minimal-clean",
    label: "مینیمال تمیز",
    enLabel: "Clean Minimal",
    tagline: "خلوت، شفاف و متمرکز بر خوانایی و آرامش بصری",
    bestFor: "ابزارهای روزمره، نوبت‌دهی، یادداشت، خدمات حرفه‌ای",
    recommendedPrimary: "#087a63",
    palette: {
      surface: "#ffffff",
      mutedSurface: "#f8fafc",
      card: "#ffffff",
      border: "#e2e8f0",
      text: "#0f172a",
      mutedText: "#64748b",
      accent: "#0d9488",
      mode: "light",
    },
    tokens: {
      radius: "rounded-xl (12px) with crisp 1px hairline borders",
      cardRadiusPx: 12,
      shadow: "minimal subtle shadow-xs elevation",
      density: "airy with generous whitespace and clear section dividers",
      buttonStyle: "clean solid primary CTA with subtle hover and restrained ghost secondary actions",
      navigationStyle: "slim crisp header or clean minimal bottom tabs with clear active indicator",
    },
    promptGuidance:
      "Clean Minimal style: bright white/slate surfaces, generous whitespace, hairline borders, sharp typographic hierarchy, and restrained use of the primary color for key CTAs and active states.",
  },
  {
    id: "modern-vibrant",
    label: "مدرن پرانرژی",
    enLabel: "Modern Vibrant",
    tagline: "پویا، شاداب با رنگ‌های زنده و کارت‌های برجسته",
    bestFor: "استارتاپ‌ها، آموزش آنلاین، فروشگاه مدرن، اپ‌های اجتماعی",
    recommendedPrimary: "#4f46e5",
    palette: {
      surface: "#f8faff",
      mutedSurface: "#eef2ff",
      card: "#ffffff",
      border: "#dbe4ff",
      text: "#111827",
      mutedText: "#4b5563",
      accent: "#ec4899",
      mode: "light",
    },
    tokens: {
      radius: "rounded-2xl (16px) with expressive pill badges and smooth curves",
      cardRadiusPx: 16,
      shadow: "soft layered elevation and subtle primary-to-accent hero highlights",
      density: "balanced dynamic layout with bold KPI stat cards and lively micro-badges",
      buttonStyle: "bold rounded-xl or pill primary CTA with vivid contrast and tactile hover",
      navigationStyle: "pill-highlighted navigation bar or energetic floating bottom dock",
    },
    promptGuidance:
      "Modern Vibrant style: energetic light canvas (#f8faff), rounded-2xl cards, soft colored highlights, lively status pills, subtle gradient hero banner using primaryColor and accent, and clear high-contrast primary buttons.",
  },
  {
    id: "corporate-formal",
    label: "رسمی شرکتی",
    enLabel: "Corporate Formal",
    tagline: "ساختارمند، منظم و قابل‌اعتماد برای کسب‌وکارها و سازمان‌ها",
    bestFor: "سایت شرکتی، داشبورد CRM، حسابداری، کلینیک و خدمات سازمانی",
    recommendedPrimary: "#1d4ed8",
    palette: {
      surface: "#f8fafc",
      mutedSurface: "#f1f5f9",
      card: "#ffffff",
      border: "#cbd5e1",
      text: "#0f172a",
      mutedText: "#475569",
      accent: "#0f766e",
      mode: "light",
    },
    tokens: {
      radius: "rounded-lg (8px) with disciplined enterprise geometry",
      cardRadiusPx: 8,
      shadow: "flat crisp elevation with clear 1px borders and structured table/card grids",
      density: "structured data-friendly rhythm with clear KPI metrics, aligned tables and forms",
      buttonStyle: "authoritative solid primary button with clear secondary outlined controls",
      navigationStyle: "structured top navbar or clean sidebar navigation with formal section labels",
    },
    promptGuidance:
      "Corporate Formal style: disciplined enterprise hierarchy, cool slate surface (#f8fafc), crisp 8px corners, well-aligned KPI cards/tables, trustworthy copy tone, and structured navigation without playful clutter.",
  },
  {
    id: "luxury-dark-gold",
    label: "لوکس تیره و طلایی",
    enLabel: "Luxury Dark & Gold",
    tagline: "شبانه، مجلل و متمایز با پس‌زمینهٔ عمیق و جزئیات طلایی",
    bestFor: "برندهای لوکس، کلینیک زیبایی VIP، جواهرات، املاک خاص، رستوران فاخر",
    recommendedPrimary: "#d4a017",
    palette: {
      surface: "#0b0f17",
      mutedSurface: "#131926",
      card: "#171f2e",
      border: "#2a3447",
      text: "#f8fafc",
      mutedText: "#94a3b8",
      accent: "#f5c84c",
      mode: "dark",
    },
    tokens: {
      radius: "rounded-xl (12px) with refined dark borders and subtle warm metallic hairlines",
      cardRadiusPx: 12,
      shadow: "deep obsidian card elevation with subtle warm amber/gold highlight on primary CTAs",
      density: "editorial spacious framing that lets imagery, prices and headlines breathe",
      buttonStyle: "high-contrast metallic gold primary CTA with dark ink text (#0b0f17) and refined dark outlined secondary buttons",
      navigationStyle: "sleek dark translucent top bar or bottom dock with luminous gold active state",
    },
    promptGuidance:
      "Luxury Dark & Gold style: STRICTLY dark-mode canvas (#0b0f17 background, #171f2e cards, #2a3447 borders, #f8fafc primary text, #94a3b8 secondary text) with warm gold/primaryColor accents. Ensure high text contrast everywhere (dark text on gold buttons, light text on dark cards).",
  },
  {
    id: "warm-friendly",
    label: "گرم و صمیمی",
    enLabel: "Warm & Friendly",
    tagline: "دلنشین، انسانی و صمیمی با رنگ‌های کرم و خاکی",
    bestFor: "کافه و رستوران، نانوایی و شیرینی، فروشگاه محلی، آموزش کودک و سبک زندگی",
    recommendedPrimary: "#c2410c",
    palette: {
      surface: "#fffbf5",
      mutedSurface: "#fef3e6",
      card: "#ffffff",
      border: "#f1dcc9",
      text: "#291d18",
      mutedText: "#786155",
      accent: "#d97706",
      mode: "light",
    },
    tokens: {
      radius: "rounded-2xl (18px) with soft welcoming organic corners",
      cardRadiusPx: 18,
      shadow: "soft warm elevation on cozy cream-tinted surfaces",
      density: "comfortable and inviting with friendly spacing, warm badges and approachable cards",
      buttonStyle: "warm rounded-xl or pill CTA with inviting tone and soft tinted secondary buttons",
      navigationStyle: "friendly rounded pill navigation or cozy bottom tabs with warm active tint",
    },
    promptGuidance:
      "Warm & Friendly style: cozy warm cream canvas (#fffbf5), soft rounded-2xl white cards with warm borders (#f1dcc9), deep espresso ink (#291d18) for readable contrast, and welcoming earthy accents.",
  },
] as const;

const PRESET_MAP = new Map<DesignStyleId, DesignStylePreset>(
  DESIGN_STYLE_PRESETS.map((preset) => [preset.id, preset]),
);

export function isDesignStyleId(value: unknown): value is DesignStyleId {
  return typeof value === "string" && PRESET_MAP.has(value as DesignStyleId);
}

/** Resolves a design preset safely, falling back to `minimal-clean` for legacy/unknown values. */
export function resolveDesignPreset(id?: string | null): DesignStylePreset {
  if (id && PRESET_MAP.has(id as DesignStyleId)) {
    return PRESET_MAP.get(id as DesignStyleId)!;
  }
  return PRESET_MAP.get(DEFAULT_DESIGN_STYLE)!;
}

/** Combines a design style preset with the user's chosen brand primary color. */
export function resolveDesignTokens(styleId?: string | null, primaryColor?: string | null) {
  const preset = resolveDesignPreset(styleId);
  const primary =
    primaryColor && /^#[0-9a-fA-F]{6}$/.test(primaryColor) ? primaryColor : preset.recommendedPrimary;
  return {
    preset,
    palette: {
      primary,
      ...preset.palette,
    },
  };
}
