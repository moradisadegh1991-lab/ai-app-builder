import path from "node:path";
import type { AppTemplate } from "../db/schema";
import type { AppSpec } from "../spec";
import { ALLOWED_LIBRARIES } from "../templates/libraries";
import type { GeneratedFile } from "../templates/types";
import type { Architecture } from "./contracts";
import {
  checkTypeScriptSyntax,
  extractBackendRoutePrefixes,
  extractModuleSpecifiers,
  hasNamedExport,
  healAndVerifyProject,
  routeMatches,
  type StaticVerificationResult,
} from "./verifier";

export const BACKEND_SCHEMA_MAX_OUTPUT_TOKENS = 6000;
export const BACKEND_LOGIC_MAX_OUTPUT_TOKENS = 12000;

const SECRET_PATTERNS: { name: string; re: RegExp }[] = [
  { name: "OpenAI API key", re: /\bsk-(?:proj-|live-)?[A-Za-z0-9_-]{24,}\b/ },
  { name: "GitHub token", re: /\b(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{20,}\b/ },
  { name: "Google API key", re: /\bAIza[0-9A-Za-z_-]{25,}\b/ },
  { name: "AWS access key", re: /\bAKIA[0-9A-Z]{16}\b/ },
];

const BACKEND_BASE_PACKAGES = new Set(["hono", "@hono/node-server", "postgres"]);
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

function normalizePath(raw: string): string {
  return raw.replace(/\\/g, "/").trim().replace(/^\.\/+/, "");
}

function packageNameOf(specifier: string): string {
  if (specifier.startsWith("node:")) return specifier.slice(5);
  if (specifier.startsWith("@")) {
    const parts = specifier.split("/");
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : specifier;
  }
  return specifier.split("/")[0] ?? specifier;
}

function hasBalancedParentheses(sqlText: string): boolean {
  let depth = 0;
  let inSingleQuote = false;
  for (let i = 0; i < sqlText.length; i++) {
    const ch = sqlText[i]!;
    if (ch === "'" && sqlText[i - 1] !== "\\") {
      if (inSingleQuote && sqlText[i + 1] === "'") {
        i++;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      continue;
    }
    if (inSingleQuote) continue;
    if (ch === "(") depth++;
    else if (ch === ")") {
      depth--;
      if (depth < 0) return false;
    }
  }
  return !inSingleQuote && depth === 0;
}

/**
 * Checks whether a brace/bracket-delimited API contract string (e.g. TypeScript-style
 * `{ categories: [{ id: string, name: string }] }` or `[{ id: number, name: string }]`)
 * has balanced delimiters and closed string literals rather than being truncated mid-output.
 */
function isBalancedContractShape(trimmed: string): boolean {
  const expectedEnd = trimmed.startsWith("{") ? "}" : trimmed.startsWith("[") ? "]" : "";
  if (!expectedEnd || !trimmed.endsWith(expectedEnd)) return false;

  const stack: string[] = [];
  let quote: '"' | "'" | null = null;
  let escaped = false;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i]!;
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "{" || ch === "[" || ch === "(") {
      stack.push(ch);
    } else if (ch === "}" || ch === "]" || ch === ")") {
      const open = stack.pop();
      if (
        (ch === "}" && open !== "{") ||
        (ch === "]" && open !== "[") ||
        (ch === ")" && open !== "(")
      ) {
        return false;
      }
    }
  }

  return quote === null && stack.length === 0;
}

/**
 * Validates the shared structured contract produced by `architecture` before it is saved
 * as a checkpoint when staged backend generation is enabled.
 */
export function validateArchitectureContract(architecture: Architecture, needsBackend: boolean): Architecture {
  if (!needsBackend) return architecture;

  if (!architecture.api.length) {
    throw new Error("اعتبارسنجی قرارداد مشترک ناموفق بود: حداقل یک مسیر API برای بک‌اند الزامی است.");
  }
  if (!architecture.tables?.length) {
    throw new Error("اعتبارسنجی قرارداد مشترک ناموفق بود: حداقل یک جدول پایگاه‌داده در قرارداد الزامی است.");
  }
  for (const endpoint of architecture.api) {
    for (const [field, value] of [
      ["request", endpoint.request],
      ["response", endpoint.response],
    ] as const) {
      if (value.includes("[object Object]")) {
        throw new Error(
          `اعتبارسنجی قرارداد مشترک ناموفق بود: فیلد ${field} برای ${endpoint.method} ${endpoint.path} ساختار JSON معتبر ندارد.`,
        );
      }
      const trimmed = value.trim();
      if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
        try {
          JSON.parse(trimmed);
        } catch {
          if (!isBalancedContractShape(trimmed)) {
            throw new Error(
              `اعتبارسنجی قرارداد مشترک ناموفق بود: فیلد ${field} برای ${endpoint.method} ${endpoint.path} JSON ناقص دارد.`,
            );
          }
        }
      }
    }
  }
  return architecture;
}

