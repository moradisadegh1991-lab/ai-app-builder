import type { AppSpec } from "./spec";

export type SitemapNodeTier = "entry" | "primary" | "secondary";

export interface SitemapNode {
  id: string;
  index: number;
  name: string;
  purpose: string;
  elements: string[];
  route: string;
  tier: SitemapNodeTier;
}

export interface SitemapEdge {
  from: string;
  to: string;
  label: string;
  kind: "nav" | "flow";
}

export interface SitemapGraph {
  productKind: "app" | "website";
  navigationPattern: string;
  entryNodeId: string;
  nodes: SitemapNode[];
  edges: SitemapEdge[];
}

const ROUTE_HINTS: Array<{ keywords: string[]; route: string }> = [
  { keywords: ["خانه", "اصلی", "نمای کلی", "داشبورد", "شروع", "home", "dashboard", "overview", "landing"], route: "/" },
  { keywords: ["محصول", "فروشگاه", "منو", "کاتالوگ", "خدمات", "سرویس", "shop", "store", "menu", "catalog", "service"], route: "/catalog" },
  { keywords: ["سبد", "سفارش", "خرید", "پرداخت", "فاکتور", "cart", "order", "checkout", "invoice"], route: "/orders" },
  { keywords: ["رزرو", "نوبت", "تقویم", "زمان", "booking", "appointment", "calendar", "schedule"], route: "/booking" },
  { keywords: ["گزارش", "آمار", "تحلیل", "نمودار", "مالی", "report", "analytics", "stats", "finance"], route: "/reports" },
  { keywords: ["پروفایل", "حساب", "کاربر", "مشتری", "اعضا", "profile", "account", "customer", "member"], route: "/profile" },
  { keywords: ["تنظیمات", "پیکربندی", "مدیریت", "ادمین", "settings", "admin", "manage"], route: "/settings" },
  { keywords: ["تماس", "پشتیبانی", "ارتباط", "درباره", "contact", "support", "about"], route: "/contact" },
  { keywords: ["جستجو", "جست‌وجو", "فیلتر", "کشف", "search", "explore"], route: "/explore" },
  { keywords: ["پیام", "چت", "اعلان", "گفتگو", "message", "chat", "notification"], route: "/messages" },
  { keywords: ["جزئیات", "مشاهده", "detail", "view"], route: "/details" },
];

const SECONDARY_KEYWORDS = [
  "جزئیات",
  "پرداخت",
  "تنظیمات",
  "پروفایل",
  "حساب",
  "تماس",
  "پشتیبانی",
  "درباره",
  "ادمین",
  "مدیریت",
  "detail",
  "checkout",
  "settings",
  "profile",
  "admin",
  "contact",
];

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\u200c\u200f\u064b-\u065f]/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function significantTokens(value: string): string[] {
  return normalizeText(value)
    .split(" ")
    .filter((token) => token.length >= 3);
}

function inferRoute(name: string, index: number, used: Set<string>): string {
  if (index === 0) {
    used.add("/");
    return "/";
  }

  const lower = normalizeText(name);
  let candidate = "";
  for (const hint of ROUTE_HINTS) {
    if (hint.route === "/") continue;
    if (hint.keywords.some((kw) => lower.includes(normalizeText(kw)))) {
      candidate = hint.route;
      break;
    }
  }

  if (!candidate) {
    const asciiSlug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24);
    candidate = asciiSlug ? `/${asciiSlug}` : `/screen-${index + 1}`;
  }

  let unique = candidate;
  let suffix = 2;
  while (used.has(unique)) {
    unique = `${candidate}-${suffix}`;
    suffix += 1;
  }
  used.add(unique);
  return unique;
}

function scoreMatch(text: string, screen: { name: string; purpose: string }): number {
  const normText = normalizeText(text);
  const normName = normalizeText(screen.name);
  if (!normText || !normName) return 0;
  if (normText.includes(normName)) return 10;

  let score = 0;
  const nameTokens = significantTokens(screen.name);
  const textTokens = new Set(significantTokens(text));
  for (const token of nameTokens) {
    if (textTokens.has(token) || normText.includes(token)) score += 3;
  }
  const purposeTokens = significantTokens(screen.purpose).slice(0, 5);
  for (const token of purposeTokens) {
    if (textTokens.has(token)) score += 1;
  }
  return score;
}

