import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { PERSIAN_STARTER_TEMPLATES } from "../src/templates";

const execFileAsync = promisify(execFile);

async function main() {
  const repoRoot = process.cwd();
  const tscBin = path.join(repoRoot, "node_modules", ".bin", "tsc");
  const viteBin = path.join(repoRoot, "node_modules", ".bin", "vite");
  const nodeModulesPath = path.join(repoRoot, "node_modules");

  const tempRoot = await mkdtemp(path.join(os.tmpdir(), "idea2app-phase4-templates-"));
  try {
    for (const tpl of PERSIAN_STARTER_TEMPLATES) {
      const dir = path.join(tempRoot, tpl.slug);
      await mkdir(dir, { recursive: true });
      await symlink(nodeModulesPath, path.join(dir, "node_modules"));

      for (const [relPath, content] of Object.entries(tpl.files)) {
        const dest = path.join(dir, relPath);
        await mkdir(path.dirname(dest), { recursive: true });
        await writeFile(dest, content, "utf8");
      }

      // 1. Strict TypeScript check
      await execFileAsync(tscBin, ["--noEmit", "-p", path.join(dir, "tsconfig.json")], {
        cwd: dir,
        timeout: 60_000,
      });

      // 2. Production Vite bundle check
      await execFileAsync(viteBin, ["build", "--logLevel", "silent"], {
        cwd: dir,
        timeout: 60_000,
      });

      console.log(`✓ [template verified] ${tpl.slug} (${Object.keys(tpl.files).length} files) — tsc + vite build OK`);
    }
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error("Template verification failed:", err);
  process.exit(1);
});
