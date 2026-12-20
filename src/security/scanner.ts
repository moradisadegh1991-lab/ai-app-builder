/**
 * Phase 3: Pre-Publish Security Gate
 * Fast (<1s) in-memory static scanner that blocks publishing generated projects
 * containing hardcoded secrets in client files, unsafe code execution, or
 * SQL user tables missing Row Level Security (RLS).
 */

export type SecuritySeverity = "block" | "warn";

export type SecurityRuleId =
  | "secret-sk-key"
  | "secret-aa-key"
  | "secret-pk-live"
  | "secret-service-role"
  | "secret-zarinpal-merchant"
  | "unsafe-eval"
  | "unsafe-new-function"
  | "unsafe-dangerous-html"
  | "sql-missing-rls";

export interface SecurityFinding {
  severity: SecuritySeverity;
  rule: SecurityRuleId;
  file: string;
  line: number;
  message: string;
}

export interface SecurityScanResult {
  ok: boolean;
  blocked: boolean;
  findings: SecurityFinding[];
  durationMs: number;
}

export type ScannableFiles =
  | Record<string, string>
  | ReadonlyArray<{ path: string; content: string }>;

export class SecurityGateError extends Error {
  readonly findings: SecurityFinding[];

  constructor(findings: SecurityFinding[]) {
    const summary = findings
      .filter((f) => f.severity === "block")
      .slice(0, 5)
      .map((f) => `[${f.rule}] ${f.file}:${f.line} — ${f.message}`)
      .join(" | ");
    super(`گیت امنیتی پیش از انتشار پروژه را مسدود کرد: ${summary}`);
    this.name = "SecurityGateError";
    this.findings = findings;
  }
}

function normalizePath(filePath: string): string {
  return filePath.replace(/\\/g, "/").replace(/^\/+/, "");
}

function toFileEntries(files: ScannableFiles): Array<{ path: string; content: string }> {
  if (Array.isArray(files)) {
    return files.map((f) => ({ path: normalizePath(f.path), content: f.content ?? "" }));
  }
  return Object.entries(files).map(([path, content]) => ({
    path: normalizePath(path),
    content: content ?? "",
  }));
}

function isCodeFile(path: string): boolean {
  return /\.(?:[cm]?[jt]sx?|html?|vue|svelte)$/i.test(path);
}

function isClientFacingFile(path: string): boolean {
  const lower = path.toLowerCase();
  if (lower.endsWith(".sql") || lower.endsWith(".md") || lower.endsWith(".lock")) {
    return false;
  }
  if (
    lower.startsWith("src/") ||
    lower.startsWith("app/") ||
    lower.startsWith("pages/") ||
    lower.startsWith("components/") ||
    lower.startsWith("public/") ||
    lower === "index.html"
  ) {
    // Allow server-only API routes unless it's inside client src/
    if (lower.startsWith("src/app/api/") || lower.startsWith("app/api/")) {
      return false;
    }
    return true;
  }
  return isCodeFile(lower) && !lower.startsWith("server/") && !lower.startsWith("scripts/");
}

