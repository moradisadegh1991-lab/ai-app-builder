import type { schema } from "../db";
import { buildSitemapGraph } from "../sitemap";
import type { AppSpec } from "../spec";
import type { GeneratedFile } from "../templates/types";

export interface DeterministicFoundationResult {
  files: GeneratedFile[];
  libraries: string[];
  notes: string;
}

const FIXED_BASE_EPOCH_MS = 1764936000000; // 2025-12-05T12:00:00Z — fixed so input_hash stays 100% deterministic across Resume.

function toPascalIdent(raw: string, fallback: string): string {
  const cleaned = raw
    .replace(/[^A-Za-z0-9_]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
  if (!cleaned) return fallback;
  return /^[A-Za-z_]/.test(cleaned) ? cleaned : `${fallback}${cleaned}`;
}

function toCamelIdent(raw: string, fallback: string): string {
  const cleaned = raw
    .replace(/[^A-Za-z0-9_]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part, idx) =>
      idx === 0 ? part.charAt(0).toLowerCase() + part.slice(1) : part.charAt(0).toUpperCase() + part.slice(1),
    )
    .join("");
  if (!cleaned) return fallback;
  return /^[A-Za-z_]/.test(cleaned) ? cleaned : `${fallback}${cleaned}`;
}

function toUpperPluralConst(pascalName: string): string {
  const snake = pascalName
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toUpperCase();
  if (snake.endsWith("Y") && !/[AEIOU]Y$/.test(snake)) {
    return `INITIAL_${snake.slice(0, -1)}IES`;
  }
  if (snake.endsWith("S")) {
    return `INITIAL_${snake}ES`;
  }
  return `INITIAL_${snake}S`;
}

function mapFieldTypeToTs(rawType: string): "string" | "number" | "boolean" | "string[]" | "number[]" {
  const norm = rawType.trim().toLowerCase();
  if (norm === "boolean" || norm === "bool") return "boolean";
  if (norm === "number" || norm === "int" || norm === "integer" || norm === "float" || norm === "decimal" || norm === "timestamp") {
    return "number";
  }
  if (norm === "string[]" || norm === "array<string>" || norm === "tags") return "string[]";
  if (norm === "number[]" || norm === "array<number>") return "number[]";
  return "string";
}

interface ParsedSampleEntry {
  title: string;
  description: string;
  category?: string;
  priority?: string;
  status?: string;
  childItems: string[];
}

