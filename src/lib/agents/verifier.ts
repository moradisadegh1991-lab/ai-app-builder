import { createRequire } from "node:module";
import path from "node:path";
import type tsTypes from "typescript";
import type { AppTemplate } from "../db/schema";
import { buildLivePreviewHtml } from "../preview/bundle";
import type { AppSpec } from "../spec";
import { renderProject, type RenderResult } from "../templates";
import { ALLOWED_LIBRARIES } from "../templates/libraries";
import type { GeneratedFile } from "../templates/types";
import type { Verification } from "./contracts";
import { runVirtualSemanticTypecheck } from "./typecheck";

let cachedTs: typeof tsTypes | null | undefined;

function loadTypeScript(): typeof tsTypes | null {
  if (cachedTs !== undefined) return cachedTs;
  try {
    const req = createRequire(import.meta.url);
    cachedTs = req("typescript") as typeof tsTypes;
  } catch {
    cachedTs = null;
  }
  return cachedTs;
}

const NODE_BUILTINS = new Set([
  "assert",
  "buffer",
  "child_process",
  "crypto",
  "dns",
  "events",
  "fs",
  "fs/promises",
  "http",
  "https",
  "module",
  "net",
  "os",
  "path",
  "perf_hooks",
  "process",
  "querystring",
  "readline",
  "stream",
  "string_decoder",
  "timers",
  "tls",
  "tty",
  "url",
  "util",
  "v8",
  "vm",
  "zlib",
]);

const BASE_TEMPLATE_PACKAGES: Record<AppTemplate, Set<string>> = {
  web: new Set(["react", "react-dom", "tailwindcss", "@fontsource-variable/vazirmatn"]),
  capacitor: new Set([
    "react",
    "react-dom",
    "tailwindcss",
    "@fontsource-variable/vazirmatn",
    "@capacitor/core",
  ]),
  expo: new Set(["react", "react-native", "expo", "expo-status-bar"]),
};

const BACKEND_BASE_PACKAGES = new Set(["hono", "@hono/node-server", "postgres"]);

const CODE_FILE_RE = /\.(tsx?|jsx?)$/;
const IMPORT_FROM_RE =
  /(?:import\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?|export\s+(?:type\s+)?(?:\*|\{[\s\S]*?\})\s+from\s+|import\s*\(\s*)(["'])([^"']+)\1/g;

export interface VerificationIssue {
  severity: "blocking" | "warning";
  category: "syntax" | "imports" | "packages" | "entry" | "backend" | "template" | "security" | "bundle";
  file: string;
  line?: number;
  message: string;
  fix: string;
}

const FA_HELPER_ALIASES: Record<string, string> = {
  formatPrice: "formatToman",
  formatCurrency: "formatToman",
  formatMoney: "formatToman",
  formatRial: "formatToman",
  formatIRR: "formatToman",
  formatDate: "formatJalali",
  formatPersianDate: "formatJalali",
  formatShamsi: "formatJalali",
  toJalali: "formatJalali",
  toJalaliDate: "formatJalali",
  toPersianDigits: "toFaDigits",
  persianDigits: "toFaDigits",
  toPersianNumber: "toFaDigits",
  faDigits: "toFaDigits",
  toEnglishDigits: "toEnDigits",
  englishDigits: "toEnDigits",
  enDigits: "toEnDigits",
  formatNum: "formatNumber",
  formatPersianNumber: "formatNumber",
};

const STORAGE_HELPER_ALIASES: Record<string, string> = {
  getJSON: "loadJSON",
  loadData: "loadJSON",
  readJSON: "loadJSON",
  readStorage: "loadJSON",
  getItem: "loadJSON",
  setJSON: "saveJSON",
  saveData: "saveJSON",
  writeJSON: "saveJSON",
  writeStorage: "saveJSON",
  setItem: "saveJSON",
};

const REACT_AUTO_HOOKS = new Set([
  "useState",
  "useEffect",
  "useMemo",
  "useCallback",
  "useRef",
  "useReducer",
  "useContext",
  "useLayoutEffect",
  "useId",
]);

const TRUNCATION_MARKER_RE =
  /\/\/\s*\.\.\.\s*(?:rest of|existing|remaining|unchanged|other|more|previous|code omitted)|\/\*\s*\.\.\.\s*(?:rest of|existing|remaining|unchanged|code omitted)/i;

const KNOWN_TEMPLATE_CODE_PATHS = [
  "src/lib/fa.ts",
  "src/lib/storage.ts",
  "src/lib/api.ts",
  "src/theme.ts",
  "src/index.css",
  "server/base.ts",
  "server/db.ts",
];

function stripOuterCodeFence(content: string): { content: string; stripped: boolean } {
  const trimmed = content.trim();
  const open = trimmed.match(/^```(?:tsx?|jsx?|typescript|javascript|css|sql|json|html|svg)?\s*\r?\n/i);
  if (!open) return { content, stripped: false };
  const closeIdx = trimmed.lastIndexOf("\n```");
  if (closeIdx <= open[0].length) return { content, stripped: false };
  if (trimmed.slice(closeIdx + 4).trim().length > 0) return { content, stripped: false };
  return { content: trimmed.slice(open[0].length, closeIdx), stripped: true };
}

export interface FileExportInfo {
  hasDefault: boolean;
  named: Set<string>;
  reExportAllFrom: string[];
}

function createTsSourceFile(filePath: string, content: string): tsTypes.SourceFile | null {
  const ts = loadTypeScript();
  if (!ts) return null;
  const scriptKind = filePath.endsWith(".tsx")
    ? ts.ScriptKind.TSX
    : filePath.endsWith(".jsx")
      ? ts.ScriptKind.JSX
      : filePath.endsWith(".js")
        ? ts.ScriptKind.JS
        : ts.ScriptKind.TS;
  return ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true, scriptKind);
}

/**
 * Extracts default and named exports (values, functions, classes, interfaces, type aliases, enums)
 * from a TypeScript/JavaScript source file using the TypeScript AST.
 */
export function extractFileExports(filePath: string, content: string): FileExportInfo {
  const info: FileExportInfo = { hasDefault: false, named: new Set<string>(), reExportAllFrom: [] };
  const ts = loadTypeScript();
  const sf = createTsSourceFile(filePath, content);
  if (!ts || !sf) {
    if (/\bexport\s+default\b/.test(content)) info.hasDefault = true;
    for (const m of content.matchAll(
      /\bexport\s+(?:async\s+)?(?:const|let|var|function|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)/g,
    )) {
      if (m[1]) info.named.add(m[1]);
    }
    return info;
  }

  for (const stmt of sf.statements) {
    if (ts.isExportAssignment(stmt) && !stmt.isExportEquals) {
      info.hasDefault = true;
      continue;
    }
    if (ts.isExportDeclaration(stmt)) {
      if (!stmt.exportClause && stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier)) {
        info.reExportAllFrom.push(stmt.moduleSpecifier.text);
      } else if (stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
        for (const el of stmt.exportClause.elements) {
          const exported = el.name.text;
          if (exported === "default") info.hasDefault = true;
          else info.named.add(exported);
        }
      } else if (stmt.exportClause && ts.isNamespaceExport(stmt.exportClause)) {
        info.named.add(stmt.exportClause.name.text);
      }
      continue;
    }
    if (!ts.canHaveModifiers(stmt)) continue;
    const mods = ts.getModifiers(stmt);
    if (!mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
    const isDefault = mods.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
    if (isDefault) {
      info.hasDefault = true;
      continue;
    }
    if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name)) info.named.add(decl.name.text);
        else if (ts.isObjectBindingPattern(decl.name) || ts.isArrayBindingPattern(decl.name)) {
          for (const el of decl.name.elements) {
            if (ts.isBindingElement(el) && ts.isIdentifier(el.name)) info.named.add(el.name.text);
          }
        }
      }
    } else if (
      (ts.isFunctionDeclaration(stmt) ||
        ts.isClassDeclaration(stmt) ||
        ts.isInterfaceDeclaration(stmt) ||
        ts.isTypeAliasDeclaration(stmt) ||
        ts.isEnumDeclaration(stmt)) &&
      stmt.name
    ) {
      info.named.add(stmt.name.text);
    }
  }
  return info;
}

/**
 * Builds a compact symbol manifest `{ [filePath]: string[] }` of exported symbols across
 * template/foundation/existing files so LLM prompts never hallucinate local import names.
 */
export function buildProjectSymbolManifest(files: GeneratedFile[]): Record<string, string[]> {
  const manifest: Record<string, string[]> = {};
  for (const file of files) {
    if (!CODE_FILE_RE.test(file.path)) continue;
    if (file.path === "vite.config.ts" || file.path === "src/main.tsx" || file.path === "src/vite-env.d.ts") continue;
    const exp = extractFileExports(file.path, file.content);
    const list: string[] = [];
    if (exp.hasDefault) list.push("default");
    for (const name of [...exp.named].sort()) {
      list.push(name);
    }
    if (list.length > 0) {
      manifest[file.path] = list.slice(0, 30);
    }
  }
  return manifest;
}

/**
 * Extracts ±5 lines of numbered source context around every blocking error so the
 * surgical debugger sees the exact broken lines immediately.
 */
