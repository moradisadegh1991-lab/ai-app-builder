/**
 * Helper CLI to verify configured AvalAI model slugs against the live public catalog:
 *   GET https://api.avalai.ir/public/models
 *
 * Usage:
 *   npm run ai:verify-avalai
 *   AVALAI_FAST_MODEL=deepseek-chat npm run ai:verify-avalai
 */

const AVALAI_PUBLIC_MODELS_URL =
  process.env.AVALAI_PUBLIC_MODELS_URL?.trim() || "https://api.avalai.ir/public/models";

interface AvalaiModelEntry {
  id: string;
  owned_by?: string;
  mode?: string;
}

function normalizeCatalog(payload: unknown): AvalaiModelEntry[] {
  if (!payload || typeof payload !== "object") return [];
  const obj = payload as { data?: unknown; models?: unknown };
  const list = Array.isArray(obj.data) ? obj.data : Array.isArray(obj.models) ? obj.models : [];
  return list
    .filter((item): item is AvalaiModelEntry => Boolean(item && typeof item === "object" && typeof (item as { id?: unknown }).id === "string"))
    .map((item) => ({ id: item.id, owned_by: item.owned_by, mode: item.mode }));
}

function suggestClosest(target: string, catalog: AvalaiModelEntry[]): string[] {
  const needle = target.toLowerCase();
  const family = needle.split(/[-_/]/)[0] ?? needle;
  return catalog
    .map((m) => m.id)
    .filter((id) => {
      const lower = id.toLowerCase();
      return lower.includes(needle) || lower.includes(family);
    })
    .slice(0, 6);
}

async function main() {
  const configured = {
    AVALAI_FAST_MODEL: process.env.AVALAI_FAST_MODEL?.trim() || "deepseek-v4-flash",
    AVALAI_STANDARD_MODEL: process.env.AVALAI_STANDARD_MODEL?.trim() || "deepseek-v4-pro",
    AVALAI_PREMIUM_MODEL: process.env.AVALAI_PREMIUM_MODEL?.trim() || "claude-sonnet-5-5",
  };

  console.log(`Fetching live AvalAI catalog from ${AVALAI_PUBLIC_MODELS_URL} ...`);
  const res = await fetch(AVALAI_PUBLIC_MODELS_URL, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });

  if (!res.ok) {
    console.error(`Failed to query AvalAI public models: HTTP ${res.status}`);
    process.exit(1);
  }

  const catalog = normalizeCatalog(await res.json());
  const idSet = new Set(catalog.map((m) => m.id));
  console.log(`Catalog loaded: ${catalog.length} models.\n`);

  let missing = 0;
  for (const [envKey, slug] of Object.entries(configured)) {
    if (idSet.has(slug)) {
      console.log(`  [OK]      ${envKey}=${slug}`);
    } else {
      missing++;
      const suggestions = suggestClosest(slug, catalog);
      console.log(`  [MISSING] ${envKey}=${slug}`);
      if (suggestions.length > 0) {
        console.log(`            Closest live slugs: ${suggestions.join(", ")}`);
      }
    }
  }

  if (missing > 0) {
    console.error(`\n${missing} configured AvalAI slug(s) were not found in the live catalog. Update your .env overrides accordingly.`);
    process.exitCode = 2;
  } else {
    console.log("\nAll configured AvalAI model slugs are valid.");
  }
}

main().catch((err) => {
  console.error("AvalAI model verification error:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