function bestMatchingScreenIndex(
  text: string,
  screens: Array<{ name: string; purpose: string }>,
  excludeIndex?: number,
): number | null {
  let bestIdx: number | null = null;
  let bestScore = 2; // require at least a meaningful token match
  for (let i = 0; i < screens.length; i++) {
    if (i === excludeIndex) continue;
    const score = scoreMatch(text, screens[i]!);
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Deterministically builds a visual navigation graph (Sitemap) from an AppSpec's screens
 * and userFlows so users can review page relationships before generating code, and the
 * code generator receives an explicit navigation architecture.
 */
export function buildSitemapGraph(
  spec: Pick<AppSpec, "screens" | "userFlows">,
  productKind: "app" | "website" = "website",
): SitemapGraph {
  const usedRoutes = new Set<string>();
  const screens = Array.isArray(spec.screens) ? spec.screens : [];
  const total = screens.length;

  const nodes: SitemapNode[] = screens.map((screen, index) => {
    const route = inferRoute(screen.name, index, usedRoutes);
    let tier: SitemapNodeTier;
    if (index === 0) {
      tier = "entry";
    } else if (total <= 4) {
      tier = "primary";
    } else {
      const lower = normalizeText(`${screen.name} ${screen.purpose}`);
      const looksSecondary = SECONDARY_KEYWORDS.some((kw) => lower.includes(normalizeText(kw)));
      tier = looksSecondary && index >= 2 ? "secondary" : index <= 4 ? "primary" : "secondary";
    }

    return {
      id: `screen-${index}`,
      index,
      name: screen.name,
      purpose: screen.purpose,
      elements: screen.elements ?? [],
      route,
      tier,
    };
  });

  const edges: SitemapEdge[] = [];
  const edgeKeys = new Set<string>();
  const addEdge = (from: string, to: string, label: string, kind: "nav" | "flow") => {
    if (from === to) return;
    const key = `${from}->${to}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({ from, to, label, kind });
  };

  const entryId = nodes[0]?.id ?? "screen-0";

  // 1. Primary navigation links from entry hub to primary screens
  const primaryNodes = nodes.filter((n) => n.tier === "primary");
  for (const node of primaryNodes) {
    addEdge(entryId, node.id, productKind === "app" ? "تب ناوبری" : "منوی اصلی", "nav");
  }

  // 2. Flow transitions extracted from spec.userFlows (split by arrows)
  for (const flow of spec.userFlows ?? []) {
    const steps = flow
      .split(/\s*(?:←|→|->|=>|»|>)\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (steps.length < 2) continue;

    let prevIdx: number | null = null;
    for (const step of steps) {
      const matched = bestMatchingScreenIndex(step, screens, prevIdx ?? undefined);
      if (matched !== null) {
        if (prevIdx !== null && prevIdx !== matched) {
          addEdge(`screen-${prevIdx}`, `screen-${matched}`, "جریان کاربر", "flow");
        }
        prevIdx = matched;
      }
    }
  }

  // 3. Cross-screen links inferred from screen elements mentioning another screen
  for (let i = 0; i < screens.length; i++) {
    const elements = screens[i]!.elements ?? [];
    for (const el of elements) {
      const target = bestMatchingScreenIndex(el, screens, i);
      if (target !== null) {
        addEdge(`screen-${i}`, `screen-${target}`, el.slice(0, 32), "flow");
      }
    }
  }

  // 4. Ensure every secondary screen has at least one incoming parent connection
  const incomingTargets = new Set(edges.map((e) => e.to));
  for (const node of nodes) {
    if (node.tier !== "secondary" || incomingTargets.has(node.id)) continue;
    const parentCandidate = primaryNodes[0]?.id ?? entryId;
    addEdge(parentCandidate, node.id, "دسترسی داخلی", "nav");
  }

  const primaryCount = 1 + primaryNodes.length;
  const navigationPattern =
    productKind === "app"
      ? primaryCount <= 5
        ? "نوار تب پایین (Bottom Tabs)"
        : "نوار تب پایین + منوی کشویی"
      : primaryCount <= 5
        ? "منوی هدر ثابت (Sticky Header)"
        : "هدر چندبخشی + منوی موبایل";

  return {
    productKind,
    navigationPattern,
    entryNodeId: entryId,
    nodes,
    edges,
  };
}
