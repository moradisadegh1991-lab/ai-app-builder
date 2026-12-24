import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type * as esbuildTypes from "esbuild";
import type { AppTemplate } from "../db/schema";
import { resolveDesignTokens } from "../design-presets";
import type { AppSpec } from "../spec";
import type { GeneratedFile } from "../templates/types";

export interface LivePreviewResult {
  ok: boolean;
  html?: string;
  bundledBytes?: number;
  warnings: string[];
  reason?: "native-expo" | "no-files" | "compiler-unavailable" | "compile-error";
  error?: string;
}

const requireFromHere = createRequire(import.meta.url);

let cachedTailwindBaseCss: string | null = null;
function loadTailwindBaseCss(): string {
  if (cachedTailwindBaseCss !== null) return cachedTailwindBaseCss;
  let indexPath: string;
  try {
    const twPkgDir = path.dirname(requireFromHere.resolve("tailwindcss/package.json"));
    indexPath = path.join(twPkgDir, "index.css");
  } catch {
    indexPath = path.join(process.cwd(), "node_modules", "tailwindcss", "index.css");
  }
  cachedTailwindBaseCss = readFileSync(/*turbopackIgnore: true*/ indexPath, "utf8");
  return cachedTailwindBaseCss;
}

/** Allowed host packages that esbuild may resolve directly from platform node_modules. */
const ALLOWED_HOST_PACKAGES = new Set([
  "react",
  "react-dom",
  "react-dom/client",
  "react/jsx-runtime",
  "react/jsx-dev-runtime",
  "scheduler",
  "zod",
]);

const LUCIDE_ICON_PATHS: Record<string, string> = {
  Home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  Search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  Plus: '<path d="M12 5v14M5 12h14"/>',
  Minus: '<path d="M5 12h14"/>',
  Check: '<path d="M20 6 9 17l-5-5"/>',
  CheckCircle: '<circle cx="12" cy="12" r="9"/><path d="m9 12 2 2 4-4"/>',
  CheckCircle2: '<circle cx="12" cy="12" r="9"/><path d="m9 12 2 2 4-4"/>',
  X: '<path d="M18 6 6 18M6 6l12 12"/>',
  Trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
  Trash2: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"/>',
  Edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  Pencil: '<path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  ShoppingCart: '<circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/><path d="M2 3h3l2.6 12.2a2 2 0 0 0 2 1.6h8.7a2 2 0 0 0 2-1.6L22 7H6"/>',
  ShoppingBag: '<path d="M6 7h12l1 13H5z"/><path d="M9 7a3 3 0 0 1 6 0"/>',
  Calendar: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  Clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  User: '<circle cx="12" cy="8" r="4"/><path d="M4 20a8 8 0 0 1 16 0"/>',
  Users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20a7 7 0 0 1 14 0"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14a5 5 0 0 1 5 6"/>',
  Star: '<polygon points="12 2 15 9 22 9.5 16.5 14 18.2 21 12 17.3 5.8 21 7.5 14 2 9.5 9 9 12 2"/>',
  Heart: '<path d="M12 21s-7.5-4.8-9.5-9.2A5.5 5.5 0 0 1 12 6.4a5.5 5.5 0 0 1 9.5 5.4C19.5 16.2 12 21 12 21z"/>',
  Phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.7 2z"/>',
  Mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  MapPin: '<path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10z"/><circle cx="12" cy="11" r="2"/>',
  ChevronLeft: '<path d="m15 18-6-6 6-6"/>',
  ChevronRight: '<path d="m9 18 6-6-6-6"/>',
  ChevronDown: '<path d="m6 9 6 6 6-6"/>',
  ChevronUp: '<path d="m18 15-6-6-6 6"/>',
  ArrowLeft: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  ArrowRight: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  Menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  Filter: '<polygon points="22 3 2 3 10 12.5 10 19 14 21 14 12.5 22 3"/>',
  Settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 .9-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5.9H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>',
  Bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
  Sparkles: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  AlertCircle: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/>',
  Info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>',
  TrendingUp: '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
  BarChart2: '<path d="M18 20V10M12 20V4M6 20v-6"/>',
  BarChart3: '<path d="M3 3v18h18M18 17V9M13 17V5M8 17v-3"/>',
  CreditCard: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
  Package: '<path d="m16.5 9.4-9-5.2M21 16V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7z"/><path d="M3.3 7 12 12l8.7-5M12 22V12"/>',
  Layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
  Send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
  RefreshCw: '<path d="M21 2v6h-6M3 12a9 9 0 0 1 15-6.7L21 8M3 22v-6h6M21 12a9 9 0 0 1-15 6.7L3 16"/>',
  Download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  Share2: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
  Eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
  Globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  Smartphone: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M12 18h.01"/>',
  Camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  Wallet: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M16 12h.01"/>',
  Tag: '<path d="M20.6 13.4 12 22l-9-9V4h9l8.6 9.4z"/><circle cx="7.5" cy="8.5" r="1.5"/>',
  FileText: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h6"/>',
  ClipboardList: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 12h6M9 16h4"/>',
  Shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  Sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  Moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
};

const RESERVED_IDENTIFIERS = new Set([
  "default",
  "class",
  "function",
  "var",
  "let",
  "const",
  "return",
  "import",
  "export",
  "new",
  "delete",
  "in",
  "of",
  "typeof",
  "void",
  "yield",
  "await",
  "super",
  "this",
  "null",
  "true",
  "false",
]);

/** Collects all named icon identifiers imported from `lucide-react` across virtual project files. */
function collectLucideIconImports(fileMap: Map<string, string>): string[] {
  const names = new Set<string>();
  const importRe = /import\s+(?:type\s+)?\{([^}]+)\}\s+from\s+["']lucide-react["']/g;
  for (const [filePath, content] of fileMap.entries()) {
    if (!/\.(tsx?|jsx?)$/.test(filePath)) continue;
    for (const match of content.matchAll(importRe)) {
      const block = (match[1] ?? "")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/[^\n]*/g, "");
      for (const rawPart of block.split(",")) {
        const cleaned = rawPart.trim().replace(/^type\s+/, "");
        if (!cleaned) continue;
        const importedName = (cleaned.split(/\s+as\s+/)[0] ?? "").trim();
        if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(importedName) && !RESERVED_IDENTIFIERS.has(importedName)) {
          names.add(importedName);
        }
      }
    }
  }
  return [...names];
}

/**
 * Generates a pure ESM `lucide-react` virtual module with real static named exports for every
 * built-in and project-imported icon (avoiding CommonJS Proxy `__toESM` empty ownKeys bugs).
 */
function buildLucideShimSource(extraNames: Iterable<string>): string {
  const allNames = new Set<string>(Object.keys(LUCIDE_ICON_PATHS));
  for (const name of extraNames) {
    if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name) && !RESERVED_IDENTIFIERS.has(name)) {
      allNames.add(name);
    }
  }
  const namedExports = [...allNames]
    .map((name) => `export const ${name} = getIcon(${JSON.stringify(name)});`)
    .join("\n");

  return `
import React from "react";
const PATHS = ${JSON.stringify(LUCIDE_ICON_PATHS)};
const FALLBACK = '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.5"/>';
function makeIcon(name) {
  const inner = PATHS[name] || FALLBACK;
  return function LucideIcon({ size = 18, strokeWidth = 2, className = "", color = "currentColor", ...rest }) {
    return React.createElement("svg", {
      xmlns: "http://www.w3.org/2000/svg",
      width: size,
      height: size,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: color,
      strokeWidth,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      className,
      "aria-hidden": "true",
      ...rest,
      dangerouslySetInnerHTML: { __html: inner },
    });
  };
}
const cache = new Map();
function getIcon(name) {
  if (!cache.has(name)) cache.set(name, makeIcon(name));
  return cache.get(name);
}
${namedExports}
const defaultProxy = new Proxy({}, {
  get(_t, prop) {
    if (typeof prop !== "string") return undefined;
    return getIcon(prop);
  },
});
export default defaultProxy;
`;
}