export function extractErrorSnippets(
  files: GeneratedFile[],
  issues: VerificationIssue[],
  maxSnippets = 8,
): { file: string; line: number; message: string; snippet: string }[] {
  const byPath = new Map(files.map((f) => [f.path, f.content]));
  const snippets: { file: string; line: number; message: string; snippet: string }[] = [];
  const seen = new Set<string>();

  for (const issue of issues) {
    if (issue.severity !== "blocking") continue;
    const content = byPath.get(issue.file);
    if (!content) continue;
    const line = Math.max(1, issue.line ?? 1);
    const key = `${issue.file}:${line}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const lines = content.split("\n");
    const start = Math.max(0, line - 6);
    const end = Math.min(lines.length, line + 5);
    const snippet = lines
      .slice(start, end)
      .map((text, idx) => {
        const num = start + idx + 1;
        const marker = num === line ? ">" : " ";
        return `${marker} ${String(num).padStart(4, " ")} | ${text}`;
      })
      .join("\n");
    snippets.push({ file: issue.file, line, message: issue.message, snippet });
    if (snippets.length >= maxSnippets) break;
  }

  return snippets;
}

/** Finds missing React hooks called directly without an import or local declaration. */
function findMissingReactHooks(filePath: string, content: string): string[] {
  const ts = loadTypeScript();
  const sf = createTsSourceFile(filePath, content);
  if (!ts || !sf) return [];

  const declared = new Set<string>();
  const usedHooks = new Set<string>();

  for (const stmt of sf.statements) {
    if (ts.isImportDeclaration(stmt) && stmt.importClause) {
      if (stmt.importClause.name) declared.add(stmt.importClause.name.text);
      const nb = stmt.importClause.namedBindings;
      if (nb && ts.isNamespaceImport(nb)) declared.add(nb.name.text);
      if (nb && ts.isNamedImports(nb)) {
        for (const el of nb.elements) declared.add(el.name.text);
      }
    } else if (ts.isFunctionDeclaration(stmt) && stmt.name) {
      declared.add(stmt.name.text);
    } else if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name)) declared.add(decl.name.text);
      }
    }
  }

  const visit = (node: tsTypes.Node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const name = node.expression.text;
      if (REACT_AUTO_HOOKS.has(name) && !declared.has(name)) {
        usedHooks.add(name);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);

  return [...usedHooks].sort();
}

function injectReactHookImports(content: string, hooks: string[]): string {
  if (hooks.length === 0) return content;
  const hookList = hooks.join(", ");

  // Merge into existing non-type `import { ... } from "react"`
  const namedReactRe = /^import\s+(?!type\b)(?:([A-Za-z_$][\w$]*)\s*,\s*)?\{([^}]*)\}\s*from\s*(["'])react\3\s*;?/m;
  if (namedReactRe.test(content)) {
    return content.replace(namedReactRe, (_full, defName: string | undefined, inner: string, quote: string) => {
      const trimmedInner = inner.trim().replace(/,\s*$/, "");
      const merged = trimmedInner ? `${trimmedInner}, ${hookList}` : hookList;
      return `import ${defName ? `${defName}, ` : ""}{ ${merged} } from ${quote}react${quote};`;
    });
  }

  // Merge into existing `import React from "react"`
  const defaultReactRe = /^import\s+(?!type\b)([A-Za-z_$][\w$]*)\s+from\s*(["'])react\2\s*;?/m;
  if (defaultReactRe.test(content)) {
    return content.replace(
      defaultReactRe,
      (_full, defName: string, quote: string) => `import ${defName}, { ${hookList} } from ${quote}react${quote};`,
    );
  }

  return `import { ${hookList} } from "react";\n${content}`;
}

function healTemplateHelperImports(
  filePath: string,
  content: string,
  autoFixes: string[],
): string {
  const re = /import\s+(?!type\b)\{([^}]+)\}\s+from\s+(["'])(\.\.?\/[^"']+)\2/g;
  return content.replace(re, (full, rawSpecifiers: string, quote: string, specPath: string) => {
    const clean = specPath.split(/[?#]/)[0] ?? specPath;
    const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(filePath), clean)).replace(/\.(tsx?|jsx?)$/, "");
    const aliasMap =
      resolved === "src/lib/fa"
        ? FA_HELPER_ALIASES
        : resolved === "src/lib/storage"
          ? STORAGE_HELPER_ALIASES
          : null;
    if (!aliasMap) return full;

    let changed = false;
    const nextSpecifiers = rawSpecifiers
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        if (part.startsWith("type ")) return part;
        const [imported, alias] = part.split(/\s+as\s+/).map((s) => s.trim());
        if (!imported) return part;
        const canonical = aliasMap[imported];
        if (!canonical) return part;
        changed = true;
        const localName = alias || imported;
        autoFixes.push(`ایمپورت ${imported} از ${specPath} در ${filePath} به ${canonical} اصلاح شد.`);
        return canonical === localName ? canonical : `${canonical} as ${localName}`;
      })
      .join(", ");

    return changed ? `import { ${nextSpecifiers} } from ${quote}${specPath}${quote}` : full;
  });
}

function resolveRelativeTargetPath(fromFile: string, specifier: string, fileSet: Set<string>): string | null {
  const clean = specifier.split(/[?#]/)[0] ?? specifier;
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), clean));
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.jsx`,
    `${base}.json`,
    `${base}.css`,
    `${base}.svg`,
    `${base}/index.ts`,
    `${base}/index.tsx`,
    `${base}/index.js`,
    `${base}/index.jsx`,
  ];
  if (base.endsWith(".js")) {
    const stem = base.slice(0, -3);
    candidates.push(`${stem}.ts`, `${stem}.tsx`);
  }
  for (const candidate of candidates) {
    if (fileSet.has(candidate)) return candidate;
  }
  return null;
}