function toSnakeCase(name: string): string {
  return name
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
}

function addNumberForms(base: string, target: Set<string>) {
  if (!base) return;
  target.add(base);
  const compact = base.replace(/_/g, "");
  if (compact) target.add(compact);
  if (base.endsWith("ies") && base.length > 3) {
    target.add(`${base.slice(0, -3)}y`);
  } else if (base.endsWith("y") && base.length > 1 && !/[aeiou]y$/.test(base)) {
    target.add(`${base.slice(0, -1)}ies`);
  }
  if (base.endsWith("es") && base.length > 2) {
    target.add(base.slice(0, -2));
    target.add(base.slice(0, -1));
  } else if (base.endsWith("s") && base.length > 1) {
    target.add(base.slice(0, -1));
  } else {
    target.add(`${base}s`);
    target.add(`${base}es`);
  }
}

export function tableNameVariants(name: string): Set<string> {
  const clean = name.trim().replace(/^"+|"+$/g, "").toLowerCase();
  const snake = toSnakeCase(name);
  const variants = new Set<string>();
  addNumberForms(clean, variants);
  addNumberForms(snake, variants);
  for (const existing of [...variants]) {
    const compacted = existing.replace(/_/g, "");
    if (compacted) variants.add(compacted);
  }
  return variants;
}

export function extractDefinedSqlTables(sqlContent: string): string[] {
  const tables: string[] = [];
  const re = /\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:"?[a-zA-Z0-9_]+"?\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(sqlContent)) !== null) {
    if (match[1]) tables.push(match[1]);
  }
  return tables;
}

export function findMissingArchitectureTables(
  sqlContent: string,
  architecture: Architecture | null,
): { name: string; columns: string[] }[] {
  const definedTables = extractDefinedSqlTables(sqlContent);
  const definedVariantSet = new Set<string>();
  for (const defined of definedTables) {
    for (const v of tableNameVariants(defined)) {
      definedVariantSet.add(v);
    }
  }
  const missing: { name: string; columns: string[] }[] = [];
  for (const table of architecture?.tables ?? []) {
    const cleanName = table.name.trim().replace(/^"+|"+$/g, "");
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(cleanName)) continue;
    const variants = tableNameVariants(cleanName);
    const matched = [...variants].some((v) => definedVariantSet.has(v));
    if (!matched) {
      missing.push({ name: cleanName, columns: table.columns ?? [] });
    }
  }
  return missing;
}

function inferPostgresColumnType(colName: string): string {
  const snake = toSnakeCase(colName);
  if (
    /(?:^|_)(?:toman|price|amount|total|count|qty|quantity|sort|order|minutes|duration|stock|capacity|remaining|age|year|rating)(?:$|_)/.test(
      snake,
    )
  ) {
    return "INTEGER NOT NULL DEFAULT 0";
  }
  if (/^(?:is|has|can|should|active|enabled)_/.test(snake) || /^(?:isactive|active|enabled)$/.test(snake.replace(/_/g, ""))) {
    return "BOOLEAN NOT NULL DEFAULT true";
  }
  if (/(?:_json|^items$|^metadata$|^services$)/.test(snake)) {
    return "JSONB NOT NULL DEFAULT '[]'::jsonb";
  }
  if (/(?:created_at|updated_at)$/.test(snake)) {
    return "TIMESTAMPTZ NOT NULL DEFAULT now()";
  }
  return "TEXT";
}

/**
 * Deterministically synthesizes idempotent PostgreSQL DDL for any architecture table
 * still absent from `db/schema.sql` after model self-repair passes.
 */