function lineNumberAt(content: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < content.length; i++) {
    if (content.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function stripIdentifierQuotes(ident: string): string {
  return ident.replace(/["`[\]]/g, "").trim().toLowerCase();
}

function normalizeSqlTableName(raw: string): string {
  const parts = raw
    .split(".")
    .map((p) => stripIdentifierQuotes(p))
    .filter(Boolean);
  return parts[parts.length - 1] ?? stripIdentifierQuotes(raw);
}

const SANITIZER_PATTERN = /\b(?:DOMPurify\.sanitize|sanitizeHtml|purify\.sanitize|sanitizeMarkup)\s*\(/;

const SECRET_RULES: ReadonlyArray<{
  rule: SecurityRuleId;
  pattern: RegExp;
  message: string;
}> = [
  {
    rule: "secret-sk-key",
    pattern: /\bsk-[A-Za-z0-9_-]{6,}\b/g,
    message: "کلید محرمانه با پیشوند sk- نباید در کد سمت کلاینت قرار گیرد.",
  },
  {
    rule: "secret-aa-key",
    pattern: /\baa-[A-Za-z0-9_-]{6,}\b/g,
    message: "کلید محرمانه با پیشوند aa- نباید در کد سمت کلاینت قرار گیرد.",
  },
  {
    rule: "secret-pk-live",
    pattern: /\bpk_live_[A-Za-z0-9_-]{6,}\b/g,
    message: "کلید عملیاتی pk_live_ نباید به‌صورت مستقیم در کد کلاینت ذخیره شود.",
  },
  {
    rule: "secret-service-role",
    pattern: /\b(?:SUPABASE_)?SERVICE_ROLE_KEY\b/g,
    message: "کلید SERVICE_ROLE_KEY نباید در فایل‌های کلاینت استفاده یا افشا شود.",
  },
  {
    rule: "secret-zarinpal-merchant",
    pattern:
      /\bZARINPAL_MERCHANT_ID\b|(?:zarinpal|merchant(?:_?id)?)\s*[:=]\s*["'`][0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}["'`]/gi,
    message: "شناسه پذیرنده زرین‌پال (Merchant ID) نباید در فایل‌های کلاینت قرار گیرد.",
  },
];

const UNSAFE_EXEC_RULES: ReadonlyArray<{
  rule: SecurityRuleId;
  pattern: RegExp;
  message: string;
}> = [
  {
    rule: "unsafe-eval",
    pattern: /\beval\s*\(/g,
    message: "استفاده از eval() به دلیل ریسک تزریق کد مجاز نیست.",
  },
  {
    rule: "unsafe-new-function",
    pattern: /\bnew\s+Function\s*\(/g,
    message: "استفاده از new Function() به دلیل ریسک اجرای کد ناامن مجاز نیست.",
  },
];

function scanSqlRls(
  sqlFiles: Array<{ path: string; content: string }>,
  findings: SecurityFinding[],
): void {
  if (sqlFiles.length === 0) return;

  const createdTables: Array<{ table: string; file: string; line: number }> = [];
  const rlsEnabledTables = new Set<string>();

  const createTableRegex =
    /\bCREATE\s+(?:UNLOGGED\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?((?:["`[\w]+["`\]]?\.)?["`[\w]+["`\]]?)/gi;
  const enableRlsRegex =
    /\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?((?:["`[\w]+["`\]]?\.)?["`[\w]+["`\]]?)\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY\b/gi;

  for (const file of sqlFiles) {
    // Strip single-line SQL comments (--) while preserving newlines for line numbers.
    const cleaned = file.content.replace(/--[^\n]*/g, (m) => " ".repeat(m.length));

    let match: RegExpExecArray | null;
    createTableRegex.lastIndex = 0;
    while ((match = createTableRegex.exec(cleaned)) !== null) {
      const prefix = cleaned.slice(Math.max(0, match.index - 20), match.index).toUpperCase();
      if (/\bTEMP(?:ORARY)?\s*$/.test(prefix)) continue;
      const table = normalizeSqlTableName(match[1]);
      if (!table) continue;
      createdTables.push({
        table,
        file: file.path,
        line: lineNumberAt(file.content, match.index),
      });
    }

    enableRlsRegex.lastIndex = 0;
    while ((match = enableRlsRegex.exec(cleaned)) !== null) {
      const table = normalizeSqlTableName(match[1]);
      if (table) rlsEnabledTables.add(table);
    }
  }

  for (const created of createdTables) {
    if (!rlsEnabledTables.has(created.table)) {
      findings.push({
        severity: "block",
        rule: "sql-missing-rls",
        file: created.file,
        line: created.line,
        message: `جدول «${created.table}» فاقد دستور ENABLE ROW LEVEL SECURITY است.`,
      });
    }
  }
}

export function scanProjectFiles(files: ScannableFiles): SecurityScanResult {
  const startedAt = performance.now();
  const entries = toFileEntries(files);
  const findings: SecurityFinding[] = [];
  const sqlFiles: Array<{ path: string; content: string }> = [];

  for (const entry of entries) {
    const { path, content } = entry;
    if (!content) continue;

    if (path.toLowerCase().endsWith(".sql")) {
      sqlFiles.push(entry);
      continue;
    }

    // 1. Hardcoded secrets in client-facing files
    if (isClientFacingFile(path)) {
      for (const rule of SECRET_RULES) {
        rule.pattern.lastIndex = 0;
        let match: RegExpExecArray | null;
        while ((match = rule.pattern.exec(content)) !== null) {
          findings.push({
            severity: "block",
            rule: rule.rule,
            file: path,
            line: lineNumberAt(content, match.index),
            message: rule.message,
          });
        }
      }
    }

    // 2. Unsafe dynamic execution & unsanitized dangerouslySetInnerHTML
    if (isCodeFile(path)) {
      for (const rule of UNSAFE_EXEC_RULES) {
        rule.pattern.lastIndex = 0;
        let match: RegExpExecArray | null;
        while ((match = rule.pattern.exec(content)) !== null) {
          findings.push({
            severity: "block",
            rule: rule.rule,
            file: path,
            line: lineNumberAt(content, match.index),
            message: rule.message,
          });
        }
      }

      const lines = content.split("\n");
      for (let i = 0; i < lines.length; i++) {
        if (!lines[i].includes("dangerouslySetInnerHTML")) continue;
        const windowText = lines.slice(Math.max(0, i - 1), Math.min(lines.length, i + 3)).join("\n");
        if (!SANITIZER_PATTERN.test(windowText)) {
          findings.push({
            severity: "block",
            rule: "unsafe-dangerous-html",
            file: path,
            line: i + 1,
            message:
              "استفاده از dangerouslySetInnerHTML بدون پاک‌سازی معتبر (مانند DOMPurify.sanitize) مجاز نیست.",
          });
        }
      }
    }
  }

  // 3. SQL Row Level Security check across all migration files
  scanSqlRls(sqlFiles, findings);

  const blocked = findings.some((f) => f.severity === "block");
  return {
    ok: !blocked,
    blocked,
    findings,
    durationMs: Math.round((performance.now() - startedAt) * 100) / 100,
  };
}