function resolveCaseInsensitiveRelativePath(
  fromFile: string,
  specifier: string,
  allPaths: Set<string>,
): string | null {
  if (resolveRelativeTargetPath(fromFile, specifier, allPaths)) return null;
  const lowerMap = new Map<string, string>();
  for (const p of allPaths) lowerMap.set(p.toLowerCase(), p);
  const clean = specifier.split(/[?#]/)[0] ?? specifier;
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), clean)).toLowerCase();
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.jsx`,
    `${base}.json`,
    `${base}.css`,
    `${base}/index.ts`,
    `${base}/index.tsx`,
  ];
  for (const c of candidates) {
    const match = lowerMap.get(c);
    if (match) {
      const stripped = match.replace(/\/index\.(tsx?|jsx?)$/, "").replace(/\.(tsx?|jsx?)$/, "");
      return relativeImportPath(fromFile, stripped);
    }
  }
  return null;
}

export interface AutoHealResult {
  aiFiles: GeneratedFile[];
  libraries: string[];
  autoFixes: string[];
}

export interface StaticVerificationResult {
  rendered?: RenderResult;
  verification: Verification;
  issues: VerificationIssue[];
  autoFixes: string[];
  aiFiles: GeneratedFile[];
  libraries: string[];
}

function normalizeSlash(value: string): string {
  return value.replace(/\\/g, "/").trim().replace(/^\.\/+/, "");
}

function packageNameOf(specifier: string): string {
  if (specifier.startsWith("node:")) return specifier.slice(5);
  if (specifier.startsWith("@")) {
    const parts = specifier.split("/");
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : specifier;
  }
  return specifier.split("/")[0] ?? specifier;
}

function isRelativeImport(specifier: string): boolean {
  return specifier.startsWith("./") || specifier.startsWith("../") || specifier === "." || specifier === "..";
}

function relativeImportPath(fromFile: string, targetPath: string): string {
  const fromDir = path.posix.dirname(fromFile);
  let rel = path.posix.relative(fromDir, targetPath);
  if (!rel.startsWith(".")) rel = `./${rel}`;
  return rel;
}

/**
 * Extracts static module specifiers from a TS/JS source file.
 * Uses the real TypeScript scanner/AST when available, falling back to regex.
 */
export function extractModuleSpecifiers(filePath: string, content: string): { specifier: string; line: number }[] {
  const ts = loadTypeScript();
  if (ts) {
    const scriptKind = filePath.endsWith(".tsx")
      ? ts.ScriptKind.TSX
      : filePath.endsWith(".jsx")
        ? ts.ScriptKind.JSX
        : filePath.endsWith(".js")
          ? ts.ScriptKind.JS
          : ts.ScriptKind.TS;
    const sf = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true, scriptKind);
    const out: { specifier: string; line: number }[] = [];
    const visit = (node: tsTypes.Node) => {
      if (
        (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        const line = sf.getLineAndCharacterOfPosition(node.moduleSpecifier.getStart(sf)).line + 1;
        out.push({ specifier: node.moduleSpecifier.text, line });
      } else if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        node.arguments.length === 1 &&
        ts.isStringLiteral(node.arguments[0]!)
      ) {
        const line = sf.getLineAndCharacterOfPosition(node.arguments[0]!.getStart(sf)).line + 1;
        out.push({ specifier: node.arguments[0]!.text, line });
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
    return out;
  }

  const out: { specifier: string; line: number }[] = [];
  for (const match of content.matchAll(IMPORT_FROM_RE)) {
    const specifier = match[2];
    if (!specifier) continue;
    const line = content.slice(0, match.index ?? 0).split("\n").length;
    out.push({ specifier, line });
  }
  return out;
}

function sqlIdent(raw: string, fallback: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!cleaned) return fallback;
  return /^[a-z]/.test(cleaned) ? cleaned.slice(0, 48) : `t_${cleaned.slice(0, 46)}`;
}

function buildFallbackSchemaSql(spec: AppSpec): string {
  if (!spec.dataModel.length) {
    return `CREATE TABLE IF NOT EXISTS items (\n  id SERIAL PRIMARY KEY,\n  title TEXT NOT NULL,\n  data JSONB NOT NULL DEFAULT '{}'::jsonb,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\n`;
  }
  const statements = spec.dataModel.map((entity, idx) => {
    const table = sqlIdent(entity.entity, `entity_${idx + 1}`);
    const cols = ["  id SERIAL PRIMARY KEY"];
    const seen = new Set(["id", "created_at"]);
    for (const field of entity.fields) {
      const col = sqlIdent(field.name, "");
      if (!col || seen.has(col)) continue;
      seen.add(col);
      const t = field.type.toLowerCase();
      const sqlType = /int|count|qty/.test(t)
        ? "INTEGER"
        : /num|price|amount|float|decimal/.test(t)
          ? "NUMERIC"
          : /bool/.test(t)
            ? "BOOLEAN DEFAULT FALSE"
            : /date|time/.test(t)
              ? "TIMESTAMPTZ DEFAULT NOW()"
              : "TEXT";
      cols.push(`  ${col} ${sqlType}`);
    }
    cols.push("  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()");
    return `CREATE TABLE IF NOT EXISTS ${table} (\n${cols.join(",\n")}\n);`;
  });
  return `${statements.join("\n\n")}\n`;
}

/**
 * Deterministic auto-healer that repairs common AI code-generation mistakes BEFORE
 * running compiler validation, eliminating unnecessary debugger LLM calls.
 */
export function autoHealGeneratedCode(input: {
  template: AppTemplate;
  spec: AppSpec;
  aiFiles: GeneratedFile[];
  libraries: string[];
  lockedPaths: Set<string>;
}): AutoHealResult {
  const { template, spec, lockedPaths } = input;
  const autoFixes: string[] = [];
  const allowedLibs = ALLOWED_LIBRARIES[template];
  const libSet = new Set(input.libraries.filter((name) => Object.hasOwn(allowedLibs, name)));

  // 1. Normalize paths, strip accidental markdown fences, and rescue misplaced entry files
  const byPath = new Map<string, GeneratedFile>();
  for (const rawFile of input.aiFiles) {
    let filePath = normalizeSlash(rawFile.path);
    if (!filePath) continue;
    // Strip leading "/" if model emitted absolute-like repo path
    if (filePath.startsWith("/")) {
      filePath = filePath.replace(/^\/+/, "");
      autoFixes.push(`مسیر ${rawFile.path} به ${filePath} نرمال‌سازی شد.`);
    }
    // If web/capacitor model placed App.tsx at root instead of src/App.tsx
    if (template !== "expo" && filePath === "App.tsx" && !input.aiFiles.some((f) => normalizeSlash(f.path) === "src/App.tsx")) {
      filePath = "src/App.tsx";
      autoFixes.push("فایل App.tsx به مسیر استاندارد src/App.tsx منتقل شد.");
    }
    if (lockedPaths.has(filePath)) continue;
    const unfenced = stripOuterCodeFence(rawFile.content);
    if (unfenced.stripped) {
      autoFixes.push(`بلاک اضافی Markdown در ابتدای فایل ${filePath} پاک‌سازی شد.`);
    }
    byPath.set(filePath, { path: filePath, content: unfenced.content });
  }

  // If Expo model wrote src/App.tsx without root App.tsx, add a clean root re-export
  if (template === "expo" && !byPath.has("App.tsx") && byPath.has("src/App.tsx")) {
    byPath.set("App.tsx", {
      path: "App.tsx",
      content: `export { default } from "./src/App";\n`,
    });
    autoFixes.push("فایل ورودی App.tsx برای اتصال به src/App.tsx ساخته شد.");
  }

  const knownPaths = new Set<string>([...byPath.keys(), ...KNOWN_TEMPLATE_CODE_PATHS]);

  // 2. Transform code files deterministically (pass 1: syntax-safe import & API normalizations)
  for (const [filePath, file] of byPath.entries()) {
    let content = file.content;

    if (CODE_FILE_RE.test(filePath)) {
      // 2a. Rewrite "@/..." alias imports to exact relative paths
      const aliasRe = /(["'])@\/([^"']+)\1/g;
      if (aliasRe.test(content)) {
        content = content.replace(aliasRe, (_full, quote: string, subPath: string) => {
          const target = subPath.startsWith("src/") ? subPath : `src/${subPath}`;
          const rel = relativeImportPath(filePath, target);
          return `${quote}${rel}${quote}`;
        });
        autoFixes.push(`ایمپورت‌های @/ در ${filePath} به مسیر نسبی استاندارد تبدیل شدند.`);
      }

      // 2a-1. Rewrite bare repo-root "src/..." imports inside src/ files to exact relative paths
      const bareSrcRe = /((?:from|import)\s*\(?\s*)(["'])src\/([^"']+)\2/g;
      if (bareSrcRe.test(content)) {
        content = content.replace(bareSrcRe, (_full, prefix: string, quote: string, subPath: string) => {
          const rel = relativeImportPath(filePath, `src/${subPath}`);
          return `${prefix}${quote}${rel}${quote}`;
        });
        autoFixes.push(`ایمپورت‌های مطلق src/ در ${filePath} به مسیر نسبی تبدیل شدند.`);
      }

      // 2a-2. Strip explicit .ts / .tsx extensions on relative imports (fails tsc --noEmit without allowImportingTsExtensions)
      const tsExtImportRe = /((?:from|import)\s*\(?\s*)(["'])(\.\.?\/[^"']+?)\.tsx?\2/g;
      if (tsExtImportRe.test(content)) {
        content = content.replace(tsExtImportRe, "$1$2$3$2");
        autoFixes.push(`پسوند اضافی .ts/.tsx در ایمپورت‌های نسبی ${filePath} پاک‌سازی شد.`);
      }

      // 2a-2b. Strip phantom side-effect CSS imports (e.g. `import "./App.css"`) when that CSS file does not exist
      if (template !== "expo") {
        const phantomCssRe = /^import\s+(["'])(\.\.?\/[^"']+\.css)\1\s*;?\s*\r?\n?/gm;
        content = content.replace(phantomCssRe, (full, _quote: string, cssSpec: string) => {
          if (resolveRelativeTargetPath(filePath, cssSpec, knownPaths)) return full;
          autoFixes.push(`ایمپورت CSS ناموجود «${cssSpec}» از ${filePath} حذف شد (Tailwind از src/index.css فعال است).`);
          return "";
        });
      }

      // 2a-2c. Heal case-mismatch relative imports (e.g. ./components/layout -> ./components/Layout)
      const relSpecRe = /((?:from|import)\s*\(?\s*)(["'])(\.\.?\/[^"']+)\2/g;
      content = content.replace(relSpecRe, (full, prefix: string, quote: string, specPath: string) => {
        const fixedCase = resolveCaseInsensitiveRelativePath(filePath, specPath, knownPaths);
        if (!fixedCase || fixedCase === specPath) return full;
        autoFixes.push(`تطابق حروف بزرگ/کوچک مسیر «${specPath}» در ${filePath} به «${fixedCase}» اصلاح شد.`);
        return `${prefix}${quote}${fixedCase}${quote}`;
      });

      // 2a-2d. Heal common misnamed template helper imports (src/lib/fa.ts & src/lib/storage.ts)
      content = healTemplateHelperImports(filePath, content, autoFixes);

      // 2a-3. Inject missing `import React from "react"` when code references `React.<Member>` (e.g. React.FormEvent / React.FC)
      if (
        /\bReact\.[A-Z]/.test(content) &&
        !/\bimport\s+React\b/.test(content) &&
        !/\bimport\s+\*\s+as\s+React\b/.test(content) &&
        !/\bimport\s+type\s+React\b/.test(content)
      ) {
        content = `import React from "react";\n${content}`;
        autoFixes.push(`ایمپورت React در ${filePath} به‌صورت خودکار اضافه شد.`);
      }

      // 2a-4. Auto-inject missing React hook imports (useState, useEffect, useMemo, etc.) when called undeclared
      if (!filePath.startsWith("server/")) {
        const missingHooks = findMissingReactHooks(filePath, content);
        if (missingHooks.length > 0) {
          content = injectReactHookImports(content, missingHooks);
          autoFixes.push(`هوک‌های React (${missingHooks.join(", ")}) به‌صورت خودکار به ${filePath} اضافه شدند.`);
        }
      }

      // 2b. Replace BrowserRouter with HashRouter in Capacitor & Web apps (prevents broken deep-links in APK/static preview)
      if (template !== "expo" && content.includes("BrowserRouter") && content.includes("react-router-dom")) {
        content = content
          .replace(/\bBrowserRouter\s+as\s+(\w+)/g, "HashRouter as $1")
          .replace(/\bBrowserRouter\b/g, "HashRouter");
        autoFixes.push(`مسیریاب BrowserRouter در ${filePath} به HashRouter ایمن تبدیل شد.`);
      }

      // 2c. Fix double /api/api/... prefix in server/app.ts (createApi() already sets basePath("/api"))
      if (spec.needsBackend && filePath.startsWith("server/")) {
        const doubleApiRe = /\b(app|api)\.(get|post|put|patch|delete|all|route)\(\s*(["'])\/api(\/[^"']*)?\3/g;
        if (doubleApiRe.test(content)) {
          content = content.replace(
            doubleApiRe,
            (_full, obj: string, method: string, quote: string, rest: string | undefined) =>
              `${obj}.${method}(${quote}${rest && rest.length > 0 ? rest : "/"}${quote}`,
          );
          autoFixes.push(`پیشوند تکراری /api در مسیرهای ${filePath} اصلاح شد.`);
        }
      }

      // 2d. Auto-detect vetted external packages imported by the code and add them to libraries
      for (const { specifier } of extractModuleSpecifiers(filePath, content)) {
        if (isRelativeImport(specifier) || specifier.startsWith("node:")) continue;
        const pkg = packageNameOf(specifier);
        if (Object.hasOwn(allowedLibs, pkg) && !libSet.has(pkg)) {
          libSet.add(pkg);
          autoFixes.push(`کتابخانهٔ مجاز ${pkg} به‌صورت خودکار به package.json اضافه شد.`);
        }
      }
    }

    // 2e. Ensure db/schema.sql DDL statements are idempotent
    if (filePath === "db/schema.sql") {
      let sqlContent = content;
      const before = sqlContent;
      sqlContent = sqlContent.replace(
        /\bCREATE\s+TABLE\s+(?!IF\s+NOT\s+EXISTS\b)/gi,
        "CREATE TABLE IF NOT EXISTS ",
      );
      sqlContent = sqlContent.replace(
        /\bCREATE\s+(UNIQUE\s+)?INDEX\s+(?!IF\s+NOT\s+EXISTS\b)/gi,
        (_m, unique: string | undefined) => `CREATE ${unique ?? ""}INDEX IF NOT EXISTS `,
      );
      if (sqlContent !== before) {
        content = sqlContent;
        autoFixes.push("دستورات db/schema.sql به حالت امن و تکرارپذیر (IF NOT EXISTS) تبدیل شدند.");
      }
    }

    byPath.set(filePath, { path: filePath, content });
  }

  // 2.5 Pass 2: Auto-heal local default <-> named import mismatches across AI files
  const aiPathSet = new Set(byPath.keys());
  const exportIndex = new Map<string, FileExportInfo>();
  for (const [p, f] of byPath.entries()) {
    if (CODE_FILE_RE.test(p)) {
      exportIndex.set(p, extractFileExports(p, f.content));
    }
  }

  for (const [filePath, file] of byPath.entries()) {
    if (!CODE_FILE_RE.test(filePath)) continue;
    let content = file.content;

    // 2.5a. Default import `import Foo from "./bar"` when target only exports named `Foo` (or single matching named export)
    const defaultImportRe = /^import\s+(?!type\b)([A-Za-z_$][\w$]*)\s+from\s+(["'])(\.\.?\/[^"']+)\2\s*;?/gm;
    content = content.replace(defaultImportRe, (full, localName: string, quote: string, specPath: string) => {
      const targetPath = resolveRelativeTargetPath(filePath, specPath, aiPathSet);
      if (!targetPath) return full;
      const exp = exportIndex.get(targetPath);
      if (!exp || exp.hasDefault) return full;
      if (exp.named.has(localName)) {
        autoFixes.push(`ایمپورت پیش‌فرض ${localName} از ${specPath} در ${filePath} به ایمپورت نام‌دار تبدیل شد.`);
        return `import { ${localName} } from ${quote}${specPath}${quote};`;
      }
      const lowerMatch = [...exp.named].find((n) => n.toLowerCase() === localName.toLowerCase());
      if (lowerMatch) {
        autoFixes.push(`ایمپورت پیش‌فرض ${localName} از ${specPath} در ${filePath} به { ${lowerMatch} as ${localName} } تبدیل شد.`);
        return `import { ${lowerMatch} as ${localName} } from ${quote}${specPath}${quote};`;
      }
      return full;
    });

    // 2.5b. Single named import `import { Foo } from "./bar"` when target only has default export (and no named Foo)
    const singleNamedRe = /^import\s+(?!type\b)\{\s*([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?\s*\}\s+from\s+(["'])(\.\.?\/[^"']+)\3\s*;?/gm;
    content = content.replace(
      singleNamedRe,
      (full, importedName: string, aliasName: string | undefined, quote: string, specPath: string) => {
        const targetPath = resolveRelativeTargetPath(filePath, specPath, aiPathSet);
        if (!targetPath) return full;
        const exp = exportIndex.get(targetPath);
        if (!exp || !exp.hasDefault || exp.named.has(importedName) || exp.reExportAllFrom.length > 0) return full;
        const localName = aliasName || importedName;
        autoFixes.push(`ایمپورت نام‌دار { ${importedName} } از ${specPath} در ${filePath} به ایمپورت پیش‌فرض تبدیل شد.`);
        return `import ${localName} from ${quote}${specPath}${quote};`;
      },
    );

    if (content !== file.content) {
      byPath.set(filePath, { path: filePath, content });
    }
  }

  // 3. Ensure db/schema.sql exists if backend is required and server/app.ts exists
  if (spec.needsBackend && byPath.has("server/app.ts") && !byPath.has("db/schema.sql")) {
    byPath.set("db/schema.sql", {
      path: "db/schema.sql",
      content: buildFallbackSchemaSql(spec),
    });
    autoFixes.push("فایل db/schema.sql بر اساس مدل دادهٔ نقشه به‌صورت خودکار تکمیل شد.");
  }

  return {
    aiFiles: [...byPath.values()],
    libraries: [...libSet],
    autoFixes,
  };
}

function resolveRelativeTarget(fromFile: string, specifier: string, fileSet: Set<string>): boolean {
  return resolveRelativeTargetPath(fromFile, specifier, fileSet) !== null;
}

function parseTypeScript(ts: typeof tsTypes, filePath: string, content: string) {
  const scriptKind = /\.tsx$/i.test(filePath)
    ? ts.ScriptKind.TSX
    : /\.jsx$/i.test(filePath)
      ? ts.ScriptKind.JSX
      : /\.[cm]?js$/i.test(filePath)
        ? ts.ScriptKind.JS
        : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true, scriptKind);
  const parseDiagnostics = (sf as tsTypes.SourceFile & { parseDiagnostics?: tsTypes.DiagnosticWithLocation[] })
    .parseDiagnostics;
  return { source: sf, diagnostics: parseDiagnostics ?? [] };
}

/** Close a completed top-level component whose sole parser error is its final missing brace. */
export function repairMissingFrontendClosingBrace(file: GeneratedFile): GeneratedFile {
  if (!/\.[jt]sx$/i.test(file.path.trim())) return file;
  const ts = loadTypeScript();
  if (!ts) return file;
  const { diagnostics } = parseTypeScript(ts, file.path, file.content);
  const [diagnostic] = diagnostics;
  if (diagnostics.length !== 1 || !diagnostic || diagnostic.start !== file.content.length ||
      diagnostic.code !== 1005 || diagnostic.messageText !== "'}' expected.") return file;

  const openingBrace = diagnostic.relatedInformation?.find(info => info.code === 1007)?.start;
  if (openingBrace === undefined) return file;

  const content = `${file.content.trimEnd()}\n}\n`;
  const repaired = parseTypeScript(ts, file.path, content);
  const component = repaired.source.statements.at(-1);
  if (repaired.diagnostics.length || !component || !ts.isFunctionDeclaration(component) ||
      component.body?.getStart(repaired.source) !== openingBrace) return file;

  const finalStatement = component.body.statements.at(-1);
  return finalStatement && ts.isReturnStatement(finalStatement) && finalStatement.expression
    ? { ...file, content }
    : file;
}

export function checkTypeScriptSyntax(filePath: string, content: string, requireParser = false): VerificationIssue[] {
  const ts = loadTypeScript();
  if (!ts) {
    if (requireParser) throw new Error("بررسی نحوی فرانت‌اند در دسترس نیست.");
    return [];
  }
  const { source: sf, diagnostics: parseDiagnostics } = parseTypeScript(ts, filePath, content);
  if (parseDiagnostics.length === 0) return [];
  return parseDiagnostics.slice(0, 6).map((diag) => {
    const pos = diag.start !== undefined ? sf.getLineAndCharacterOfPosition(diag.start) : { line: 0, character: 0 };
    const message = ts.flattenDiagnosticMessageText(diag.messageText, " ");
    return {
      severity: "blocking" as const,
      category: "syntax" as const,
      file: filePath,
      line: pos.line + 1,
      message: `خطای نحوی (خط ${pos.line + 1}): ${message}`,
      fix: `Fix the TypeScript/JSX syntax error at line ${pos.line + 1} in ${filePath}: ${message}`,
    };
  });
}

function hasDefaultExport(filePath: string, content: string): boolean {
  const ts = loadTypeScript();
  if (ts) {
    const scriptKind = filePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const sf = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, false, scriptKind);
    for (const stmt of sf.statements) {
      if (ts.isExportAssignment(stmt) && !stmt.isExportEquals) return true;
      if (
        ts.isExportDeclaration(stmt) &&
        stmt.exportClause &&
        ts.isNamedExports(stmt.exportClause) &&
        stmt.exportClause.elements.some((el) => el.name.text === "default")
      ) {
        return true;
      }
      if (ts.canHaveModifiers(stmt)) {
        const mods = ts.getModifiers(stmt);
        if (
          mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) &&
          mods?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)
        ) {
          return true;
        }
      }
    }
    return false;
  }
  return /\bexport\s+default\b/.test(content) || /\bexport\s*\{[^}]*\bas\s+default\b/.test(content);
}

export function hasNamedExport(filePath: string, content: string, exportName: string): boolean {
  const ts = loadTypeScript();
  if (ts) {
    const sf = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
    for (const stmt of sf.statements) {
      if (
        ts.isExportDeclaration(stmt) &&
        stmt.exportClause &&
        ts.isNamedExports(stmt.exportClause) &&
        stmt.exportClause.elements.some((el) => el.name.text === exportName)
      ) {
        return true;
      }
      if (ts.canHaveModifiers(stmt)) {
        const mods = ts.getModifiers(stmt);
        if (!mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
        if (ts.isVariableStatement(stmt)) {
          if (
            stmt.declarationList.declarations.some(
              (d) => ts.isIdentifier(d.name) && d.name.text === exportName,
            )
          ) {
            return true;
          }
        } else if ((ts.isFunctionDeclaration(stmt) || ts.isClassDeclaration(stmt)) && stmt.name?.text === exportName) {
          return true;
        }
      }
    }
    return false;
  }
  const re = new RegExp(`\\bexport\\s+(?:const|let|var|function)\\s+${exportName}\\b`);
  return re.test(content);
}

function extractFrontendApiPaths(files: GeneratedFile[]): string[] {
  const paths = new Set<string>();
  const re = /\b(?:apiFetch|fetch)\s*(?:<[^>]*>)?\s*\(\s*[`"'](\/api\/(?:(?:\$\{[^}]+\})|[A-Za-z0-9_/:$-])+)/g;
  for (const file of files) {
    if (!file.path.startsWith("src/") && file.path !== "App.tsx") continue;
    for (const match of file.content.matchAll(re)) {
      const raw = match[1];
      if (!raw) continue;
      // Normalize template interpolation or query string to base route segment
      const base = raw
        .split("?")[0]!
        .replace(/\/\$\{[^}]+\}/g, "/:param")
        .replace(/\/\$+$/, "/:param");
      paths.add(base);
    }
  }
  return [...paths];
}