export function ensureDeclaredTablesInSchema(
  sqlContent: string,
  architecture: Architecture | null,
): { sql: string; synthesizedTables: string[] } {
  const missing = findMissingArchitectureTables(sqlContent, architecture);
  if (missing.length === 0) return { sql: sqlContent, synthesizedTables: [] };
  const synthesizedTables: string[] = [];
  const blocks: string[] = [];
  for (const table of missing) {
    const sqlTableName = toSnakeCase(table.name) || table.name.toLowerCase();
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(sqlTableName)) continue;
    synthesizedTables.push(sqlTableName);
    const seenCols = new Set<string>(["id"]);
    const colLines: string[] = ["  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text"];
    for (const rawCol of table.columns) {
      const colSnake = toSnakeCase(rawCol);
      if (!colSnake || seenCols.has(colSnake) || !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(colSnake)) continue;
      seenCols.add(colSnake);
      colLines.push(`  ${colSnake} ${inferPostgresColumnType(rawCol)}`);
    }
    if (!seenCols.has("created_at")) {
      colLines.push("  created_at TIMESTAMPTZ NOT NULL DEFAULT now()");
    }
    blocks.push(`CREATE TABLE IF NOT EXISTS ${sqlTableName} (\n${colLines.join(",\n")}\n);`);
  }
  const appended = `${sqlContent.trimEnd()}\n\n${blocks.join("\n\n")}\n`;
  return { sql: appended, synthesizedTables };
}

/**
 * Validates the `backend-schema` sub-step (`db/schema.sql`) before checkpoint persistence.
 */