function parseSampleContentEntry(raw: string, index: number): ParsedSampleEntry {
  const text = raw.trim();
  const quoted = text.match(/«([^»]+)»|"([^"]+)"/);
  const cleanedLead = text
    .replace(/^[^:«"]+:\s*/, "")
    .split(/[—–-]\s*/)[0]
    ?.replace(/[«»"]/g, "")
    .trim();
  const title = (quoted?.[1] || quoted?.[2] || cleanedLead || `نمونه ${index + 1}`).trim();

  const categoryMatch = text.match(/دسته(?:‌بندی)?\s+([^،,.\n]+)/);
  const priorityMatch = text.match(/اولویت\s+([^،,.\n]+)/);
  const statusMatch = text.match(/وضعیت\s+([^،,.\n]+?)(?:\s+با\s+|$)/);
  const childrenMatch = text.match(/(?:قدم‌های|مراحل|آیتم‌های|موارد)\s*:\s*(.+)$/);
  const childItems = childrenMatch
    ? childrenMatch[1]!
        .split(/[،,؛;]/)
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 5)
    : [];

  return {
    title,
    description: text,
    category: categoryMatch?.[1]?.trim(),
    priority: priorityMatch?.[1]?.trim(),
    status: statusMatch?.[1]?.trim(),
    childItems,
  };
}

interface NormalizedEntity {
  name: string;
  constName: string;
  fields: { name: string; tsType: "string" | "number" | "boolean" | "string[]" | "number[]" }[];
}

function normalizeEntities(spec: AppSpec): NormalizedEntity[] {
  const usedEntityNames = new Set<string>();
  const entities: NormalizedEntity[] = [];

  for (let i = 0; i < (spec.dataModel ?? []).length; i++) {
    const raw = spec.dataModel[i]!;
    let name = toPascalIdent(raw.entity, `Entity${i + 1}`);
    while (usedEntityNames.has(name)) {
      name = `${name}${i + 1}`;
    }
    usedEntityNames.add(name);

    const usedFields = new Set<string>();
    const fields: NormalizedEntity["fields"] = [];
    for (let fIdx = 0; fIdx < (raw.fields ?? []).length; fIdx++) {
      const f = raw.fields[fIdx]!;
      const fieldName = toCamelIdent(f.name, `field${fIdx + 1}`);
      if (usedFields.has(fieldName)) continue;
      usedFields.add(fieldName);
      fields.push({ name: fieldName, tsType: mapFieldTypeToTs(f.type) });
    }
    if (!usedFields.has("id")) {
      fields.unshift({ name: "id", tsType: "string" });
    }
    entities.push({ name, constName: toUpperPluralConst(name), fields });
  }

  if (entities.length === 0) {
    entities.push({
      name: "AppRecord",
      constName: "INITIAL_APP_RECORDS",
      fields: [
        { name: "id", tsType: "string" },
        { name: "title", tsType: "string" },
        { name: "description", tsType: "string" },
        { name: "category", tsType: "string" },
        { name: "status", tsType: "string" },
        { name: "createdAt", tsType: "number" },
      ],
    });
  }

  return entities;
}

function buildSeedRows(
  entities: NormalizedEntity[],
  spec: AppSpec,
): Map<string, Record<string, unknown>[]> {
  const isFa = spec.language === "fa";
  const samples = (spec.sampleContent ?? []).map((entry, idx) => parseSampleContentEntry(entry, idx));
  const primaryEntity = entities[0]!;
  const primaryPrefix = primaryEntity.name.toLowerCase();
  const primaryIds: string[] = [];

  const result = new Map<string, Record<string, unknown>[]>();

  // 1. Seed primary entity from sampleContent (or spec.features fallback).
  const sourceCount = Math.max(3, Math.min(samples.length || 3, 4));
  const primaryRows: Record<string, unknown>[] = [];
  const defaultStatuses = isFa ? ["در حال انجام", "جدید", "انجام‌شده"] : ["in_progress", "new", "done"];
  const defaultPriorities = isFa ? ["زیاد", "متوسط", "کم"] : ["high", "medium", "low"];
  const defaultCategories = isFa ? ["کسب‌وکار", "شخصی", "خلاقانه", "کار"] : ["Business", "Personal", "Creative", "Work"];

  for (let i = 0; i < sourceCount; i++) {
    const id = `${primaryPrefix}-${i + 1}`;
    primaryIds.push(id);
    const sample = samples[i];
    const row: Record<string, unknown> = {};
    for (const field of primaryEntity.fields) {
      const lower = field.name.toLowerCase();
      if (field.tsType === "boolean") {
        row[field.name] = i === sourceCount - 1;
      } else if (field.tsType === "number") {
        if (lower.includes("created") || lower.includes("updated") || lower.includes("date") || lower.includes("time")) {
          row[field.name] = FIXED_BASE_EPOCH_MS - i * 86_400_000;
        } else if (lower.includes("price") || lower.includes("amount") || lower.includes("cost") || lower.includes("total") || lower.includes("budget")) {
          row[field.name] = (i + 1) * 250_000;
        } else if (lower.includes("rating") || lower.includes("score") || lower.includes("star")) {
          row[field.name] = Number((4.9 - i * 0.2).toFixed(1));
        } else if (lower.includes("progress") || lower.includes("percent")) {
          row[field.name] = Math.min(100, (i + 1) * 30);
        } else if (lower.includes("stock") || lower.includes("qty") || lower.includes("quantity") || lower.includes("count")) {
          row[field.name] = (i + 2) * 5;
        } else {
          row[field.name] = i + 1;
        }
      } else if (field.tsType === "string[]") {
        row[field.name] = sample?.childItems.length ? sample.childItems : [defaultCategories[i % defaultCategories.length]!];
      } else if (field.tsType === "number[]") {
        row[field.name] = [i + 1];
      } else {
        // string
        if (lower === "id") row[field.name] = id;
        else if (lower.includes("title") || lower.includes("name")) {
          row[field.name] = sample?.title ?? (spec.features[i] || `${spec.appName} ${i + 1}`);
        } else if (lower.includes("desc") || lower.includes("note") || lower.includes("summary") || lower.includes("body")) {
          row[field.name] = sample?.description ?? spec.summary.slice(0, 120);
        } else if (lower.includes("category") || lower.includes("group") || lower.includes("type")) {
          row[field.name] = sample?.category ?? defaultCategories[i % defaultCategories.length]!;
        } else if (lower.includes("priority")) {
          row[field.name] = sample?.priority ?? defaultPriorities[i % defaultPriorities.length]!;
        } else if (lower.includes("status") || lower.includes("state")) {
          row[field.name] = sample?.status ?? defaultStatuses[i % defaultStatuses.length]!;
        } else if (lower.includes("phone") || lower.includes("mobile") || lower.includes("tel")) {
          row[field.name] = isFa ? `0912345678${i + 1}` : `+1-555-010${i + 1}`;
        } else if (lower.includes("email") || lower.includes("mail")) {
          row[field.name] = `user${i + 1}@example.com`;
        } else if (lower.includes("address") || lower.includes("location") || lower.includes("city")) {
          row[field.name] = isFa ? ["تهران، خیابان ولیعصر", "اصفهان، چهارباغ بالا", "شیراز، بلوار چمران", "مشهد، بلوار سجاد"][i % 4]! : `District ${i + 1}, Main St`;
        } else if (lower.includes("time") || lower.includes("slot") || lower.includes("hour")) {
          row[field.name] = isFa ? ["۱۰:۳۰", "۱۲:۰۰", "۱۵:۳۰", "۱۸:۰۰"][i % 4]! : ["10:30", "12:00", "15:30", "18:00"][i % 4]!;
        } else if (lower.includes("date") || lower.includes("deadline")) {
          row[field.name] = new Date(FIXED_BASE_EPOCH_MS - i * 86_400_000).toISOString().slice(0, 10);
        } else if (lower.includes("code") || lower.includes("sku") || lower.includes("ref")) {
          row[field.name] = `REF-${1001 + i}`;
        } else {
          row[field.name] = sample?.title ?? `${spec.appName} ${i + 1}`;
        }
      }
    }
    primaryRows.push(row);
  }
  result.set(primaryEntity.name, primaryRows);

  // 2. Seed secondary / child entities (e.g. Step linked via ideaId -> Idea.id).
  for (let eIdx = 1; eIdx < entities.length; eIdx++) {
    const entity = entities[eIdx]!;
    const fkField = entity.fields.find(
      (f) => f.tsType === "string" && f.name.toLowerCase() === `${primaryPrefix}id`,
    );
    const rows: Record<string, unknown>[] = [];
    const prefix = entity.name.toLowerCase();

    if (fkField && samples.some((s) => s.childItems.length > 0)) {
      let counter = 0;
      samples.forEach((sample, sIdx) => {
        const parentId = primaryIds[sIdx];
        if (!parentId) return;
        sample.childItems.forEach((childTitle, cIdx) => {
          counter += 1;
          const row: Record<string, unknown> = {};
          for (const field of entity.fields) {
            const lower = field.name.toLowerCase();
            if (field.name === fkField.name) {
              row[field.name] = parentId;
            } else if (field.tsType === "boolean") {
              row[field.name] = cIdx === 0;
            } else if (field.tsType === "number") {
              row[field.name] = lower.includes("date") || lower.includes("created") ? FIXED_BASE_EPOCH_MS - counter * 3_600_000 : counter;
            } else if (field.tsType === "string[]") {
              row[field.name] = [];
            } else if (field.tsType === "number[]") {
              row[field.name] = [];
            } else if (lower === "id") {
              row[field.name] = `${prefix}-${counter}`;
            } else {
              row[field.name] = childTitle;
            }
          }
          rows.push(row);
        });
      });
    }

    if (rows.length === 0) {
      for (let i = 0; i < 3; i++) {
        const row: Record<string, unknown> = {};
        for (const field of entity.fields) {
          const lower = field.name.toLowerCase();
          if (fkField && field.name === fkField.name) {
            row[field.name] = primaryIds[i % primaryIds.length]!;
          } else if (field.tsType === "boolean") {
            row[field.name] = i === 0;
          } else if (field.tsType === "number") {
            row[field.name] = lower.includes("date") || lower.includes("created") ? FIXED_BASE_EPOCH_MS - i * 3_600_000 : i + 1;
          } else if (field.tsType === "string[]") {
            row[field.name] = [];
          } else if (field.tsType === "number[]") {
            row[field.name] = [];
          } else if (lower === "id") {
            row[field.name] = `${prefix}-${i + 1}`;
          } else {
            row[field.name] = isFa ? `مورد ${i + 1}` : `Item ${i + 1}`;
          }
        }
        rows.push(row);
      }
    }

    result.set(entity.name, rows);
  }

  return result;
}

/**
 * Generates a strictly-typed, zero-token, compiler-verified frontend foundation
 * (`src/types.ts`, `src/data/seed.ts`, `src/components/Layout.tsx`) directly from
 * the approved `AppSpec` and `sitemap` for `web` and `capacitor` projects.
 * Eliminates the Phase-1 LLM call so the model spends 100% of its output budget
 * on domain screens, interactive features, and business module wiring.
 */
export function buildDeterministicFrontendFoundation(
  project: Pick<schema.Project, "kind" | "slug" | "template">,
  spec: AppSpec,
): DeterministicFoundationResult {
  const rtl = spec.language === "fa";
  const isApp = project.kind === "app";
  const sitemap = buildSitemapGraph(spec, project.kind);
  const entities = normalizeEntities(spec);
  const seedMap = buildSeedRows(entities, spec);

  // 1. src/types.ts
  const screenUnion = sitemap.nodes.map((node) => JSON.stringify(node.id)).join(" | ") || '"home"';
  const entityInterfaces = entities
    .map((entity) => {
      const lines = entity.fields.map((f) => `  ${f.name}: ${f.tsType};`).join("\n");
      return `export interface ${entity.name} {\n${lines}\n}`;
    })
    .join("\n\n");

  const typesTs = `export type ScreenId = ${screenUnion};

export interface NavScreenItem {
  id: ScreenId;
  name: string;
  route: string;
  purpose: string;
  tier: "entry" | "primary" | "secondary";
}

${entityInterfaces}
`;

  // 2. src/data/seed.ts
  const entityImports = entities.map((e) => e.name).join(", ");
  const navScreensLiteral = JSON.stringify(
    sitemap.nodes.map((node) => ({
      id: node.id,
      name: node.name,
      route: node.route,
      purpose: node.purpose,
      tier: node.tier,
    })),
    null,
    2,
  );
  const seedExports = entities
    .map((entity) => {
      const rows = seedMap.get(entity.name) ?? [];
      return `export const ${entity.constName}: ${entity.name}[] = ${JSON.stringify(rows, null, 2)};`;
    })
    .join("\n\n");

  const seedTs = `import { loadJSON, saveJSON } from "../lib/storage";
import type { NavScreenItem, ${entityImports} } from "../types";

export const APP_META = {
  appName: ${JSON.stringify(spec.appName)},
  summary: ${JSON.stringify(spec.summary)},
  language: ${JSON.stringify(spec.language)},
  primaryColor: ${JSON.stringify(spec.primaryColor)},
  storagePrefix: ${JSON.stringify(`${project.slug}:`)},
} as const;

export const APP_SCREENS: NavScreenItem[] = ${navScreensLiteral};

export const SAMPLE_CONTENT_NOTES: string[] = ${JSON.stringify(spec.sampleContent ?? [], null, 2)};

${seedExports}

export function loadStored<T>(key: string, fallback: T): T {
  return loadJSON<T>(\`\${APP_META.storagePrefix}\${key}\`, fallback);
}

export function saveStored<T>(key: string, value: T): void {
  saveJSON(\`\${APP_META.storagePrefix}\${key}\`, value);
}
`;

  // 3. src/components/Layout.tsx
  const layoutTsx = `import type { ReactNode } from "react";
import { APP_META, APP_SCREENS } from "../data/seed";
import type { NavScreenItem, ScreenId } from "../types";

export interface LayoutProps {
  title?: string;
  subtitle?: string;
  activeScreen?: ScreenId;
  onSelectScreen?: (id: ScreenId) => void;
  screens?: NavScreenItem[];
  headerActions?: ReactNode;
  floatingAction?: ReactNode;
  children: ReactNode;
}

export function Layout({
  title = APP_META.appName,
  subtitle,
  activeScreen,
  onSelectScreen,
  screens = APP_SCREENS,
  headerActions,
  floatingAction,
  children,
}: LayoutProps) {
  const navItems = screens.filter((item) => item.tier !== "secondary");
  const primaryNav = navItems.length > 0 ? navItems : screens.slice(0, 4);

  return (
    <div dir=${JSON.stringify(rtl ? "rtl" : "ltr")} className="min-h-screen bg-surface text-ink flex flex-col">
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0 flex items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary text-sm font-extrabold text-white shadow-sm">
              {title.slice(0, 1)}
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-base font-extrabold text-ink">{title}</h1>
              {subtitle && <p className="truncate text-xs text-ink-muted">{subtitle}</p>}
            </div>
          </div>

          {onSelectScreen && primaryNav.length > 1 && (
            <nav aria-label=${JSON.stringify(rtl ? "ناوبری اصلی" : "Main navigation")} className="hidden items-center gap-1 md:flex">
              {primaryNav.map((item) => {
                const active = item.id === activeScreen;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectScreen(item.id)}
                    aria-current={active ? "page" : undefined}
                    className={\`min-h-10 rounded-xl px-3.5 py-2 text-xs font-bold transition \${
                      active
                        ? "bg-primary text-white shadow-sm"
                        : "text-ink-muted hover:bg-surface-muted hover:text-ink"
                    }\`}
                  >
                    {item.name}
                  </button>
                );
              })}
            </nav>
          )}

          {headerActions && <div className="flex shrink-0 items-center gap-2">{headerActions}</div>}
        </div>
        ${
          !isApp
            ? `{onSelectScreen && primaryNav.length > 1 && (
          <nav
            aria-label=${JSON.stringify(rtl ? "ناوبری موبایل" : "Mobile navigation")}
            className="mx-auto flex max-w-5xl items-center gap-1.5 overflow-x-auto border-t border-border/60 px-4 py-2 md:hidden"
          >
            {primaryNav.map((item) => {
              const active = item.id === activeScreen;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectScreen(item.id)}
                  aria-current={active ? "page" : undefined}
                  className={\`min-h-9 shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold transition \${
                    active
                      ? "bg-primary text-white shadow-sm"
                      : "bg-surface-muted/70 text-ink-muted hover:text-ink"
                  }\`}
                >
                  {item.name}
                </button>
              );
            })}
          </nav>
        )}`
            : ""
        }
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5 ${isApp ? "pb-24 md:pb-8" : "pb-10"}">
        {children}
      </main>

      {floatingAction && (
        <div className="fixed ${isApp ? "bottom-20 md:bottom-6" : "bottom-6"} end-4 z-40">
          {floatingAction}
        </div>
      )}

      ${
        isApp
          ? `{onSelectScreen && primaryNav.length > 1 && (
        <nav
          aria-label=${JSON.stringify(rtl ? "ناوبری پایین صفحه" : "Bottom navigation")}
          className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 backdrop-blur md:hidden"
        >
          <div className="mx-auto grid max-w-lg" style={{ gridTemplateColumns: \`repeat(\${Math.min(primaryNav.length, 4)}, minmax(0, 1fr))\` }}>
            {primaryNav.slice(0, 4).map((item) => {
              const active = item.id === activeScreen;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectScreen(item.id)}
                  aria-current={active ? "page" : undefined}
                  className={\`flex min-h-14 flex-col items-center justify-center gap-0.5 px-2 py-2 text-[11px] font-bold transition \${
                    active ? "text-primary" : "text-ink-muted hover:text-ink"
                  }\`}
                >
                  <span className={\`h-1 w-6 rounded-full \${active ? "bg-primary" : "bg-transparent"}\`} />
                  <span className="truncate max-w-full">{item.name}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}`
          : `<footer className="border-t border-border bg-card/60 py-4 text-center text-xs text-ink-muted">
        {APP_META.appName}
      </footer>`
      }
    </div>
  );
}

export function StatCard({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: string | number;
  tone?: "default" | "primary" | "success" | "warning";
}) {
  const toneClass =
    tone === "primary"
      ? "border-primary/30 bg-primary/10 text-primary"
      : tone === "success"
        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700"
        : tone === "warning"
          ? "border-amber-500/30 bg-amber-500/10 text-amber-700"
          : "border-border bg-card text-ink";
  return (
    <div className={\`rounded-2xl border p-4 shadow-xs \${toneClass}\`}>
      <div className="text-xs font-semibold opacity-80">{label}</div>
      <div className="mt-1 text-2xl font-black">{value}</div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-card/70 px-6 py-10 text-center">
      <p className="text-sm font-bold text-ink">{title}</p>
      {description && <p className="max-w-sm text-xs leading-6 text-ink-muted">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
`;

  return {
    files: [
      { path: "src/types.ts", content: typesTs },
      { path: "src/data/seed.ts", content: seedTs },
      { path: "src/components/Layout.tsx", content: layoutTsx },
    ],
    libraries: [],
    notes: "اسکلت پایه رابط کاربری (types، دادهٔ نمونه و Layout) به‌صورت قطعی از Spec ساخته شد.",
  };
}