interface BackendRouteContract {
  method: string;
  path: string;
  successKeys: Set<string>;
  errorKeys: Set<string>;
  successDynamic: boolean;
  errorDynamic: boolean;
}

const IGNORED_JSON_PROPS = new Set([
  "map",
  "filter",
  "length",
  "forEach",
  "find",
  "some",
  "every",
  "reduce",
  "slice",
  "includes",
  "join",
  "keys",
  "values",
  "entries",
  "toString",
  "valueOf",
  "hasOwnProperty",
  "then",
  "catch",
  "finally",
  "sort",
  "concat",
  "push",
  "pop",
  "flatMap",
  "indexOf",
  "trim",
]);

function normalizeApiPathLiteral(raw: string): string {
  return raw.split("?")[0]!.replace(/\/\$\{[^}]+\}/g, "/:param");
}

function unwrapExpression(ts: typeof tsTypes, expr: tsTypes.Expression): tsTypes.Expression {
  let cur = expr;
  for (;;) {
    if (ts.isParenthesizedExpression(cur)) cur = cur.expression;
    else if (ts.isAsExpression(cur)) cur = cur.expression;
    else if (ts.isSatisfiesExpression(cur)) cur = cur.expression;
    else if (ts.isNonNullExpression(cur)) cur = cur.expression;
    else return cur;
  }
}

function extractApiUrlFromNode(ts: typeof tsTypes, node: tsTypes.Expression): string | null {
  const expr = unwrapExpression(ts, node);
  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
    return expr.text.startsWith("/api/") ? normalizeApiPathLiteral(expr.text) : null;
  }
  if (ts.isTemplateExpression(expr)) {
    if (!expr.head.text.startsWith("/api/")) return null;
    let built = expr.head.text;
    for (const span of expr.templateSpans) {
      built += ":param" + span.literal.text;
    }
    return normalizeApiPathLiteral(built);
  }
  return null;
}

function extractHttpMethodFromInit(ts: typeof tsTypes, initNode: tsTypes.Expression | undefined): string {
  if (!initNode) return "GET";
  const expr = unwrapExpression(ts, initNode);
  if (!ts.isObjectLiteralExpression(expr)) return "GET";
  for (const prop of expr.properties) {
    if (!ts.isPropertyAssignment(prop)) continue;
    const name = ts.isIdentifier(prop.name)
      ? prop.name.text
      : ts.isStringLiteral(prop.name)
        ? prop.name.text
        : null;
    if (name !== "method") continue;
    const val = unwrapExpression(ts, prop.initializer);
    if (ts.isStringLiteral(val) || ts.isNoSubstitutionTemplateLiteral(val)) {
      return val.text.trim().toUpperCase();
    }
  }
  return "GET";
}

