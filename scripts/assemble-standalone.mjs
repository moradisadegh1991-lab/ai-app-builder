import { cp, mkdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const REQUIRED_BUILD_FILES = [
  ".next/BUILD_ID",
  ".next/standalone/server.js",
  ".next/standalone/.next/BUILD_ID",
  ".next/server/app/api/health/route.js",
  ".next/standalone/.next/server/app/api/health/route.js",
  // Runtime dependencies required by in-memory esbuild + Tailwind v4 live preview & 1-click publish bundler
  ".next/standalone/node_modules/react/jsx-runtime.js",
  ".next/standalone/node_modules/react-dom/client.js",
  ".next/standalone/node_modules/scheduler/index.js",
  ".next/standalone/node_modules/tailwindcss/index.css",
  ".next/standalone/node_modules/tailwindcss/dist/lib.js",
];

async function assertNonEmptyFile(relPath) {
  const fullPath = path.resolve(relPath);
  let info;
  try {
    info = await stat(fullPath);
  } catch {
    throw new Error(`Incomplete Next.js build: missing ${relPath}`);
  }
  if (!info.isFile() || info.size === 0) {
    throw new Error(
      `Incomplete Next.js build: ${relPath} is empty or not a regular file`,
    );
  }
}

async function verifyBuildOutputs() {
  for (const relPath of REQUIRED_BUILD_FILES) {
    await assertNonEmptyFile(relPath);
  }
  const buildId = (await readFile(path.resolve(".next/BUILD_ID"), "utf8")).trim();
  if (!buildId) {
    throw new Error("Incomplete Next.js build: .next/BUILD_ID is empty");
  }
  const standaloneBuildId = (
    await readFile(path.resolve(".next/standalone/.next/BUILD_ID"), "utf8")
  ).trim();
  if (standaloneBuildId !== buildId) {
    throw new Error(
      `Incomplete Next.js build: .next/standalone/.next/BUILD_ID (${standaloneBuildId || "<empty>"}) does not match .next/BUILD_ID (${buildId})`,
    );
  }
}

await verifyBuildOutputs();

// Next's standalone build omits these static assets; copy them without touching releases.
await mkdir(".next/standalone/.next", { recursive: true });
await cp(".next/static", ".next/standalone/.next/static", { recursive: true });
await cp("public", ".next/standalone/public", { recursive: true });