/** Clean functional browser shims for vetted libraries not installed in the host platform's node_modules. */
const VIRTUAL_SHIMS: Record<string, string> = {
  "lucide-react": buildLucideShimSource([]),

  "react-router-dom": `
import React, { createContext, useContext, useMemo, useState } from "react";
const RouterCtx = createContext({ path: "/", params: {}, navigate: () => {} });
function matchPath(pattern, current) {
  if (!pattern || pattern === "*" || pattern === current) return { matched: true, params: {} };
  const pSeg = pattern.split("/").filter(Boolean);
  const cSeg = current.split("/").filter(Boolean);
  if (pSeg.length !== cSeg.length) return { matched: false, params: {} };
  const params = {};
  for (let i = 0; i < pSeg.length; i++) {
    if (pSeg[i].startsWith(":")) params[pSeg[i].slice(1)] = decodeURIComponent(cSeg[i]);
    else if (pSeg[i] !== cSeg[i]) return { matched: false, params: {} };
  }
  return { matched: true, params };
}
function BaseRouter({ children, initialEntries }) {
  const [path, setPath] = useState((initialEntries && initialEntries[0]) || "/");
  const value = useMemo(() => ({
    path,
    params: {},
    navigate: (to) => {
      if (typeof to === "number") { if (to < 0) setPath("/"); return; }
      const next = typeof to === "string" ? to : (to && to.pathname) || "/";
      setPath(next.startsWith("/") ? next : "/" + next);
    },
  }), [path]);
  return React.createElement(RouterCtx.Provider, { value }, children);
}
export const HashRouter = BaseRouter;
export const BrowserRouter = BaseRouter;
export const MemoryRouter = BaseRouter;
export function Routes({ children }) {
  const ctx = useContext(RouterCtx);
  const items = React.Children.toArray(children);
  for (const child of items) {
    if (!React.isValidElement(child)) continue;
    const { path: pattern, element, index } = child.props || {};
    const check = index ? { matched: ctx.path === "/", params: {} } : matchPath(pattern, ctx.path);
    if (check.matched) {
      return React.createElement(RouterCtx.Provider, { value: { ...ctx, params: check.params } }, element || null);
    }
  }
  return null;
}
export function Route({ element }) { return element || null; }
export function Link({ to, onClick, children, ...rest }) {
  const { navigate } = useContext(RouterCtx);
  return React.createElement("a", {
    href: typeof to === "string" ? "#" + to : "#",
    ...rest,
    onClick: (e) => { e.preventDefault(); if (onClick) onClick(e); navigate(to); },
  }, children);
}
export function NavLink({ to, className, style, children, ...rest }) {
  const { path } = useContext(RouterCtx);
  const target = typeof to === "string" ? to : (to && to.pathname) || "/";
  const isActive = path === target;
  const resolvedClass = typeof className === "function" ? className({ isActive, isPending: false }) : className;
  const resolvedStyle = typeof style === "function" ? style({ isActive, isPending: false }) : style;
  return React.createElement(Link, { to, className: resolvedClass, style: resolvedStyle, ...rest },
    typeof children === "function" ? children({ isActive, isPending: false }) : children
  );
}
export function Navigate({ to }) {
  const { navigate } = useContext(RouterCtx);
  React.useEffect(() => { navigate(to); }, [to]);
  return null;
}
export function Outlet() { return null; }
export function useNavigate() { return useContext(RouterCtx).navigate; }
export function useLocation() { const { path } = useContext(RouterCtx); return { pathname: path, search: "", hash: "", state: null, key: path }; }
export function useParams() { return useContext(RouterCtx).params; }
export function useSearchParams() {
  const [params, setParams] = useState(() => new URLSearchParams());
  return [params, (next) => setParams(new URLSearchParams(next))];
}
`,

  zustand: `
import { useSyncExternalStore } from "react";
export function create(initializer) {
  let state;
  const listeners = new Set();
  const setState = (partial, replace) => {
    const next = typeof partial === "function" ? partial(state) : partial;
    state = replace ? next : Object.assign({}, state, next);
    listeners.forEach((l) => l(state));
  };
  const getState = () => state;
  const subscribe = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };
  state = initializer(setState, getState, { setState, getState, subscribe });
  function useStore(selector = (s) => s) {
    return useSyncExternalStore(subscribe, () => selector(state), () => selector(state));
  }
  useStore.getState = getState;
  useStore.setState = setState;
  useStore.subscribe = subscribe;
  return useStore;
}
export default create;
`,

  "date-fns": `
export function format(date, fmt = "yyyy-MM-dd") {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return fmt
    .replace("yyyy", String(d.getFullYear()))
    .replace("MM", pad(d.getMonth() + 1))
    .replace("dd", pad(d.getDate()))
    .replace("HH", pad(d.getHours()))
    .replace("mm", pad(d.getMinutes()));
}
export function addDays(date, amount) { const d = new Date(date); d.setDate(d.getDate() + amount); return d; }
export function subDays(date, amount) { return addDays(date, -amount); }
export function startOfDay(date) { const d = new Date(date); d.setHours(0, 0, 0, 0); return d; }
export function isSameDay(a, b) { const da = new Date(a), db = new Date(b); return da.toDateString() === db.toDateString(); }
export function isToday(a) { return isSameDay(a, new Date()); }
export function differenceInDays(a, b) { return Math.round((new Date(a) - new Date(b)) / 86400000); }
export function parseISO(s) { return new Date(s); }
`,

  recharts: `
import React from "react";
export function ResponsiveContainer({ width = "100%", height = 220, children }) {
  return React.createElement("div", { style: { width, height: typeof height === "number" ? height + "px" : height, minHeight: "180px", position: "relative" } }, children);
}
function SimpleBars({ data = [], children }) {
  const items = Array.isArray(data) ? data.slice(0, 10) : [];
  const childArr = React.Children.toArray(children);
  const series = childArr.find((c) => c && c.props && c.props.dataKey);
  const valKey = (series && series.props.dataKey) || (items[0] ? Object.keys(items[0]).find((k) => typeof items[0][k] === "number") : null);
  const labelKey = (items[0] ? Object.keys(items[0]).find((k) => typeof items[0][k] === "string") : null);
  const max = Math.max(1, ...items.map((row) => Number(row[valKey]) || 0));
  return React.createElement("div", { className: "flex h-full w-full items-end gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3" },
    items.map((row, idx) => {
      const val = Number(row[valKey]) || 0;
      const pct = Math.max(8, Math.round((val / max) * 100));
      return React.createElement("div", { key: idx, className: "flex flex-1 flex-col items-center justify-end gap-1 h-full" },
        React.createElement("span", { className: "text-[10px] text-slate-500" }, String(val)),
        React.createElement("div", { style: { height: pct + "%", backgroundColor: "var(--color-primary, #087a63)" }, className: "w-full max-w-10 rounded-t-md opacity-85" }),
        React.createElement("span", { className: "truncate text-[10px] text-slate-600 max-w-full" }, labelKey ? String(row[labelKey] || "") : String(idx + 1)),
      );
    })
  );
}
export const BarChart = SimpleBars;
export const LineChart = SimpleBars;
export const AreaChart = SimpleBars;
export const PieChart = ({ children }) => React.createElement("div", { className: "flex h-full w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600" }, children);
export const Pie = ({ data = [] }) => React.createElement("div", { className: "flex flex-wrap justify-center gap-2" }, (data || []).map((d, i) => React.createElement("span", { key: i, className: "rounded-full bg-white px-2.5 py-1 text-xs shadow-xs" }, (d.name || d.label || ("#" + (i + 1))) + ": " + (d.value ?? ""))));
export const Bar = () => null;
export const Line = () => null;
export const Area = () => null;
export const Cell = () => null;
export const XAxis = () => null;
export const YAxis = () => null;
export const Tooltip = () => null;
export const CartesianGrid = () => null;
export const Legend = () => null;
`,

  "@capacitor/core": `
export const Capacitor = {
  isNativePlatform: () => false,
  getPlatform: () => "web",
  isPluginAvailable: () => false,
  convertFileSrc: (filePath) => String(filePath ?? ""),
};
export function registerPlugin(_name, opts) { return opts?.web ? opts.web() : {}; }
`,
  "@capacitor/preferences": `
const mem = new Map();
export const Preferences = {
  async get({ key }) { return { value: mem.has(key) ? mem.get(key) : null }; },
  async set({ key, value }) { mem.set(key, String(value)); },
  async remove({ key }) { mem.delete(key); },
  async clear() { mem.clear(); },
  async keys() { return { keys: [...mem.keys()] }; },
};
`,
  "@capacitor/haptics": `export const Haptics = { impact: async () => {}, notification: async () => {}, vibrate: async () => {} }; export const ImpactStyle = { Heavy: "HEAVY", Medium: "MEDIUM", Light: "LIGHT" }; export const NotificationType = { Success: "SUCCESS", Warning: "WARNING", Error: "ERROR" };`,
  "@capacitor/share": `export const Share = { share: async () => ({}), canShare: async () => ({ value: true }) };`,
  "@capacitor/camera": `export const Camera = { getPhoto: async () => ({ dataUrl: "" }) }; export const CameraResultType = { DataUrl: "dataUrl", Uri: "uri", Base64: "base64" }; export const CameraSource = { Prompt: "PROMPT", Camera: "CAMERA", Photos: "PHOTOS" }; export const CameraDirection = { Rear: "REAR", Front: "FRONT" };`,
  "@capacitor/local-notifications": `export const LocalNotifications = { schedule: async () => ({ notifications: [] }), requestPermissions: async () => ({ display: "granted" }) };`,
  "@fontsource-variable/vazirmatn": `export {};`,
  phaser: `
function toHexColor(c) {
  if (typeof c === "number") return "#" + (c >>> 0).toString(16).padStart(6, "0");
  return String(c || "#ffffff");
}
function attachCommonMethods(obj) {
  obj.alpha = obj.alpha ?? 1;
  obj.depth = obj.depth ?? 0;
  obj.scaleX = obj.scaleX ?? 1;
  obj.scaleY = obj.scaleY ?? 1;
  obj.rotation = obj.rotation ?? 0;
  obj._handlers = obj._handlers || {};
  obj.setPosition = function (nx, ny) { this.x = nx; if (ny !== undefined) this.y = ny; return this; };
  obj.setOrigin = function (ox = 0.5, oy = ox) { this.originX = ox; this.originY = oy; return this; };
  obj.setScale = function (sx = 1, sy = sx) { this.scaleX = sx; this.scaleY = sy; return this; };
  obj.setAlpha = function (a = 1) { this.alpha = a; return this; };
  obj.setDepth = function (d = 0) { this.depth = d; return this; };
  obj.setVisible = function (v = true) { this.visible = Boolean(v); return this; };
  obj.setRotation = function (r = 0) { this.rotation = r; return this; };
  obj.setAngle = function (deg = 0) { this.rotation = (deg * Math.PI) / 180; return this; };
  obj.setScrollFactor = function () { return this; };
  obj.setStrokeStyle = function (w, c, a = 1) { this.strokeWidth = w; this.strokeColor = c; this.strokeAlpha = a; return this; };
  obj.setFillStyle = function (c, a) { this.fillColor = c; if (a !== undefined) this.alpha = a; return this; };
  obj.setInteractive = function () { this._interactive = true; return this; };
  obj.on = function (ev, cb) { (this._handlers[ev] = this._handlers[ev] || []).push(cb); return this; };
  obj.off = function (ev, cb) { if (!this._handlers[ev]) return this; this._handlers[ev] = cb ? this._handlers[ev].filter((f) => f !== cb) : []; return this; };
  obj.destroy = function () { this._destroyed = true; };
  return obj;
}
function createGraphicsObject() {
  const obj = attachCommonMethods({
    kind: "graphics",
    x: 0,
    y: 0,
    visible: true,
    _cmds: [],
    _fillColor: 0xffffff,
    _fillAlpha: 1,
    _lineWidth: 1,
    _lineColor: 0xffffff,
    _lineAlpha: 1,
  });
  obj.clear = function () { this._cmds = []; return this; };
  obj.fillStyle = function (color, alpha = 1) { this._fillColor = color; this._fillAlpha = alpha; return this; };
  obj.lineStyle = function (width, color, alpha = 1) { this._lineWidth = width; this._lineColor = color; this._lineAlpha = alpha; return this; };
  obj.fillRect = function (x, y, w, h) { this._cmds.push({ op: "fillRect", x, y, w, h, color: this._fillColor, alpha: this._fillAlpha }); return this; };
  obj.strokeRect = function (x, y, w, h) { this._cmds.push({ op: "strokeRect", x, y, w, h, width: this._lineWidth, color: this._lineColor, alpha: this._lineAlpha }); return this; };
  obj.fillRoundedRect = function (x, y, w, h, r = 8) { this._cmds.push({ op: "fillRoundedRect", x, y, w, h, r, color: this._fillColor, alpha: this._fillAlpha }); return this; };
  obj.strokeRoundedRect = function (x, y, w, h, r = 8) { this._cmds.push({ op: "strokeRoundedRect", x, y, w, h, r, width: this._lineWidth, color: this._lineColor, alpha: this._lineAlpha }); return this; };
  obj.fillCircle = function (x, y, r) { this._cmds.push({ op: "fillCircle", x, y, r, color: this._fillColor, alpha: this._fillAlpha }); return this; };
  obj.strokeCircle = function (x, y, r) { this._cmds.push({ op: "strokeCircle", x, y, r, width: this._lineWidth, color: this._lineColor, alpha: this._lineAlpha }); return this; };
  obj.lineBetween = function (x1, y1, x2, y2) { this._cmds.push({ op: "line", x1, y1, x2, y2, width: this._lineWidth, color: this._lineColor, alpha: this._lineAlpha }); return this; };
  obj.fillTriangle = function (x0, y0, x1, y1, x2, y2) { this._cmds.push({ op: "fillTriangle", x0, y0, x1, y1, x2, y2, color: this._fillColor, alpha: this._fillAlpha }); return this; };
  obj.beginPath = function () { this._cmds.push({ op: "beginPath" }); return this; };
  obj.moveTo = function (x, y) { this._cmds.push({ op: "moveTo", x, y }); return this; };
  obj.lineTo = function (x, y) { this._cmds.push({ op: "lineTo", x, y }); return this; };
  obj.closePath = function () { this._cmds.push({ op: "closePath" }); return this; };
  obj.strokePath = function () { this._cmds.push({ op: "strokePath", width: this._lineWidth, color: this._lineColor, alpha: this._lineAlpha }); return this; };
  obj.fillPath = function () { this._cmds.push({ op: "fillPath", color: this._fillColor, alpha: this._fillAlpha }); return this; };
  return obj;
}
export const AUTO = 0;
export const CANVAS = 1;
export const WEBGL = 2;
export const Scale = { FIT: 3, NONE: 0, CENTER_BOTH: 1, RESIZE: 5, ENVELOP: 4, WIDTH_CONTROLS_HEIGHT: 1, HEIGHT_CONTROLS_WIDTH: 2 };
export const Math = {
  Between: (min, max) => globalThis.Math.floor(globalThis.Math.random() * (max - min + 1)) + min,
  FloatBetween: (min, max) => globalThis.Math.random() * (max - min) + min,
  Clamp: (v, min, max) => globalThis.Math.max(min, globalThis.Math.min(max, v)),
  DegToRad: (d) => (d * globalThis.Math.PI) / 180,
  RadToDeg: (r) => (r * 180) / globalThis.Math.PI,
  Distance: { Between: (x1, y1, x2, y2) => globalThis.Math.hypot(x2 - x1, y2 - y1) },
};
export const Input = {
  Keyboard: {
    KeyCodes: { SPACE: 32, LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13, ESC: 27, W: 87, A: 65, S: 83, D: 68 },
  },
};
export class Scene {
  constructor(config) {
    this.key = typeof config === "string" ? config : (config && config.key) || "MainScene";
    this._objects = [];
    this._timers = [];
    this._pointerHandlers = [];
    this._keyHandlers = [];
    this._eventBus = {};
    this._registryData = new Map();
    this.scale = { width: 480, height: 320 };
    this.events = {
      on: (ev, cb) => { (this._eventBus[ev] = this._eventBus[ev] || []).push(cb); },
      off: (ev, cb) => { if (this._eventBus[ev]) this._eventBus[ev] = cb ? this._eventBus[ev].filter((f) => f !== cb) : []; },
      emit: (ev, ...args) => { for (const cb of this._eventBus[ev] || []) cb(...args); },
    };
    this.registry = {
      get: (k) => this._registryData.get(k),
      set: (k, v) => { this._registryData.set(k, v); },
    };
    this.sound = { play: () => {}, add: () => ({ play() {}, stop() {}, setVolume() {} }) };
    this.load = { image: () => {}, spritesheet: () => {}, audio: () => {}, on: () => {} };
    this.tweens = {
      add: (cfg = {}) => {
        const targets = Array.isArray(cfg.targets) ? cfg.targets : cfg.targets ? [cfg.targets] : [];
        for (const t of targets) {
          if (!t || typeof t !== "object") continue;
          for (const k of ["x", "y", "alpha", "scaleX", "scaleY", "rotation"]) {
            if (typeof cfg[k] === "number") t[k] = cfg[k];
          }
          if (typeof cfg.scale === "number") { t.scaleX = cfg.scale; t.scaleY = cfg.scale; }
        }
        if (typeof cfg.onComplete === "function") setTimeout(() => cfg.onComplete(), Math.Clamp(Number(cfg.duration) || 16, 0, 500));
        return { stop() {}, remove() {} };
      },
    };
    this.cameras = {
      main: {
        width: 480,
        height: 320,
        setBackgroundColor: (c) => { if (this.game) this.game.bg = toHexColor(c); },
        shake: () => {},
        flash: () => {},
      },
    };
    this.add = {
      graphics: () => {
        const obj = createGraphicsObject();
        this._objects.push(obj);
        return obj;
      },
      rectangle: (x, y, w, h, fillColor, alpha = 1) => {
        const obj = attachCommonMethods({ kind: "rect", x, y, width: w, height: h, fillColor, alpha, visible: true });
        this._objects.push(obj);
        return obj;
      },
      circle: (x, y, radius, fillColor, alpha = 1) => {
        const obj = attachCommonMethods({ kind: "circle", x, y, radius, fillColor, alpha, visible: true });
        this._objects.push(obj);
        return obj;
      },
      ellipse: (x, y, w, h, fillColor, alpha = 1) => {
        const obj = attachCommonMethods({ kind: "circle", x, y, radius: globalThis.Math.max(w || 10, h || 10) / 2, fillColor, alpha, visible: true });
        this._objects.push(obj);
        return obj;
      },
      line: (x, y, x1, y1, x2, y2, strokeColor = 0xffffff, alpha = 1) => {
        const g = createGraphicsObject();
        g.x = x || 0; g.y = y || 0;
        g.lineStyle(2, strokeColor, alpha);
        g.lineBetween(x1, y1, x2, y2);
        this._objects.push(g);
        return g;
      },
      text: (x, y, text, style = {}) => {
        const obj = attachCommonMethods({
          kind: "text",
          x,
          y,
          text: Array.isArray(text) ? text.join("\\n") : String(text),
          style,
          originX: 0,
          originY: 0,
          visible: true,
          setText(t) { this.text = Array.isArray(t) ? t.join("\\n") : String(t); return this; },
          setColor(c) { this.style = { ...this.style, color: c }; return this; },
        });
        this._objects.push(obj);
        return obj;
      },
      container: (x = 0, y = 0, children = []) => {
        const obj = attachCommonMethods({
          kind: "container",
          x,
          y,
          visible: true,
          list: Array.isArray(children) ? [...children] : [],
          add(child) {
            const items = Array.isArray(child) ? child : [child];
            for (const c of items) this.list.push(c);
            return this;
          },
        });
        this._objects.push(obj);
        return obj;
      },
      zone: (x = 0, y = 0, w = 10, h = 10) => {
        const obj = attachCommonMethods({ kind: "zone", x, y, width: w, height: h, visible: false });
        this._objects.push(obj);
        return obj;
      },
      image: (x = 0, y = 0) => {
        const obj = attachCommonMethods({ kind: "rect", x, y, width: 32, height: 32, fillColor: 0x38bdf8, alpha: 0.85, visible: true });
        this._objects.push(obj);
        return obj;
      },
      sprite: (x = 0, y = 0) => {
        const obj = attachCommonMethods({ kind: "circle", x, y, radius: 16, fillColor: 0x38bdf8, alpha: 0.9, visible: true });
        this._objects.push(obj);
        return obj;
      },
      group: () => ({
        children: [],
        add(child) { this.children.push(child); return this; },
        clear() { this.children = []; return this; },
        getChildren() { return this.children; },
      }),
    };
    this.input = {
      on: (ev, cb) => { if (ev === "pointerdown") this._pointerHandlers.push(cb); },
      keyboard: {
        on: (ev, cb) => { this._keyHandlers.push({ ev, cb }); },
        addKey: () => ({ isDown: false, on() {} }),
        createCursorKeys: () => ({ left: { isDown: false }, right: { isDown: false }, up: { isDown: false }, down: { isDown: false }, space: { isDown: false } }),
      },
    };
    this.time = {
      delayedCall: (delay, callback) => this.time.addEvent({ delay, callback, loop: false }),
      addEvent: (cfg) => {
        const entry = { delay: cfg.delay || 1000, elapsed: 0, loop: Boolean(cfg.loop), cb: cfg.callback, removed: false, remove() { this.removed = true; } };
        this._timers.push(entry);
        return entry;
      },
    };
  }
}
function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const rad = globalThis.Math.min(r || 0, globalThis.Math.abs(w) / 2, globalThis.Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}
export class Game {
  constructor(config = {}) {
    this.config = config;
    const parent = typeof config.parent === "string" ? document.getElementById(config.parent) : config.parent;
    const width = config.width || 480;
    const height = config.height || 320;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.style.width = "100%";
    canvas.style.height = "auto";
    canvas.style.display = "block";
    canvas.style.borderRadius = "12px";
    canvas.style.touchAction = "manipulation";
    if (parent) { parent.innerHTML = ""; parent.appendChild(canvas); }
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.bg = config.backgroundColor || "#0f172a";
    const sceneDef = Array.isArray(config.scene) ? config.scene[0] : config.scene;
    let sceneInstance;
    if (typeof sceneDef === "function") {
      sceneInstance = new sceneDef();
    } else {
      sceneInstance = new Scene("Main");
      if (sceneDef && typeof sceneDef === "object") {
        sceneInstance.preload = sceneDef.preload;
        sceneInstance.create = sceneDef.create;
        sceneInstance.update = sceneDef.update;
      }
    }
    sceneInstance.scale = { width, height };
    if (sceneInstance.cameras && sceneInstance.cameras.main) {
      sceneInstance.cameras.main.width = width;
      sceneInstance.cameras.main.height = height;
    }
    this.sceneInstance = sceneInstance;
    const scenes = [sceneInstance];
    this.scene = {
      scenes,
      keys: { [sceneInstance.key || "Main"]: sceneInstance },
      getScene: (k) => (k ? scenes.find((s) => s.key === k) || sceneInstance : sceneInstance),
      start: () => {
        if (typeof sceneInstance.create === "function") sceneInstance.create();
      },
      restart: () => {
        sceneInstance._objects = [];
        sceneInstance._timers = [];
        if (typeof sceneInstance.create === "function") sceneInstance.create();
      },
      stop: () => {},
      pause: () => {},
      resume: () => {},
    };
    sceneInstance.game = this;
    sceneInstance.scene = {
      restart: () => this.scene.restart(),
      start: () => this.scene.start(),
      stop: () => {},
      pause: () => {},
      resume: () => {},
      launch: () => {},
      get: (k) => this.scene.getScene(k),
    };
    this._onPointer = (e) => {
      const rect = canvas.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / globalThis.Math.max(1, rect.width)) * width;
      const y = ((e.clientY - rect.top) / globalThis.Math.max(1, rect.height)) * height;
      const ptr = { x, y };
      for (const cb of sceneInstance._pointerHandlers) cb(ptr);
      for (let i = sceneInstance._objects.length - 1; i >= 0; i--) {
        const o = sceneInstance._objects[i];
        if (!o || o._destroyed || !o._interactive || !o._handlers?.pointerdown?.length) continue;
        let hit = false;
        if (o.kind === "circle") {
          hit = globalThis.Math.hypot(x - o.x, y - o.y) <= (o.radius || 16);
        } else if (o.kind === "rect" || o.kind === "zone") {
          const hw = (o.width || 32) / 2;
          const hh = (o.height || 32) / 2;
          hit = x >= o.x - hw && x <= o.x + hw && y >= o.y - hh && y <= o.y + hh;
        } else if (o.kind === "text") {
          hit = globalThis.Math.abs(x - o.x) <= 60 && globalThis.Math.abs(y - o.y) <= 20;
        }
        if (hit) {
          for (const cb of o._handlers.pointerdown) cb(ptr);
          break;
        }
      }
    };
    this._onKeyDown = (e) => {
      for (const h of sceneInstance._keyHandlers) {
        if (h.ev === "keydown" || h.ev === "keydown-" + e.code.toUpperCase() || (h.ev === "keydown-SPACE" && e.code === "Space")) {
          h.cb(e);
        }
      }
    };
    canvas.addEventListener("pointerdown", this._onPointer);
    window.addEventListener("keydown", this._onKeyDown);
    if (typeof sceneInstance.preload === "function") sceneInstance.preload();
    if (typeof sceneInstance.create === "function") sceneInstance.create();
    this._destroyed = false;
    let last = performance.now();
    const tick = (now) => {
      if (this._destroyed) return;
      const dt = globalThis.Math.min(50, globalThis.Math.max(0, now - last));
      last = now;
      for (const t of sceneInstance._timers) {
        if (t.removed) continue;
        t.elapsed += dt;
        if (t.elapsed >= t.delay) {
          t.elapsed = 0;
          if (!t.loop) t.removed = true;
          if (typeof t.cb === "function") t.cb();
        }
      }
      if (typeof sceneInstance.update === "function") sceneInstance.update(now, dt);
      const ctx = this.ctx;
      if (ctx) {
        ctx.fillStyle = this.bg;
        ctx.fillRect(0, 0, width, height);
        sceneInstance._objects = sceneInstance._objects.filter((o) => !o._destroyed);
        const ordered = [...sceneInstance._objects].sort((a, b) => (a.depth || 0) - (b.depth || 0));
        for (const o of ordered) {
          if (!o.visible) continue;
          ctx.save();
          ctx.globalAlpha = o.alpha ?? 1;
          if (o.kind === "graphics") {
            ctx.translate(o.x || 0, o.y || 0);
            for (const c of o._cmds || []) {
              if (c.op === "fillRect") {
                ctx.globalAlpha = (o.alpha ?? 1) * (c.alpha ?? 1);
                ctx.fillStyle = toHexColor(c.color);
                ctx.fillRect(c.x, c.y, c.w, c.h);
              } else if (c.op === "strokeRect") {
                ctx.globalAlpha = (o.alpha ?? 1) * (c.alpha ?? 1);
                ctx.lineWidth = c.width || 1;
                ctx.strokeStyle = toHexColor(c.color);
                ctx.strokeRect(c.x, c.y, c.w, c.h);
              } else if (c.op === "fillRoundedRect") {
                ctx.globalAlpha = (o.alpha ?? 1) * (c.alpha ?? 1);
                ctx.fillStyle = toHexColor(c.color);
                drawRoundedRectPath(ctx, c.x, c.y, c.w, c.h, c.r);
                ctx.fill();
              } else if (c.op === "strokeRoundedRect") {
                ctx.globalAlpha = (o.alpha ?? 1) * (c.alpha ?? 1);
                ctx.lineWidth = c.width || 1;
                ctx.strokeStyle = toHexColor(c.color);
                drawRoundedRectPath(ctx, c.x, c.y, c.w, c.h, c.r);
                ctx.stroke();
              } else if (c.op === "fillCircle") {
                ctx.globalAlpha = (o.alpha ?? 1) * (c.alpha ?? 1);
                ctx.fillStyle = toHexColor(c.color);
                ctx.beginPath();
                ctx.arc(c.x, c.y, c.r, 0, globalThis.Math.PI * 2);
                ctx.fill();
              } else if (c.op === "strokeCircle") {
                ctx.globalAlpha = (o.alpha ?? 1) * (c.alpha ?? 1);
                ctx.lineWidth = c.width || 1;
                ctx.strokeStyle = toHexColor(c.color);
                ctx.beginPath();
                ctx.arc(c.x, c.y, c.r, 0, globalThis.Math.PI * 2);
                ctx.stroke();
              } else if (c.op === "line") {
                ctx.globalAlpha = (o.alpha ?? 1) * (c.alpha ?? 1);
                ctx.lineWidth = c.width || 1;
                ctx.strokeStyle = toHexColor(c.color);
                ctx.beginPath();
                ctx.moveTo(c.x1, c.y1);
                ctx.lineTo(c.x2, c.y2);
                ctx.stroke();
              } else if (c.op === "fillTriangle") {
                ctx.globalAlpha = (o.alpha ?? 1) * (c.alpha ?? 1);
                ctx.fillStyle = toHexColor(c.color);
                ctx.beginPath();
                ctx.moveTo(c.x0, c.y0);
                ctx.lineTo(c.x1, c.y1);
                ctx.lineTo(c.x2, c.y2);
                ctx.closePath();
                ctx.fill();
              } else if (c.op === "beginPath") {
                ctx.beginPath();
              } else if (c.op === "moveTo") {
                ctx.moveTo(c.x, c.y);
              } else if (c.op === "lineTo") {
                ctx.lineTo(c.x, c.y);
              } else if (c.op === "closePath") {
                ctx.closePath();
              } else if (c.op === "strokePath") {
                ctx.globalAlpha = (o.alpha ?? 1) * (c.alpha ?? 1);
                ctx.lineWidth = c.width || 1;
                ctx.strokeStyle = toHexColor(c.color);
                ctx.stroke();
              } else if (c.op === "fillPath") {
                ctx.globalAlpha = (o.alpha ?? 1) * (c.alpha ?? 1);
                ctx.fillStyle = toHexColor(c.color);
                ctx.fill();
              }
            }
          } else if (o.kind === "rect") {
            ctx.fillStyle = toHexColor(o.fillColor);
            ctx.fillRect(o.x - o.width / 2, o.y - o.height / 2, o.width, o.height);
            if (o.strokeWidth && o.strokeColor !== undefined) {
              ctx.lineWidth = o.strokeWidth;
              ctx.strokeStyle = toHexColor(o.strokeColor);
              ctx.strokeRect(o.x - o.width / 2, o.y - o.height / 2, o.width, o.height);
            }
          } else if (o.kind === "circle") {
            ctx.fillStyle = toHexColor(o.fillColor);
            ctx.beginPath();
            ctx.arc(o.x, o.y, o.radius, 0, globalThis.Math.PI * 2);
            ctx.fill();
            if (o.strokeWidth && o.strokeColor !== undefined) {
              ctx.lineWidth = o.strokeWidth;
              ctx.strokeStyle = toHexColor(o.strokeColor);
              ctx.stroke();
            }
          } else if (o.kind === "text") {
            ctx.fillStyle = o.style?.color || "#f8fafc";
            ctx.font = (o.style?.fontStyle || "700") + " " + (o.style?.fontSize || "16px") + " " + (o.style?.fontFamily || "Vazirmatn, sans-serif");
            ctx.textAlign = o.originX === 0.5 ? "center" : o.originX === 1 ? "right" : "left";
            ctx.textBaseline = o.originY === 0.5 ? "middle" : "top";
            ctx.fillText(o.text, o.x, o.y);
          }
          ctx.restore();
        }
      }
      this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
  }
  destroy() {
    this._destroyed = true;
    if (this._raf) cancelAnimationFrame(this._raf);
    this.canvas.removeEventListener("pointerdown", this._onPointer);
    window.removeEventListener("keydown", this._onKeyDown);
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
  }
}
const Phaser = { AUTO, CANVAS, WEBGL, Scale, Math, Input, Scene, Game };
export default Phaser;
`,
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Extracts potential Tailwind CSS utility class candidates from generated source files. */
export function extractTailwindCandidates(files: GeneratedFile[]): string[] {
  const candidates = new Set<string>();
  const tokenRe = /[A-Za-z0-9_!:/[\]()#%.+-]+/g;
  for (const file of files) {
    if (!/\.(tsx?|jsx?|html)$/.test(file.path)) continue;
    for (const match of file.content.matchAll(tokenRe)) {
      const token = match[0];
      if (token.length >= 2 && token.length <= 80) candidates.add(token);
    }
  }
  return [...candidates];
}

async function compilePreviewTailwindCss(
  files: GeneratedFile[],
  spec: AppSpec | null | undefined,
  primaryColor: string,
  rtl: boolean,
): Promise<string> {
  const { palette } = resolveDesignTokens(spec?.designStyle, primaryColor);
  const cssFiles = files.filter((f) => f.path.endsWith(".css") && f.path.startsWith("src/"));
  const indexCss =
    files.find((f) => f.path === "src/index.css")?.content ??
    `@import "tailwindcss";\n@theme { --color-primary: ${palette.primary}; --color-accent: ${palette.accent}; --color-surface: ${palette.surface}; --color-surface-muted: ${palette.mutedSurface}; --color-card: ${palette.card}; --color-border: ${palette.border}; --color-ink: ${palette.text}; --color-ink-muted: ${palette.mutedText}; --font-sans: ${rtl ? '"Vazirmatn", ' : ""}ui-sans-serif, system-ui, sans-serif; }\nbody { background-color: var(--color-surface); color: var(--color-ink); }\n`;
  const extraCss = cssFiles
    .filter((f) => f.path !== "src/index.css")
    .map((f) => f.content.replace(/@import\s+["']tailwindcss["'];?/g, ""))
    .join("\n");

  const combinedInput = `${indexCss}\n${extraCss}`;

  try {
    const tw = (await import("tailwindcss")) as {
      compile: (
        css: string,
        opts: { loadStylesheet: (id: string) => Promise<{ path: string; base: string; content: string }> },
      ) => Promise<{ build: (candidates: string[]) => string }>;
    };
    const baseCss = loadTailwindBaseCss();
    const compiled = await tw.compile(combinedInput, {
      loadStylesheet: async (id: string) => {
        if (id === "tailwindcss") {
          return { path: "tailwindcss/index.css", base: process.cwd(), content: baseCss };
        }
        return { path: id, base: process.cwd(), content: "" };
      },
    });
    const candidates = extractTailwindCandidates(files);
    return compiled.build(candidates);
  } catch {
    // Graceful CSS fallback if Tailwind compilation fails on unusual user CSS
    return `:root { --color-primary: ${primaryColor}; } body { font-family: system-ui, sans-serif; margin: 0; }`;
  }
}

function resolveVirtualFile(fileMap: Map<string, string>, fromPath: string, specifier: string): string | null {
  const clean = specifier.split(/[?#]/)[0] ?? specifier;
  const fromDir = fromPath ? path.posix.dirname(fromPath) : ".";
  const base = path.posix.normalize(path.posix.join(fromDir, clean));
  const candidates = [
    base,
    `${base}.tsx`,
    `${base}.ts`,
    `${base}.jsx`,
    `${base}.js`,
    `${base}.json`,
    `${base}.css`,
    `${base}/index.tsx`,
    `${base}/index.ts`,
    `${base}/index.jsx`,
    `${base}/index.js`,
  ];
  if (base.endsWith(".js")) {
    const stem = base.slice(0, -3);
    candidates.push(`${stem}.tsx`, `${stem}.ts`);
  }
  for (const c of candidates) {
    if (fileMap.has(c)) return c;
  }
  return null;
}

/**
 * Compiles a generated Web or Capacitor React project completely in-memory into a single
 * zero-CDN, sandboxed HTML document suitable for `<iframe sandbox="allow-scripts" srcDoc={html} />`.
 */
export async function buildLivePreviewHtml(input: {
  files: GeneratedFile[];
  spec?: AppSpec | null;
  template: AppTemplate;
  slug: string;
}): Promise<LivePreviewResult> {
  const warnings: string[] = [];

  if (input.template === "expo") {
    return { ok: false, reason: "native-expo", warnings };
  }
  if (!input.files.length) {
    return { ok: false, reason: "no-files", warnings };
  }

  let esbuild: typeof esbuildTypes;
  try {
    esbuild = requireFromHere("esbuild") as typeof esbuildTypes;
  } catch {
    return { ok: false, reason: "compiler-unavailable", warnings, error: "Preview bundler is unavailable" };
  }

  const fileMap = new Map<string, string>();
  for (const file of input.files) {
    // Never expose server/db files into client browser preview
    if (file.path.startsWith("server/") || file.path.startsWith("db/") || file.path.startsWith("api/")) continue;
    fileMap.set(file.path, file.content);
  }

  if (!fileMap.has("src/App.tsx")) {
    return { ok: false, reason: "no-files", warnings, error: "فایل src/App.tsx پیدا نشد." };
  }

  // Override src/lib/api.ts in preview so full-stack apps cleanly enter their offline/demo state
  // instead of hitting blocked network requests inside the strict sandbox CSP.
  fileMap.set(
    "src/lib/api.ts",
    `export const API_URL = "";
export const API_AVAILABLE = false;
export async function apiFetch() {
  throw new Error("در حالت پیش‌نمایش زنده، برنامه با داده‌های نمونه نمایش داده می‌شود.");
}
`,
  );

  // Synthetic preview entry with React ErrorBoundary + parent notification
  const entrySource = `
import React from "react";
import { createRoot } from "react-dom/client";
import App from "./src/App";

class PreviewBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) {
    try { window.parent.postMessage({ type: "idea2app-preview-error", message: String(error && error.message || error) }, "*"); } catch {}
  }
  render() {
    if (this.state.error) {
      return React.createElement("div", {
        style: { padding: "24px", fontFamily: "system-ui, sans-serif", direction: "rtl", textAlign: "center" }
      },
        React.createElement("h3", { style: { fontWeight: 700, marginBottom: "8px", color: "#b91c1c" } }, "خطا در اجرای پیش‌نمایش زنده"),
        React.createElement("p", { style: { fontSize: "13px", color: "#475569" } }, String(this.state.error && this.state.error.message || this.state.error))
      );
    }
    return this.props.children;
  }
}

const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(
    React.createElement(PreviewBoundary, null, React.createElement(App))
  );
  try { window.parent.postMessage({ type: "idea2app-preview-ready" }, "*"); } catch {}
}
`;

  const virtualPlugin: esbuildTypes.Plugin = {
    name: "idea2app-virtual-preview",
    setup(build) {
      build.onResolve({ filter: /^__preview_entry__$/ }, () => ({
        path: "__preview_entry__",
        namespace: "preview-virtual",
      }));

      build.onResolve({ filter: /.*/ }, (args) => {
        // Resolve relative imports strictly inside the virtual project map
        if (args.namespace === "preview-virtual" && (args.path.startsWith("./") || args.path.startsWith("../"))) {
          const from = args.importer === "__preview_entry__" ? "" : args.importer;
          const resolved = resolveVirtualFile(fileMap, from, args.path);
          if (!resolved) {
            return { errors: [{ text: `Missing relative file "${args.path}" imported from "${args.importer}"` }] };
          }
          if (resolved.endsWith(".css")) {
            return { path: resolved, namespace: "preview-empty-css" };
          }
          return { path: resolved, namespace: "preview-virtual" };
        }

        // Virtual browser shims for allowed third-party packages
        if (Object.hasOwn(VIRTUAL_SHIMS, args.path)) {
          return { path: args.path, namespace: "preview-shim" };
        }

        // Allow strictly react / react-dom / scheduler from host node_modules
        if (ALLOWED_HOST_PACKAGES.has(args.path) || args.namespace === "file") {
          if (args.namespace === "preview-virtual" && !ALLOWED_HOST_PACKAGES.has(args.path)) {
            return {
              errors: [
                {
                  text: `Package "${args.path}" is not available in the sandboxed live preview.`,
                },
              ],
            };
          }
          return undefined;
        }

        return {
          errors: [
            {
              text: `Disallowed or unsupported import "${args.path}" in sandboxed live preview.`,
            },
          ],
        };
      });

      build.onLoad({ filter: /.*/, namespace: "preview-empty-css" }, () => ({
        contents: "",
        loader: "js",
      }));

      const dynamicLucideShim = buildLucideShimSource(collectLucideIconImports(fileMap));
      build.onLoad({ filter: /.*/, namespace: "preview-shim" }, (args) => ({
        contents: args.path === "lucide-react" ? dynamicLucideShim : VIRTUAL_SHIMS[args.path] ?? "export {};",
        loader: "js",
        resolveDir: process.cwd(),
      }));

      build.onLoad({ filter: /.*/, namespace: "preview-virtual" }, (args) => {
        if (args.path === "__preview_entry__") {
          return { contents: entrySource, loader: "jsx", resolveDir: process.cwd() };
        }
        const content = fileMap.get(args.path);
        if (content === undefined) {
          return { errors: [{ text: `Virtual file not found: ${args.path}` }] };
        }
        const ext = path.posix.extname(args.path).toLowerCase();
        const loader: esbuildTypes.Loader =
          ext === ".tsx"
            ? "tsx"
            : ext === ".ts"
              ? "ts"
              : ext === ".jsx"
                ? "jsx"
                : ext === ".json"
                  ? "json"
                  : "js";
        return { contents: content, loader, resolveDir: process.cwd() };
      });
    },
  };

  let bundledJs = "";
  try {
    const out = await esbuild.build({
      entryPoints: ["__preview_entry__"],
      bundle: true,
      write: false,
      format: "iife",
      platform: "browser",
      target: ["es2020"],
      jsx: "automatic",
      minify: true,
      define: {
        "process.env.NODE_ENV": '"production"',
        "import.meta.env.VITE_API_URL": '""',
      },
      plugins: [virtualPlugin],
    });
    bundledJs = out.outputFiles?.[0]?.text ?? "";
    if (!bundledJs) {
      return { ok: false, reason: "compile-error", warnings, error: "خروجی پیش‌نمایش خالی بود." };
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      reason: "compile-error",
      warnings,
      error: msg.slice(0, 600),
    };
  }

  const rtl = (input.spec?.language ?? "fa") === "fa";
  const primaryColor = input.spec?.primaryColor ?? "#087a63";
  const appTitle = input.spec?.appName ?? input.slug;
  const compiledCss = await compilePreviewTailwindCss(input.files, input.spec, primaryColor, rtl);

  // Safe in-memory storage shim because `sandbox="allow-scripts"` runs in an opaque null origin
  // where native window.localStorage throws SecurityError.
  const preamble = `
(function(){
  var mem = Object.create(null);
  var store = {
    getItem: function(k){ return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
    setItem: function(k, v){ mem[String(k)] = String(v); },
    removeItem: function(k){ delete mem[String(k)]; },
    clear: function(){ mem = Object.create(null); },
    key: function(i){ return Object.keys(mem)[i] || null; },
    get length(){ return Object.keys(mem).length; }
  };
  try { window.localStorage.getItem("__probe__"); } catch (e) {
    try { Object.defineProperty(window, "localStorage", { value: store, configurable: true }); } catch (_) {}
  }
  try { window.sessionStorage.getItem("__probe__"); } catch (e) {
    try { Object.defineProperty(window, "sessionStorage", { value: store, configurable: true }); } catch (_) {}
  }
  window.addEventListener("error", function(ev){
    try { window.parent.postMessage({ type: "idea2app-preview-error", message: String(ev && ev.message || "Runtime error") }, "*"); } catch (_) {}
  });
  window.addEventListener("unhandledrejection", function(ev){
    try { window.parent.postMessage({ type: "idea2app-preview-error", message: String(ev && ev.reason || "Promise error") }, "*"); } catch (_) {}
  });

  // Dormant Click-to-Edit Element Inspector (activated only on parent postMessage)
  var selectMode = false;
  var hoverBox = null;
  var hoverBadge = null;
  var lastEl = null;

  var TAG_LABELS = {
    header: "هدر بالای صفحه",
    nav: "نوار ناوبری",
    main: "محتوای اصلی",
    section: "بخش صفحه",
    article: "کارت / مطلب",
    aside: "ستون کناری",
    footer: "فوتر پایین صفحه",
    form: "فرم",
    button: "دکمه",
    a: "لینک",
    h1: "عنوان اصلی",
    h2: "عنوان بخش",
    h3: "زیرعنوان",
    p: "متن",
    input: "فیلد ورودی",
    textarea: "کادر متن",
    select: "لیست انتخاب",
    table: "جدول",
    ul: "فهرست",
    li: "آیتم فهرست",
    img: "تصویر",
    div: "بخش"
  };

  function ensureOverlay() {
    if (hoverBox) return;
    hoverBox = document.createElement("div");
    hoverBox.id = "__idea2app_hover_box__";
    hoverBox.style.cssText = "position:fixed;z-index:2147483646;pointer-events:none;border:2px solid #4f46e5;background:rgba(79,70,229,0.10);border-radius:8px;transition:all 60ms ease;display:none;box-shadow:0 0 0 2px rgba(255,255,255,0.85);";
    hoverBadge = document.createElement("div");
    hoverBadge.id = "__idea2app_hover_badge__";
    hoverBadge.style.cssText = "position:fixed;z-index:2147483647;pointer-events:none;background:#4f46e5;color:#fff;font-size:11px;font-weight:700;padding:3px 8px;border-radius:6px;white-space:nowrap;max-width:260px;overflow:hidden;text-overflow:ellipsis;direction:rtl;display:none;box-shadow:0 4px 12px rgba(0,0,0,0.18);";
    document.documentElement.appendChild(hoverBox);
    document.documentElement.appendChild(hoverBadge);
  }

  function hideOverlay() {
    if (hoverBox) hoverBox.style.display = "none";
    if (hoverBadge) hoverBadge.style.display = "none";
    lastEl = null;
  }

  function pickTarget(raw) {
    if (!raw || raw.nodeType !== 1) return null;
    var root = document.getElementById("root");
    if (!root || !root.contains(raw) || raw === root) return null;
    var el = raw;
    // Promote SVG internals or inline spans inside buttons/links to their clickable owner
    while (el && el !== root) {
      var tag = el.tagName ? el.tagName.toLowerCase() : "";
      if (tag === "svg" || tag === "path" || tag === "circle" || tag === "rect" || tag === "line" || tag === "polyline" || tag === "polygon") {
        el = el.parentElement;
        continue;
      }
      if (tag === "span" && el.parentElement && /^(button|a|h1|h2|h3|label)$/i.test(el.parentElement.tagName)) {
        el = el.parentElement;
        continue;
      }
      break;
    }
    if (!el || el === root) return null;
    return el;
  }

  function cleanText(str, max) {
    return String(str || "").replace(/\\s+/g, " ").trim().slice(0, max);
  }

  function describeElement(el) {
    var tag = (el.tagName || "div").toLowerCase();
    var text = cleanText(el.innerText || el.textContent || el.getAttribute("aria-label") || el.getAttribute("placeholder") || "", 160);
    var baseLabel = TAG_LABELS[tag] || ("بخش " + tag);
    var shortSnippet = text.length > 36 ? text.slice(0, 36) + "…" : text;
    var label = shortSnippet ? baseLabel + " «" + shortSnippet + "»" : baseLabel;

    // Nearest semantic ancestor / heading hint
    var sectionHint = "";
    var cur = el.parentElement;
    var root = document.getElementById("root");
    while (cur && cur !== root) {
      var cTag = (cur.tagName || "").toLowerCase();
      if (/^(header|nav|section|article|aside|footer|form|main)$/.test(cTag)) {
        var heading = cur.querySelector("h1,h2,h3,h4");
        var hText = heading ? cleanText(heading.textContent, 60) : "";
        sectionHint = hText ? (TAG_LABELS[cTag] || cTag) + ": " + hText : (TAG_LABELS[cTag] || cTag);
        break;
      }
      cur = cur.parentElement;
    }

    // Compact DOM selector breadcrumb
    var parts = [];
    var node = el;
    while (node && node !== root && parts.length < 4) {
      var t = (node.tagName || "").toLowerCase();
      if (node.id && !/^__idea2app/.test(node.id)) {
        parts.unshift(t + "#" + node.id.slice(0, 32));
        break;
      }
      var parent = node.parentElement;
      if (parent) {
        var siblings = Array.prototype.filter.call(parent.children, function(ch){ return ch.tagName === node.tagName; });
        var idx = siblings.length > 1 ? ":nth-of-type(" + (siblings.indexOf(node) + 1) + ")" : "";
        parts.unshift(t + idx);
      } else {
        parts.unshift(t);
      }
      node = parent;
    }
    var classes = typeof el.className === "string" ? cleanText(el.className, 160) : "";

    return {
      tag: tag,
      label: label.slice(0, 120),
      text: text,
      selector: parts.join(" > ").slice(0, 180),
      sectionHint: sectionHint.slice(0, 120),
      classes: classes
    };
  }

  function positionOverlay(el) {
    ensureOverlay();
    var r = el.getBoundingClientRect();
    if (!r || (r.width < 2 && r.height < 2)) {
      hideOverlay();
      return;
    }
    hoverBox.style.display = "block";
    hoverBox.style.top = Math.max(0, r.top - 2) + "px";
    hoverBox.style.left = Math.max(0, r.left - 2) + "px";
    hoverBox.style.width = (r.width + 4) + "px";
    hoverBox.style.height = (r.height + 4) + "px";

    var info = describeElement(el);
    hoverBadge.textContent = info.label;
    hoverBadge.style.display = "block";
    var badgeTop = r.top > 30 ? r.top - 28 : Math.min(window.innerHeight - 28, r.bottom + 6);
    var badgeLeft = Math.max(8, Math.min(window.innerWidth - 220, r.left));
    hoverBadge.style.top = badgeTop + "px";
    hoverBadge.style.left = badgeLeft + "px";
  }

  function setSelectMode(enabled) {
    selectMode = Boolean(enabled);
    document.documentElement.style.cursor = selectMode ? "crosshair" : "";
    if (!selectMode) hideOverlay();
  }

  window.addEventListener("message", function(ev) {
    if (!ev || !ev.data || typeof ev.data !== "object") return;
    if (ev.data.type === "idea2app-preview-select-mode") {
      setSelectMode(Boolean(ev.data.enabled));
    }
  });

  document.addEventListener("mousemove", function(ev) {
    if (!selectMode) return;
    var el = pickTarget(ev.target);
    if (!el) { hideOverlay(); return; }
    if (el !== lastEl) {
      lastEl = el;
      positionOverlay(el);
    }
  }, true);

  document.addEventListener("mouseleave", function() {
    if (selectMode) hideOverlay();
  }, true);

  window.addEventListener("scroll", function() {
    if (selectMode && lastEl) positionOverlay(lastEl);
  }, true);

  document.addEventListener("click", function(ev) {
    if (!selectMode) return;
    var el = pickTarget(ev.target);
    if (!el) return;
    ev.preventDefault();
    ev.stopPropagation();
    var target = describeElement(el);
    setSelectMode(false);
    try {
      window.parent.postMessage({ type: "idea2app-preview-element-selected", target: target }, "*");
    } catch (_) {}
  }, true);

  document.addEventListener("keydown", function(ev) {
    if (!selectMode) return;
    if (ev.key === "Escape") {
      setSelectMode(false);
      try { window.parent.postMessage({ type: "idea2app-preview-select-mode-exit" }, "*"); } catch (_) {}
    }
  }, true);

  // Live Preview Console bridge (forwards bounded error/warn/log messages to the parent Studio console)
  var origConsole = {
    error: typeof console !== "undefined" && console.error ? console.error.bind(console) : null,
    warn: typeof console !== "undefined" && console.warn ? console.warn.bind(console) : null,
    log: typeof console !== "undefined" && console.log ? console.log.bind(console) : null
  };
  function formatConsoleArgs(args) {
    var parts = [];
    for (var i = 0; i < args.length; i++) {
      var v = args[i];
      if (v instanceof Error) {
        parts.push(v.message || String(v));
      } else if (typeof v === "object" && v !== null) {
        try { parts.push(JSON.stringify(v)); } catch (_) { parts.push(String(v)); }
      } else {
        parts.push(String(v));
      }
    }
    return parts.join(" ").slice(0, 420);
  }
  ["error", "warn", "log"].forEach(function(level) {
    if (typeof console === "undefined") return;
    console[level] = function() {
      var args = Array.prototype.slice.call(arguments);
      if (origConsole[level]) {
        try { origConsole[level].apply(console, args); } catch (_) {}
      }
      try {
        var msg = formatConsoleArgs(args);
        if (msg) {
          window.parent.postMessage({ type: "idea2app-preview-console", level: level, message: msg }, "*");
        }
      } catch (_) {}
    };
  });
})();
`;

  const safeJs = `${preamble}\n${bundledJs}`.replace(/<\/script/gi, "<\\/script");
  const safeCss = compiledCss.replace(/<\/style/gi, "<\\/style");

  const html = `<!doctype html>
<html lang="${rtl ? "fa" : "en"}" dir="${rtl ? "rtl" : "ltr"}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:;" />
    <title>${escapeHtml(appTitle)}</title>
    <style>${safeCss}
body { font-family: "Vazirmatn", "Vazirmatn Variable", Tahoma, ui-sans-serif, system-ui, sans-serif; }
</style>
  </head>
  <body>
    <div id="root"></div>
    <script>${safeJs}</script>
  </body>
</html>`;

  return {
    ok: true,
    html,
    bundledBytes: Buffer.byteLength(html, "utf8"),
    warnings,
  };
}