function extractBackendRouteContracts(ts: typeof tsTypes, files: GeneratedFile[]): BackendRouteContract[] {
  const map = new Map<string, BackendRouteContract>();
  const methods = new Set(["get", "post", "put", "patch", "delete"]);

  for (const file of files) {
    if (!file.path.startsWith("server/") || !CODE_FILE_RE.test(file.path)) continue;
    const sf = ts.createSourceFile(file.path, file.content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const visit = (node: tsTypes.Node) => {
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        methods.has(node.expression.name.text.toLowerCase()) &&
        node.arguments.length >= 2 &&
        (ts.isStringLiteral(node.arguments[0]!) || ts.isNoSubstitutionTemplateLiteral(node.arguments[0]!))
      ) {
        const method = node.expression.name.text.toUpperCase();
        const rawPath = node.arguments[0]!.text;
        const normalizedPath = rawPath.startsWith("/api/") ? rawPath : `/api${rawPath === "/" ? "" : rawPath}`;
        const key = `${method} ${normalizedPath}`;
        let contract = map.get(key);
        if (!contract) {
          contract = {
            method,
            path: normalizedPath,
            successKeys: new Set<string>(),
            errorKeys: new Set<string>(),
            successDynamic: false,
            errorDynamic: false,
          };
          map.set(key, contract);
        }

        const inspectHandler = (inner: tsTypes.Node) => {
          if (
            ts.isCallExpression(inner) &&
            ts.isPropertyAccessExpression(inner.expression) &&
            inner.expression.name.text === "json" &&
            inner.arguments.length >= 1
          ) {
            const payload = unwrapExpression(ts, inner.arguments[0]!);
            const statusArg = inner.arguments[1] ? unwrapExpression(ts, inner.arguments[1]!) : undefined;
            let statusBucket: "success" | "error" | "unknown" = "success";
            if (statusArg) {
              if (ts.isNumericLiteral(statusArg)) {
                statusBucket = Number(statusArg.text) >= 400 ? "error" : "success";
              } else {
                statusBucket = "unknown";
              }
            }

            const markDynamic = () => {
              if (statusBucket === "success" || statusBucket === "unknown") contract!.successDynamic = true;
              if (statusBucket === "error" || statusBucket === "unknown") contract!.errorDynamic = true;
            };

            if (statusBucket === "unknown") {
              markDynamic();
            } else if (ts.isObjectLiteralExpression(payload)) {
              let hasSpread = false;
              const target = statusBucket === "error" ? contract!.errorKeys : contract!.successKeys;
              for (const prop of payload.properties) {
                if (ts.isSpreadAssignment(prop)) {
                  hasSpread = true;
                } else if (ts.isShorthandPropertyAssignment(prop)) {
                  target.add(prop.name.text);
                } else if (ts.isPropertyAssignment(prop)) {
                  if (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)) {
                    target.add(prop.name.text);
                  } else {
                    hasSpread = true;
                  }
                }
              }
              if (hasSpread) markDynamic();
            } else {
              markDynamic();
            }
          }
          ts.forEachChild(inner, inspectHandler);
        };

        for (let i = 1; i < node.arguments.length; i++) {
          inspectHandler(node.arguments[i]!);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return [...map.values()];
}

function exactRouteMatches(clientPath: string, serverPath: string): boolean {
  const cParts = clientPath.split("/").filter(Boolean);
  const sParts = serverPath.split("/").filter(Boolean);
  if (cParts.length !== sParts.length) return false;
  for (let i = 0; i < cParts.length; i++) {
    if (sParts[i]!.startsWith(":") || cParts[i]!.startsWith(":")) continue;
    if (sParts[i] !== cParts[i]) return false;
  }
  return true;
}

function conditionChecksHttpFailure(ts: typeof tsTypes, expr: tsTypes.Expression, respVar: string): boolean {
  let found = false;
  const walk = (node: tsTypes.Node) => {
    if (found) return;
    if (
      ts.isPrefixUnaryExpression(node) &&
      node.operator === ts.SyntaxKind.ExclamationToken &&
      ts.isPropertyAccessExpression(unwrapExpression(ts, node.operand))
    ) {
      const pa = unwrapExpression(ts, node.operand) as tsTypes.PropertyAccessExpression;
      if (ts.isIdentifier(pa.expression) && pa.expression.text === respVar && pa.name.text === "ok") {
        found = true;
        return;
      }
    }
    if (ts.isBinaryExpression(node)) {
      const left = unwrapExpression(ts, node.left);
      const right = unwrapExpression(ts, node.right);
      if (
        ts.isPropertyAccessExpression(left) &&
        ts.isIdentifier(left.expression) &&
        left.expression.text === respVar &&
        left.name.text === "status" &&
        ts.isNumericLiteral(right)
      ) {
        const statusCode = Number(right.text);
        const op = node.operatorToken.kind;
        if (
          statusCode >= 400 ||
          (statusCode >= 200 &&
            statusCode < 300 &&
            (op === ts.SyntaxKind.ExclamationEqualsToken || op === ts.SyntaxKind.ExclamationEqualsEqualsToken))
        ) {
          found = true;
          return;
        }
      }
      if (
        ts.isPropertyAccessExpression(left) &&
        ts.isIdentifier(left.expression) &&
        left.expression.text === respVar &&
        left.name.text === "ok" &&
        right.kind === ts.SyntaxKind.FalseKeyword
      ) {
        found = true;
        return;
      }
    }
    ts.forEachChild(node, walk);
  };
  walk(expr);
  return found;
}

function collectFallbackPropertyGroup(
  ts: typeof tsTypes,
  node: tsTypes.PropertyAccessExpression,
  dataVar: string,
): { groupNode: tsTypes.Node; props: string[] } {
  let top: tsTypes.Node = node;
  while (
    top.parent &&
    ts.isBinaryExpression(top.parent) &&
    (top.parent.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
      top.parent.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)
  ) {
    top = top.parent;
  }
  const props = new Set<string>();
  const walk = (cur: tsTypes.Node) => {
    if (
      ts.isPropertyAccessExpression(cur) &&
      ts.isIdentifier(cur.expression) &&
      cur.expression.text === dataVar &&
      !IGNORED_JSON_PROPS.has(cur.name.text)
    ) {
      props.add(cur.name.text);
      return;
    }
    ts.forEachChild(cur, walk);
  };
  walk(top);
  return { groupNode: top, props: [...props] };
}

function checkApiResponseBodyAlignment(files: GeneratedFile[]): VerificationIssue[] {
  const ts = loadTypeScript();
  if (!ts) return [];

  const backendContracts = extractBackendRouteContracts(ts, files);
  if (!backendContracts.length) return [];

  const issues: VerificationIssue[] = [];
  const reported = new Set<string>();

  const emitIssue = (file: string, line: number, message: string, fix: string) => {
    const dedup = `${file}:${message}`;
    if (reported.has(dedup)) return;
    reported.add(dedup);
    issues.push({
      severity: "blocking",
      category: "backend",
      file,
      line,
      message,
      fix,
    });
  };

  for (const file of files) {
    if ((!file.path.startsWith("src/") && file.path !== "App.tsx") || !CODE_FILE_RE.test(file.path)) continue;
    const scriptKind = file.path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const sf = ts.createSourceFile(file.path, file.content, ts.ScriptTarget.Latest, true, scriptKind);

    const inspectScope = (scopeNode: tsTypes.Node) => {
      type FetchVarMeta = { method: string; path: string };
      type JsonVarMeta = { method: string; path: string; respVar: string | null };
      const visitedGroups = new Set<tsTypes.Node>();

      const recordDeclaration = (
        node: tsTypes.VariableDeclaration,
        fetchVars: Map<string, FetchVarMeta>,
        jsonVars: Map<string, JsonVarMeta>,
      ) => {
        if (!node.initializer) return;
        const init = unwrapExpression(ts, node.initializer);
        const awaited = ts.isAwaitExpression(init) ? unwrapExpression(ts, init.expression) : init;
        if (!ts.isCallExpression(awaited)) return;
        const callee = unwrapExpression(ts, awaited.expression);
        if (ts.isIdentifier(callee) && (callee.text === "fetch" || callee.text === "apiFetch")) {
          const apiPath = awaited.arguments[0] ? extractApiUrlFromNode(ts, awaited.arguments[0]!) : null;
          if (!apiPath) return;
          const method = extractHttpMethodFromInit(ts, awaited.arguments[1]);
          if (callee.text === "fetch" && ts.isIdentifier(node.name)) {
            fetchVars.set(node.name.text, { method, path: apiPath });
          } else if (callee.text === "apiFetch") {
            if (ts.isIdentifier(node.name)) {
              jsonVars.set(node.name.text, { method, path: apiPath, respVar: null });
            } else if (ts.isObjectBindingPattern(node.name)) {
              const matched = backendContracts.find(
                (c) => c.method === method && exactRouteMatches(apiPath, c.path),
              );
              if (matched && !matched.successDynamic && matched.successKeys.size > 0) {
                for (const el of node.name.elements) {
                  const propName = el.propertyName
                    ? ts.isIdentifier(el.propertyName) || ts.isStringLiteral(el.propertyName)
                      ? el.propertyName.text
                      : null
                    : ts.isIdentifier(el.name)
                      ? el.name.text
                      : null;
                  if (propName && !IGNORED_JSON_PROPS.has(propName) && !matched.successKeys.has(propName)) {
                    const line = sf.getLineAndCharacterOfPosition(el.getStart(sf)).line + 1;
                    emitIssue(
                      file.path,
                      line,
                      `فیلد «${propName}» در پاسخ موفق ${method} ${apiPath} وجود ندارد (کلیدهای سرور: ${[...matched.successKeys].join(", ")}).`,
                      `Align the success JSON keys between ${file.path} and server/app.ts for ${method} ${apiPath}.`,
                    );
                  }
                }
              }
            }
          }
        } else if (
          ts.isPropertyAccessExpression(callee) &&
          callee.name.text === "json" &&
          ts.isIdentifier(callee.expression) &&
          fetchVars.has(callee.expression.text)
        ) {
          const meta = fetchVars.get(callee.expression.text)!;
          if (ts.isIdentifier(node.name)) {
            jsonVars.set(node.name.text, { ...meta, respVar: callee.expression.text });
          }
        }
      };

      // Walk statements and expressions in lexical block order so sibling blocks
      // (e.g. try { const r = ... } catch { const r = ... }) never overwrite each other.
      const walkScope = (
        node: tsTypes.Node,
        fetchVars: Map<string, FetchVarMeta>,
        jsonVars: Map<string, JsonVarMeta>,
        errorBranchRespVars: Set<string>,
      ) => {
        if (node !== scopeNode && ts.isFunctionLike(node)) return;

        if ((ts.isBlock(node) && node !== scopeNode) || ts.isCatchClause(node)) {
          const blockFetchVars = new Map(fetchVars);
          const blockJsonVars = new Map(jsonVars);
          ts.forEachChild(node, (child) => walkScope(child, blockFetchVars, blockJsonVars, errorBranchRespVars));
          return;
        }

        if (ts.isVariableDeclaration(node)) {
          recordDeclaration(node, fetchVars, jsonVars);
        }

        if (ts.isIfStatement(node)) {
          // Check condition itself (for guard clauses like `if (!response.ok || !data.success)`)
          const condFailureRespVars = new Set<string>();
          for (const [, meta] of jsonVars) {
            if (meta.respVar && conditionChecksHttpFailure(ts, node.expression, meta.respVar)) {
              condFailureRespVars.add(meta.respVar);
            }
          }

          const scanGuardCondition = (cNode: tsTypes.Node) => {
            if (
              ts.isPropertyAccessExpression(cNode) &&
              ts.isIdentifier(cNode.expression) &&
              jsonVars.has(cNode.expression.text)
            ) {
              const dataVar = cNode.expression.text;
              const meta = jsonVars.get(dataVar)!;
              const prop = cNode.name.text;
              if (!IGNORED_JSON_PROPS.has(prop)) {
                const matched = backendContracts.find(
                  (c) => c.method === meta.method && exactRouteMatches(meta.path, c.path),
                );
                if (matched) {
                  // A guard like `if (!response.ok || !data.success)` requires `data.success` on 2xx responses!
                  const negated =
                    cNode.parent &&
                    ts.isPrefixUnaryExpression(cNode.parent) &&
                    cNode.parent.operator === ts.SyntaxKind.ExclamationToken;
                  const isErrorCondition =
                    meta.respVar !== null &&
                    (errorBranchRespVars.has(meta.respVar) || condFailureRespVars.has(meta.respVar));
                  if (negated && !errorBranchRespVars.has(meta.respVar ?? "")) {
                    if (!matched.successDynamic && matched.successKeys.size > 0 && !matched.successKeys.has(prop)) {
                      const line = sf.getLineAndCharacterOfPosition(cNode.getStart(sf)).line + 1;
                      emitIssue(
                        file.path,
                        line,
                        `فرانت‌اند در شرط بررسی پاسخ ${meta.method} ${meta.path} فیلد «${prop}» را الزامی کرده، اما سرور آن را در پاسخ موفق برنمی‌گرداند (کلیدهای سرور: ${[...matched.successKeys].join(", ")}).`,
                        `Remove the non-existent "${prop}" check in ${file.path} or return "${prop}" in ${meta.method} ${meta.path} in server/app.ts.`,
                      );
                    }
                  } else if (
                    !negated &&
                    isErrorCondition &&
                    !matched.errorDynamic &&
                    matched.errorKeys.size > 0 &&
                    !matched.errorKeys.has(prop)
                  ) {
                    const line = sf.getLineAndCharacterOfPosition(cNode.getStart(sf)).line + 1;
                    emitIssue(
                      file.path,
                      line,
                      `فرانت‌اند در شاخهٔ خطای ${meta.method} ${meta.path} فیلد «${prop}» را بررسی می‌کند، اما پاسخ خطای سرور آن را ندارد (کلیدهای خطای سرور: ${[...matched.errorKeys].join(", ")}).`,
                      `Align error JSON fields between ${file.path} and server/app.ts for ${meta.method} ${meta.path}.`,
                    );
                  }
                }
              }
            }
            ts.forEachChild(cNode, scanGuardCondition);
          };
          scanGuardCondition(node.expression);

          const nextErrVars = new Set([...errorBranchRespVars, ...condFailureRespVars]);
          walkScope(node.thenStatement, new Map(fetchVars), new Map(jsonVars), nextErrVars);
          if (node.elseStatement) walkScope(node.elseStatement, new Map(fetchVars), new Map(jsonVars), errorBranchRespVars);
          return;
        }

        if (
          ts.isPropertyAccessExpression(node) &&
          ts.isIdentifier(node.expression) &&
          jsonVars.has(node.expression.text)
        ) {
          const dataVar = node.expression.text;
          const meta = jsonVars.get(dataVar)!;
          const { groupNode, props } = collectFallbackPropertyGroup(ts, node, dataVar);
          if (props.length > 0 && !visitedGroups.has(groupNode)) {
            visitedGroups.add(groupNode);
            const matched = backendContracts.find(
              (c) => c.method === meta.method && exactRouteMatches(meta.path, c.path),
            );
            if (matched) {
              const inErrorBranch = meta.respVar !== null && errorBranchRespVars.has(meta.respVar);
              if (inErrorBranch) {
                if (!matched.errorDynamic && matched.errorKeys.size > 0) {
                  const anyMatch = props.some((p) => matched.errorKeys.has(p));
                  if (!anyMatch) {
                    const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
                    emitIssue(
                      file.path,
                      line,
                      `فرانت‌اند در مدیریت خطای ${meta.method} ${meta.path} فیلد «${props.join(" / ")}» را می‌خواند، اما سرور در پاسخ خطا فقط کلیدهای (${[...matched.errorKeys].join(", ")}) را برمی‌گرداند.`,
                      `Read the actual error fields (${[...matched.errorKeys].join(", ")}) in ${file.path} or align server/app.ts error responses for ${meta.method} ${meta.path}.`,
                    );
                  }
                }
              } else if (!matched.successDynamic && matched.successKeys.size > 0) {
                const anyMatch = props.some((p) => matched.successKeys.has(p));
                if (!anyMatch) {
                  const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
                  emitIssue(
                    file.path,
                    line,
                    `فرانت‌اند در پاسخ موفق ${meta.method} ${meta.path} فیلد «${props.join(" / ")}» را می‌خواند، اما سرور فقط کلیدهای (${[...matched.successKeys].join(", ")}) را برمی‌گرداند.`,
                    `Align the success JSON keys between ${file.path} and server/app.ts for ${meta.method} ${meta.path}.`,
                  );
                }
              }
            }
          }
        }

        ts.forEachChild(node, (child) => walkScope(child, fetchVars, jsonVars, errorBranchRespVars));
      };
      walkScope(scopeNode, new Map(), new Map(), new Set());
    };

    const walkFunctions = (node: tsTypes.Node) => {
      if (
        (ts.isFunctionDeclaration(node) ||
          ts.isFunctionExpression(node) ||
          ts.isArrowFunction(node) ||
          ts.isMethodDeclaration(node)) &&
        node.body
      ) {
        inspectScope(node.body);
      }
      ts.forEachChild(node, walkFunctions);
    };
    walkFunctions(sf);
  }

  return issues;
}

export function extractBackendRoutePrefixes(files: GeneratedFile[]): string[] {
  const routes = new Set<string>();
  const re = /\.(?:get|post|put|patch|delete|all|route)\s*\(\s*["'](\/[^"']*)["']/g;
  for (const file of files) {
    if (!file.path.startsWith("server/")) continue;
    for (const match of file.content.matchAll(re)) {
      const raw = match[1];
      if (!raw) continue;
      routes.add(raw.startsWith("/api/") ? raw : `/api${raw === "/" ? "" : raw}`);
    }
  }
  return [...routes];
}

export function routeMatches(clientPath: string, serverRoutes: string[]): boolean {
  const cParts = clientPath.split("/").filter(Boolean);
  for (const server of serverRoutes) {
    const sParts = server.split("/").filter(Boolean);
    if (sParts.length === cParts.length) {
      let ok = true;
      for (let i = 0; i < cParts.length; i++) {
        if (sParts[i]!.startsWith(":") || cParts[i]!.startsWith(":")) continue;
        if (sParts[i] !== cParts[i]) {
          ok = false;
          break;
        }
      }
      if (ok) return true;
    }
    // Also accept mounted sub-routers (e.g., app.route("/orders", ordersRouter) matching /api/orders/:id)
    if (sParts.length < cParts.length && sParts.every((seg, i) => seg === cParts[i])) {
      return true;
    }
  }
  return false;
}

/**
 * Runs deterministic auto-healing, template rendering, and real in-process TypeScript
 * syntax + import + dependency + entry-export + contract verification.
 */
export function healAndVerifyProject(input: {
  template: AppTemplate;
  slug: string;
  spec: AppSpec;
  aiFiles: GeneratedFile[];
  libraries: string[];
  lockedPaths: Set<string>;
  checkResponseContracts?: boolean;
}): StaticVerificationResult {
  const healed = autoHealGeneratedCode({
    template: input.template,
    spec: input.spec,
    aiFiles: input.aiFiles,
    libraries: input.libraries,
    lockedPaths: input.lockedPaths,
  });

  const issues: VerificationIssue[] = [];
  let rendered: RenderResult | undefined;

  try {
    rendered = renderProject({
      template: input.template,
      slug: input.slug,
      spec: input.spec,
      aiFiles: healed.aiFiles,
      requestedLibraries: healed.libraries,
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    issues.push({
      severity: "blocking",
      category: "entry",
      file: input.template === "expo" ? "App.tsx" : "src/App.tsx",
      message: detail,
      fix: `Ensure required entry files exist and follow template ownership rules: ${detail}`,
    });
    return {
      verification: {
        status: "failed",
        checks: [{ name: "render", status: "failed", detail }],
        log: detail,
        screenshots: [],
      },
      issues,
      autoFixes: healed.autoFixes,
      aiFiles: healed.aiFiles,
      libraries: healed.libraries,
    };
  }

  const allFiles = rendered.files;
  const allFileSet = new Set(allFiles.map((f) => f.path));
  const aiFiles = rendered.aiFiles;

  // Installed packages from rendered package.json
  const pkgFile = allFiles.find((f) => f.path === "package.json");
  const installedPackages = new Set<string>([
    ...BASE_TEMPLATE_PACKAGES[input.template],
    ...(input.spec.needsBackend ? BACKEND_BASE_PACKAGES : []),
  ]);
  if (pkgFile) {
    try {
      const parsed = JSON.parse(pkgFile.content) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      for (const name of Object.keys(parsed.dependencies ?? {})) installedPackages.add(name);
      for (const name of Object.keys(parsed.devDependencies ?? {})) installedPackages.add(name);
    } catch {
      // ignore
    }
  }

  // Check 1: Unresolved known-library exports & rejected render warnings
  const contractErrors: string[] = [];
  for (const item of rendered.unresolvedImports) {
    const msg = `ایمپورت «${item.name}» در کتابخانه ${item.module} وجود ندارد.`;
    contractErrors.push(`${item.file}: ${msg}`);
    issues.push({
      severity: "blocking",
      category: "imports",
      file: item.file,
      message: msg,
      fix: `Replace or remove invalid named import "${item.name}" from "${item.module}" in ${item.file}.`,
    });
  }
  const hardWarnings = rendered.warnings.filter((w) => /نادیده گرفته شد|رد شد|مجاز نیست|بزرگ|خارج از فهرست/.test(w));
  for (const warn of hardWarnings) {
    contractErrors.push(warn);
    issues.push({
      severity: "blocking",
      category: "packages",
      file: "package.json",
      message: warn,
      fix: `Remove disallowed library or forbidden path referenced by warning: ${warn}`,
    });
  }

  // Check 2: Entry exports
  const entryPath = input.template === "expo" ? "App.tsx" : "src/App.tsx";
  const entryFile = aiFiles.find((f) => f.path === entryPath);
  const entryErrors: string[] = [];
  if (!entryFile) {
    entryErrors.push(`فایل اصلی ${entryPath} وجود ندارد.`);
    issues.push({
      severity: "blocking",
      category: "entry",
      file: entryPath,
      message: `فایل اصلی ${entryPath} وجود ندارد.`,
      fix: `Create ${entryPath} with a default-exported React component.`,
    });
  } else if (!hasDefaultExport(entryPath, entryFile.content)) {
    entryErrors.push(`فایل ${entryPath} باید export default داشته باشد.`);
    issues.push({
      severity: "blocking",
      category: "entry",
      file: entryPath,
      message: `فایل ${entryPath} باید export default داشته باشد.`,
      fix: `Export the root component as "export default function App()" in ${entryPath}.`,
    });
  }

  if (input.spec.needsBackend) {
    const serverFile = aiFiles.find((f) => f.path === "server/app.ts");
    if (!serverFile) {
      entryErrors.push("فایل server/app.ts وجود ندارد.");
      issues.push({
        severity: "blocking",
        category: "backend",
        file: "server/app.ts",
        message: "فایل server/app.ts وجود ندارد.",
        fix: "Create server/app.ts exporting `export const app = createApi()`.",
      });
    } else if (!hasNamedExport("server/app.ts", serverFile.content, "app")) {
      entryErrors.push("فایل server/app.ts باید `export const app` داشته باشد.");
      issues.push({
        severity: "blocking",
        category: "backend",
        file: "server/app.ts",
        message: "فایل server/app.ts باید `export const app` داشته باشد.",
        fix: "Export the Hono instance as `export const app = createApi()` in server/app.ts.",
      });
    }
  }

  // Check 3, 4, 5, 6: Per-file TS/JSX syntax, relative imports, package allowlist, template boundaries, security scan
  const syntaxErrors: string[] = [];
  const relativeImportErrors: string[] = [];
  const packageErrors: string[] = [];
  const templateErrors: string[] = [];
  const securityErrors: string[] = [];

  const SECRET_PATTERNS: { name: string; re: RegExp }[] = [
    { name: "OpenAI API key", re: /\bsk-(?:proj-|live-)?[A-Za-z0-9_-]{24,}\b/ },
    { name: "GitHub token", re: /\b(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{20,}\b/ },
    { name: "Google API key", re: /\bAIza[0-9A-Za-z_-]{25,}\b/ },
    { name: "AWS access key", re: /\bAKIA[0-9A-Z]{16}\b/ },
  ];

  for (const file of aiFiles) {
    if (!CODE_FILE_RE.test(file.path)) continue;

    // Security scan: block unsafe SQL interpolation, dynamic code execution, and hardcoded credentials
    if (file.path.startsWith("server/") && /\bsql\.unsafe\s*\(/.test(file.content)) {
      const msg = `استفاده از sql.unsafe در ${file.path} خطر تزریق SQL دارد و مجاز نیست.`;
      securityErrors.push(msg);
      issues.push({
        severity: "blocking",
        category: "security",
        file: file.path,
        message: msg,
        fix: `Replace sql.unsafe(...) in ${file.path} with parameterized postgres.js tagged template queries sql\`...\`.`,
      });
    }
    if (/\b(?:eval\s*\(|new\s+Function\s*\()/.test(file.content)) {
      const msg = `اجرای پویا با eval یا new Function در ${file.path} به دلایل امنیتی مجاز نیست.`;
      securityErrors.push(msg);
      issues.push({
        severity: "blocking",
        category: "security",
        file: file.path,
        message: msg,
        fix: `Remove eval() / new Function() from ${file.path} and use safe TypeScript expressions instead.`,
      });
    }
    for (const secret of SECRET_PATTERNS) {
      if (secret.re.test(file.content)) {
        const msg = `کلید محرمانه (${secret.name}) به‌صورت مستقیم در ${file.path} قرار گرفته است.`;
        securityErrors.push(msg);
        issues.push({
          severity: "blocking",
          category: "security",
          file: file.path,
          message: msg,
          fix: `Remove hardcoded ${secret.name} from ${file.path}; never embed secrets in generated source code.`,
        });
      }
    }

    // Syntax check via real TypeScript parser
    const fileSyntax = checkTypeScriptSyntax(file.path, file.content);
    for (const err of fileSyntax) {
      syntaxErrors.push(`${err.file}:${err.line ?? 1} — ${err.message}`);
      issues.push(err);
    }

    const isBackendFile = file.path.startsWith("server/");
    const specifiers = extractModuleSpecifiers(file.path, file.content);
    for (const { specifier, line } of specifiers) {
      if (isRelativeImport(specifier)) {
        if (!resolveRelativeTarget(file.path, specifier, allFileSet)) {
          const msg = `مسیر نسبی «${specifier}» در فایل ${file.path} (خط ${line}) پیدا نشد.`;
          relativeImportErrors.push(msg);
          issues.push({
            severity: "blocking",
            category: "imports",
            file: file.path,
            line,
            message: msg,
            fix: `Create the missing file "${specifier}" or fix the relative import path in ${file.path} (line ${line}).`,
          });
        }
        if (input.template === "expo" && specifier.endsWith(".css")) {
          const msg = `فایل‌های CSS (${specifier}) در Expo مجاز نیستند.`;
          templateErrors.push(`${file.path}: ${msg}`);
          issues.push({
            severity: "blocking",
            category: "template",
            file: file.path,
            line,
            message: msg,
            fix: `Remove CSS import "${specifier}" in ${file.path} and use React Native StyleSheet instead.`,
          });
        }
        continue;
      }

      // Built-in Node modules allowed only in backend
      const pkg = packageNameOf(specifier);
      if (specifier.startsWith("node:") || (isBackendFile && NODE_BUILTINS.has(pkg))) {
        if (!isBackendFile) {
          const msg = `ماژول سمت سرور «${specifier}» در کد فرانت‌اند (${file.path}) قابل استفاده نیست.`;
          templateErrors.push(msg);
          issues.push({
            severity: "blocking",
            category: "template",
            file: file.path,
            line,
            message: msg,
            fix: `Remove Node.js builtin import "${specifier}" from client file ${file.path}.`,
          });
        }
        continue;
      }

      // Template cross-contamination check
      if (input.template === "expo" && (pkg === "react-dom" || pkg === "tailwindcss")) {
        const msg = `کتابخانه وب «${pkg}» در پروژه Expo مجاز نیست.`;
        templateErrors.push(`${file.path}: ${msg}`);
        issues.push({
          severity: "blocking",
          category: "template",
          file: file.path,
          line,
          message: msg,
          fix: `Remove web-only import "${pkg}" from Expo file ${file.path}.`,
        });
        continue;
      }
      if (input.template !== "expo" && pkg === "react-native") {
        const msg = `کتابخانه «react-native» در قالب ${input.template} مجاز نیست.`;
        templateErrors.push(`${file.path}: ${msg}`);
        issues.push({
          severity: "blocking",
          category: "template",
          file: file.path,
          line,
          message: msg,
          fix: `Replace react-native import with standard React + Tailwind HTML elements in ${file.path}.`,
        });
        continue;
      }

      // Check package is installed in package.json
      if (!installedPackages.has(pkg)) {
        const msg = `پکیج «${pkg}» در فهرست کتابخانه‌های مجاز پروژه وجود ندارد (${file.path} خط ${line}).`;
        packageErrors.push(msg);
        issues.push({
          severity: "blocking",
          category: "packages",
          file: file.path,
          line,
          message: msg,
          fix: `Remove import of unavailable package "${pkg}" in ${file.path} and implement it using React/Tailwind or an allowed library (${Object.keys(ALLOWED_LIBRARIES[input.template]).join(", ")}).`,
        });
      }
    }

    // Check for lazy truncation markers (`// ... rest of file`, `/* ... existing code */`)
    const truncMatch = TRUNCATION_MARKER_RE.exec(file.content);
    if (truncMatch) {
      const line = file.content.slice(0, truncMatch.index).split("\n").length;
      const msg = `فایل ${file.path} (خط ${line}) شامل متن ناقص یا خلاصه‌شده («${truncMatch[0].trim()}») است.`;
      syntaxErrors.push(`${file.path}:${line} — ${msg}`);
      issues.push({
        severity: "blocking",
        category: "syntax",
        file: file.path,
        line,
        message: msg,
        fix: `Replace the truncated placeholder comment "${truncMatch[0].trim()}" in ${file.path} (line ${line}) with the complete, working implementation.`,
      });
    }
  }

  // Check 5.5: Local AST cross-file export/import binding verification across ALL project & template files
  const allExportsMap = new Map<string, FileExportInfo>();
  for (const file of allFiles) {
    if (CODE_FILE_RE.test(file.path)) {
      allExportsMap.set(file.path, extractFileExports(file.path, file.content));
    }
  }

  function resolveExportsRecursive(targetPath: string, visited = new Set<string>()): { hasDefault: boolean; named: Set<string> } {
    if (visited.has(targetPath)) return { hasDefault: false, named: new Set() };
    visited.add(targetPath);
    const own = allExportsMap.get(targetPath);
    if (!own) return { hasDefault: false, named: new Set() };
    const named = new Set<string>(own.named);
    for (const reSpec of own.reExportAllFrom) {
      if (!isRelativeImport(reSpec)) continue;
      const subTarget = resolveRelativeTargetPath(targetPath, reSpec, allFileSet);
      if (subTarget) {
        const sub = resolveExportsRecursive(subTarget, visited);
        for (const n of sub.named) named.add(n);
      }
    }
    return { hasDefault: own.hasDefault, named };
  }

  const tsMod = loadTypeScript();
  if (tsMod) {
    for (const file of aiFiles) {
      if (!CODE_FILE_RE.test(file.path)) continue;
      const sf = createTsSourceFile(file.path, file.content);
      if (!sf) continue;
      for (const stmt of sf.statements) {
        if (!tsMod.isImportDeclaration(stmt) || !stmt.importClause || !tsMod.isStringLiteral(stmt.moduleSpecifier)) continue;
        const specPath = stmt.moduleSpecifier.text;
        if (!isRelativeImport(specPath)) continue;
        const targetPath = resolveRelativeTargetPath(file.path, specPath, allFileSet);
        if (!targetPath || !CODE_FILE_RE.test(targetPath)) continue;

        const targetExports = resolveExportsRecursive(targetPath);
        const line = sf.getLineAndCharacterOfPosition(stmt.moduleSpecifier.getStart(sf)).line + 1;
        const availableList = [
          ...(targetExports.hasDefault ? ["default"] : []),
          ...[...targetExports.named].sort(),
        ].join(", ");

        // Check default import binding
        if (stmt.importClause.name && !targetExports.hasDefault) {
          const defName = stmt.importClause.name.text;
          const msg = `فایل «${targetPath}» فاقد export default است، اما در ${file.path} (خط ${line}) به‌صورت پیش‌فرض (${defName}) ایمپورت شده است.`;
          relativeImportErrors.push(msg);
          issues.push({
            severity: "blocking",
            category: "imports",
            file: file.path,
            line,
            message: msg,
            fix: `Fix default import "${defName}" from "${specPath}" in ${file.path}:${line}. Available exports in ${targetPath}: [${availableList || "none"}].`,
          });
        }

        // Check named import bindings
        const nb = stmt.importClause.namedBindings;
        if (nb && tsMod.isNamedImports(nb)) {
          for (const el of nb.elements) {
            const importedName = (el.propertyName ?? el.name).text;
            if (importedName === "default") {
              if (!targetExports.hasDefault) {
                const msg = `فایل «${targetPath}» فاقد export default است (${file.path} خط ${line}).`;
                relativeImportErrors.push(msg);
                issues.push({
                  severity: "blocking",
                  category: "imports",
                  file: file.path,
                  line,
                  message: msg,
                  fix: `Remove default import from "${specPath}" in ${file.path}:${line}. Available exports in ${targetPath}: [${availableList || "none"}].`,
                });
              }
              continue;
            }
            if (!targetExports.named.has(importedName)) {
              const msg = `نماد «${importedName}» در فایل «${targetPath}» اکسپورت نشده است (${file.path} خط ${line}).`;
              relativeImportErrors.push(msg);
              issues.push({
                severity: "blocking",
                category: "imports",
                file: file.path,
                line,
                message: msg,
                fix: `Fix missing named import "${importedName}" from "${specPath}" in ${file.path}:${line}. Available exports in ${targetPath}: [${availableList || "none"}].`,
              });
            }
          }
        }
      }
    }
  }

  // Check 5.75: In-process Virtual-FS TypeScript semantic typecheck (only when no syntax errors block AST typing)
  if (syntaxErrors.length === 0) {
    const aiPathSet = new Set(aiFiles.map((f) => f.path));
    const semanticIssues = runVirtualSemanticTypecheck({
      allFiles,
      aiFilePaths: aiPathSet,
      template: input.template,
    });
    for (const sem of semanticIssues) {
      // Avoid duplicating local import/export errors already caught above
      if ((sem.code === 2305 || sem.code === 2613 || sem.code === 2614) && relativeImportErrors.length > 0) {
        continue;
      }
      syntaxErrors.push(`${sem.file}:${sem.line} — ${sem.message}`);
      issues.push({
        severity: "blocking",
        category: "syntax",
        file: sem.file,
        line: sem.line,
        message: sem.message,
        fix: sem.fix,
      });
    }
  }

  // Check 6: Frontend <-> Backend API route alignment & SQL table alignment
  const apiWarnings: string[] = [];
  if (input.spec.needsBackend) {
    const clientPaths = extractFrontendApiPaths(aiFiles);
    const serverRoutes = extractBackendRoutePrefixes(aiFiles);
    for (const cp of clientPaths) {
      if (cp === "/api/health") continue;
      if (!routeMatches(cp, serverRoutes)) {
        const msg = `مسیر فراخوانی‌شده در فرانت‌اند (${cp}) با مسیرهای ثبت‌شده در server/app.ts (${serverRoutes.join(", ") || "هیچ"}) هم‌خوانی ندارد.`;
        apiWarnings.push(msg);
        issues.push({
          severity: "blocking",
          category: "backend",
          file: "server/app.ts",
          message: msg,
          fix: `Align frontend apiFetch("${cp}") with the matching route in server/app.ts (remember createApi() already mounts under /api).`,
        });
      }
    }

    // Verify every table queried by server/*.ts exists in db/schema.sql
    const schemaFile = aiFiles.find((f) => f.path === "db/schema.sql");
    if (schemaFile) {
      const definedTables = extractDefinedSqlTables(schemaFile.content);
      if (definedTables.size > 0) {
        for (const sFile of aiFiles) {
          if (!sFile.path.startsWith("server/") || !CODE_FILE_RE.test(sFile.path)) continue;
          const cteNames = extractSqlCteNames(sFile.content);
          for (const table of extractQueriedSqlTables(sFile.content)) {
            if (definedTables.has(table) || cteNames.has(table)) continue;
            const msg = `جدول «${table}» در ${sFile.path} استفاده شده اما در db/schema.sql تعریف نشده است.`;
            apiWarnings.push(msg);
            issues.push({
              severity: "blocking",
              category: "backend",
              file: "db/schema.sql",
              message: msg,
              fix: `Add CREATE TABLE IF NOT EXISTS ${table} (...) to db/schema.sql or align the table name in ${sFile.path} with defined tables: [${[...definedTables].join(", ")}].`,
            });
          }
        }
      }
    }
    for (const bodyIssue of input.checkResponseContracts ? checkApiResponseBodyAlignment(aiFiles) : []) {
      apiWarnings.push(`${bodyIssue.file}${bodyIssue.line ? `:${bodyIssue.line}` : ""} — ${bodyIssue.message}`);
      issues.push(bodyIssue);
    }
  }

  const checks: Verification["checks"] = [
    {
      name: "typecheck",
      status: syntaxErrors.length ? "failed" : "passed",
      detail: syntaxErrors.length ? syntaxErrors.join("\n") : "ساختار و تایپ‌های TypeScript و JSX همهٔ فایل‌ها بدون خطا تأیید شد.",
    },
    {
      name: "entry-exports",
      status: entryErrors.length ? "failed" : "passed",
      detail: entryErrors.length ? entryErrors.join("\n") : "فایل‌های ورودی و exportهای اصلی معتبر هستند.",
    },
    {
      name: "relative-imports",
      status: relativeImportErrors.length ? "failed" : "passed",
      detail: relativeImportErrors.length ? relativeImportErrors.join("\n") : "تمام ایمپورت‌ها و خروجی‌های داخلی فایل‌ها معتبر و هم‌خوان هستند.",
    },
    {
      name: "source-contract",
      status: contractErrors.length + packageErrors.length + templateErrors.length ? "failed" : "passed",
      detail:
        contractErrors.length + packageErrors.length + templateErrors.length
          ? [...contractErrors, ...packageErrors, ...templateErrors].join("\n")
          : "همهٔ کتابخانه‌ها، ایمپورت‌ها و محدودیت‌های قالب تأیید شدند.",
    },
    {
      name: "security-scan",
      status: securityErrors.length ? "failed" : "passed",
      detail: securityErrors.length
        ? securityErrors.join("\n")
        : "بررسی امنیتی کد (تزریق SQL، اجرای پویا و عدم وجود کلید محرمانه) بدون خطا بود.",
    },
  ];

  if (input.spec.needsBackend) {
    checks.push({
      name: "api-alignment",
      status: apiWarnings.length ? "failed" : "passed",
      detail: apiWarnings.length ? apiWarnings.join("\n") : "مسیرهای API و جداول دیتابیس بین فرانت‌اند و سرور هماهنگ هستند.",
    });
  }

  const hasBlocking = issues.some((issue) => issue.severity === "blocking");
  const logLines = [
    ...healed.autoFixes.map((fix) => `[auto-fix] ${fix}`),
    ...issues.map((issue) => `[${issue.severity}] ${issue.file}${issue.line ? `:${issue.line}` : ""} — ${issue.message}`),
  ];

  return {
    rendered,
    verification: {
      status: hasBlocking ? "failed" : "passed",
      checks,
      log: logLines.join("\n"),
      screenshots: [],
    },
    issues,
    autoFixes: healed.autoFixes,
    aiFiles,
    libraries: healed.libraries,
  };
}

const SQL_RESERVED_WORDS = new Set([
  "select",
  "where",
  "set",
  "values",
  "unnest",
  "generate_series",
  "json_to_recordset",
  "jsonb_to_recordset",
  "jsonb_array_elements",
  "lateral",
  "only",
  "information_schema",
  "pg_catalog",
  "pg_tables",
  "dual",
]);

function extractDefinedSqlTables(ddl: string): Set<string> {
  const tables = new Set<string>();
  const re = /\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?/gi;
  for (const m of ddl.matchAll(re)) {
    if (m[1]) tables.add(m[1].toLowerCase());
  }
  return tables;
}

function extractSqlCteNames(source: string): Set<string> {
  const ctes = new Set<string>();
  const re = /\b(?:WITH|,)\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+AS\s*\(/gi;
  for (const m of source.matchAll(re)) {
    if (m[1]) ctes.add(m[1].toLowerCase());
  }
  return ctes;
}

function extractQueriedSqlTables(source: string): Set<string> {
  const tables = new Set<string>();
  // Only scan inside sql`...` tagged template literals to avoid matching English comments/strings
  const sqlBlockRe = /\bsql`([\s\S]*?)`/g;
  const tableRefRe = /\b(?:FROM|JOIN|INTO|UPDATE)\s+(?:ONLY\s+)?(?:public\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?/gi;
  for (const block of source.matchAll(sqlBlockRe)) {
    const query = (block[1] ?? "").replace(/\$\{[^}]*\}/g, " $param ");
    for (const m of query.matchAll(tableRefRe)) {
      const name = m[1]?.toLowerCase();
      if (name && !SQL_RESERVED_WORDS.has(name)) {
        tables.add(name);
      }
    }
  }
  return tables;
}

/**
 * Runs a real in-memory esbuild bundle check for Web & Capacitor projects using the exact
 * same virtual bundler as Live Preview and 1-Click Publish. Guarantees that every verified
 * project bundles cleanly on the very first render!
 */
export async function verifyWebBundle(input: {
  files: GeneratedFile[];
  spec: AppSpec;
  template: AppTemplate;
  slug: string;
}): Promise<{ check: Verification["checks"][number]; issues: VerificationIssue[] }> {
  if (input.template === "expo") {
    return {
      check: {
        name: "bundle-check",
        status: "skipped",
        detail: "بررسی بستهٔ وب برای قالب بومی Expo اعمال نمی‌شود.",
      },
      issues: [],
    };
  }

  const preview = await buildLivePreviewHtml({
    files: input.files,
    spec: input.spec,
    template: input.template,
    slug: input.slug,
  });

  if (preview.ok) {
    return {
      check: {
        name: "bundle-check",
        status: "passed",
        detail: `بسته‌بندی واقعی esbuild و Tailwind v4 با موفقیت انجام شد (${Math.round((preview.bundledBytes ?? 0) / 1024)} KB).`,
      },
      issues: [],
    };
  }

  if (preview.reason === "compiler-unavailable") {
    return {
      check: {
        name: "bundle-check",
        status: "skipped",
        detail: "موتور esbuild در محیط فعلی در دسترس نبود.",
      },
      issues: [],
    };
  }

  const rawError = preview.error ?? "خطا در بسته‌بندی پیش‌نمایش زنده";
  const fileMatch = rawError.match(/(src\/[A-Za-z0-9_./-]+\.(?:tsx?|jsx?))(?::(\d+))?/);
  const file = fileMatch?.[1] ?? "src/App.tsx";
  const line = fileMatch?.[2] ? Number(fileMatch[2]) : undefined;

  return {
    check: {
      name: "bundle-check",
      status: "failed",
      detail: rawError,
    },
    issues: [
      {
        severity: "blocking",
        category: "bundle",
        file,
        ...(line ? { line } : {}),
        message: `خطای بسته‌بندی واقعی (esbuild): ${rawError}`,
        fix: `Fix the bundling error reported by esbuild in ${file}${line ? `:${line}` : ""}: ${rawError}`,
      },
    ],
  };
}