export function validateBackendSchemaStep(
  raw: { files: GeneratedFile[]; libraries: string[]; notes: string },
  architecture: Architecture | null,
): { files: GeneratedFile[]; libraries: string[]; notes: string } {
  const schemaFile = raw.files.find((file) => normalizePath(file.path) === "db/schema.sql");
  if (!schemaFile || !schemaFile.content.trim()) {
    throw new Error("اعتبارسنجی زیرمرحلهٔ اسکیما (backend-schema) ناموفق بود: فایل db/schema.sql تولید نشده است.");
  }

  let sqlContent = schemaFile.content.trim();
  if (/\b(?:import\s+[\s\S]*?\s+from\s+["']|export\s+(?:const|default|function)\b)/.test(sqlContent)) {
    throw new Error("اعتبارسنجی زیرمرحلهٔ اسکیما ناموفق بود: فایل db/schema.sql نباید شامل کد TypeScript باشد.");
  }
  if (/\bsql\.unsafe\s*\(/i.test(sqlContent)) {
    throw new Error("اعتبارسنجی زیرمرحلهٔ اسکیما ناموفق بود: دستور ناامن sql.unsafe در اسکیما مجاز نیست.");
  }
  for (const secret of SECRET_PATTERNS) {
    if (secret.re.test(sqlContent)) {
      throw new Error(`اعتبارسنجی زیرمرحلهٔ اسکیما ناموفق بود: کلید محرمانه (${secret.name}) در db/schema.sql مجاز نیست.`);
    }
  }
  if (!/\bCREATE\s+TABLE\b/i.test(sqlContent)) {
    throw new Error("اعتبارسنجی زیرمرحلهٔ اسکیما ناموفق بود: حداقل یک دستور CREATE TABLE در db/schema.sql الزامی است.");
  }
  if (!hasBalancedParentheses(sqlContent)) {
    throw new Error("اعتبارسنجی زیرمرحلهٔ اسکیما ناموفق بود: ساختار پرانتزها یا رشته‌های SQL در db/schema.sql نامعتبر است.");
  }

  // Enforce idempotent DDL before checkpointing.
  sqlContent = sqlContent
    .replace(/\bCREATE\s+TABLE\s+(?!IF\s+NOT\s+EXISTS\b)/gi, "CREATE TABLE IF NOT EXISTS ")
    .replace(
      /\bCREATE\s+(UNIQUE\s+)?INDEX\s+(?!IF\s+NOT\s+EXISTS\b)/gi,
      (_m, unique: string | undefined) => `CREATE ${unique ?? ""}INDEX IF NOT EXISTS `,
    );

  // Verify every table declared in the shared architecture contract is defined in db/schema.sql
  // (allowing camelCase <-> snake_case and singular <-> plural equivalents).
  const missingTables = findMissingArchitectureTables(sqlContent, architecture);
  if (missingTables.length > 0) {
    throw new Error(
      `اعتبارسنجی زیرمرحلهٔ اسکیما ناموفق بود: جدول «${missingTables[0]!.name}» از قرارداد معماری در db/schema.sql تعریف نشده است.`,
    );
  }

  return {
    files: [{ path: "db/schema.sql", content: `${sqlContent}\n` }],
    libraries: [],
    notes: raw.notes,
  };
}

/**
 * Validates the `backend-logic` sub-step (`server/app.ts` + optional `server/*.ts`) before checkpoint persistence.
 */
export function validateBackendLogicStep(
  raw: { files: GeneratedFile[]; libraries: string[]; notes: string },
  ctx: {
    template: AppTemplate;
    architecture: Architecture | null;
    readOnlyPaths: readonly string[];
  },
): { files: GeneratedFile[]; libraries: string[]; notes: string } {
  const locked = new Set(ctx.readOnlyPaths.map(normalizePath));
  const accepted: GeneratedFile[] = [];

  for (const rawFile of raw.files) {
    const filePath = normalizePath(rawFile.path);
    if (!filePath.startsWith("server/") || locked.has(filePath)) continue;
    // Heal accidental double /api prefix on Hono routes before validation & checkpointing.
    const doubleApiRe = /\b(app|api)\.(get|post|put|patch|delete|all|route)\(\s*(["'])\/api(\/[^"']*)?\3/g;
    const content = rawFile.content.replace(
      doubleApiRe,
      (_full, obj: string, method: string, quote: string, rest: string | undefined) =>
        `${obj}.${method}(${quote}${rest && rest.length > 0 ? rest : "/"}${quote}`,
    );
    accepted.push({ path: filePath, content });
  }

  const appFile = accepted.find((file) => file.path === "server/app.ts");
  if (!appFile) {
    throw new Error("اعتبارسنجی زیرمرحلهٔ منطق سرور (backend-logic) ناموفق بود: فایل server/app.ts تولید نشده است.");
  }
  if (!hasNamedExport("server/app.ts", appFile.content, "app")) {
    throw new Error("اعتبارسنجی زیرمرحلهٔ منطق سرور ناموفق بود: فایل server/app.ts باید export const app داشته باشد.");
  }

  const allowedLibs = ALLOWED_LIBRARIES[ctx.template];
  const validLibraries = new Set(raw.libraries.filter((name) => Object.hasOwn(allowedLibs, name)));
  const serverFileSet = new Set([
    ...accepted.map((file) => file.path),
    "server/base.ts",
    "server/db.ts",
    "server/node.ts",
  ]);

  for (const file of accepted) {
    if (!/\.(tsx?|jsx?)$/.test(file.path)) continue;

    if (/\bsql\.unsafe\s*\(/.test(file.content)) {
      throw new Error(`اعتبارسنجی زیرمرحلهٔ منطق سرور ناموفق بود: استفاده از sql.unsafe در ${file.path} مجاز نیست.`);
    }
    if (/\b(?:eval\s*\(|new\s+Function\s*\()/.test(file.content)) {
      throw new Error(`اعتبارسنجی زیرمرحلهٔ منطق سرور ناموفق بود: استفاده از eval/new Function در ${file.path} مجاز نیست.`);
    }
    for (const secret of SECRET_PATTERNS) {
      if (secret.re.test(file.content)) {
        throw new Error(`اعتبارسنجی زیرمرحلهٔ منطق سرور ناموفق بود: کلید محرمانه (${secret.name}) در ${file.path} یافت شد.`);
      }
    }

    const syntaxIssues = checkTypeScriptSyntax(file.path, file.content);
    if (syntaxIssues.length > 0) {
      throw new Error(
        `اعتبارسنجی زیرمرحلهٔ منطق سرور ناموفق بود: ${syntaxIssues[0]!.file}:${syntaxIssues[0]!.line ?? 1} — ${syntaxIssues[0]!.message}`,
      );
    }

    for (const { specifier, line } of extractModuleSpecifiers(file.path, file.content)) {
      if (specifier.startsWith("./") || specifier.startsWith("../")) {
        const clean = specifier.split(/[?#]/)[0] ?? specifier;
        const base = path.posix.normalize(path.posix.join(path.posix.dirname(file.path), clean));
        const candidates = [base, `${base}.ts`, `${base}.js`, `${base}/index.ts`];
        if (base.endsWith(".js")) candidates.push(`${base.slice(0, -3)}.ts`);
        if (!candidates.some((candidate) => serverFileSet.has(candidate))) {
          throw new Error(
            `اعتبارسنجی زیرمرحلهٔ منطق سرور ناموفق بود: مسیر نسبی «${specifier}» در ${file.path}:${line} پیدا نشد.`,
          );
        }
        continue;
      }
      if (specifier.startsWith("node:")) continue;
      const pkg = packageNameOf(specifier);
      if (NODE_BUILTINS.has(pkg) || BACKEND_BASE_PACKAGES.has(pkg)) continue;
      if (Object.hasOwn(allowedLibs, pkg)) {
        validLibraries.add(pkg);
      } else {
        throw new Error(
          `اعتبارسنجی زیرمرحلهٔ منطق سرور ناموفق بود: پکیج غیرمجاز «${pkg}» در ${file.path}:${line} وارد شده است.`,
        );
      }
    }
  }

  // Verify every API endpoint defined in the shared contract is registered in server/*.ts.
  const registeredRoutes = extractBackendRoutePrefixes(accepted);
  for (const endpoint of ctx.architecture?.api ?? []) {
    if (endpoint.path === "/api/health") continue;
    if (!routeMatches(endpoint.path, registeredRoutes)) {
      throw new Error(
        `اعتبارسنجی زیرمرحلهٔ منطق سرور ناموفق بود: مسیر قرارداد «${endpoint.method} ${endpoint.path}» در server/app.ts پیاده‌سازی نشده است.`,
      );
    }
  }

  return {
    files: accepted,
    libraries: [...validLibraries],
    notes: raw.notes,
  };
}

export interface BackendIntegrationCheckpoint {
  status: "passed";
  checkedRoutes: string[];
  checks: { name: string; status: "passed" | "failed" | "skipped"; detail: string }[];
  autoFixes: string[];
}

/**
 * Deterministic `backend-integration` verification step validating end-to-end alignment
 * across the shared contract, `db/schema.sql`, `server/*`, and `src/*` before saving checkpoint.
 */
export function validateBackendIntegrationStep(input: {
  template: AppTemplate;
  slug: string;
  spec: AppSpec;
  architecture: Architecture | null;
  aiFiles: GeneratedFile[];
  libraries: string[];
  lockedPaths: Set<string>;
}): { checkpoint: BackendIntegrationCheckpoint; verificationResult: StaticVerificationResult } {
  const result = healAndVerifyProject({
    template: input.template,
    slug: input.slug,
    spec: input.spec,
    aiFiles: input.aiFiles,
    libraries: input.libraries,
    lockedPaths: input.lockedPaths,
    checkResponseContracts: true,
  });

  const blocking = result.issues.filter((issue) => issue.severity === "blocking");
  if (result.verification.status !== "passed" || !result.rendered || blocking.length > 0) {
    const summary = blocking
      .slice(0, 4)
      .map((issue) => `${issue.file}${issue.line ? `:${issue.line}` : ""}: ${issue.message}`)
      .join(" | ");
    throw new Error(`اعتبارسنجی زیرمرحلهٔ اتصال (backend-integration) ناموفق بود: ${summary || "عدم تطابق فرانت‌اند و بک‌اند"}`);
  }

  const serverRoutes = extractBackendRoutePrefixes(result.aiFiles);
  for (const endpoint of input.architecture?.api ?? []) {
    if (endpoint.path === "/api/health") continue;
    if (!routeMatches(endpoint.path, serverRoutes)) {
      throw new Error(
        `اعتبارسنجی زیرمرحلهٔ اتصال ناموفق بود: مسیر «${endpoint.method} ${endpoint.path}» در خروجی نهایی سرور موجود نیست.`,
      );
    }
  }

  return {
    checkpoint: {
      status: "passed",
      checkedRoutes: serverRoutes,
      checks: result.verification.checks,
      autoFixes: result.autoFixes,
    },
    verificationResult: result,
  };
}
