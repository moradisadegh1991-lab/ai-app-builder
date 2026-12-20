import { workOne } from "../src/lib/workflows/worker";
import { syncArvanCatalog } from "../src/lib/ai/arvan-catalog-sync";
import { isLocalApkBuilderAvailable, processNextLocalApkBuild } from "../src/lib/local-apk-builder";

// Start with: node --env-file=.env.local --import tsx scripts/agent-worker.ts
// A real worker process is required; a web request never launches detached background work.
const shutdown = new AbortController();
process.on("SIGTERM", () => shutdown.abort());
process.on("SIGINT", () => shutdown.abort());
async function main() {
  const once = process.argv.includes("--once");
  if (!once) {
    // Non-blocking, zero-token /v1/models catalog sync on startup and every 15 minutes.
    void syncArvanCatalog();
    const catalogTimer = setInterval(() => {
      void syncArvanCatalog();
    }, 15 * 60_000);
    catalogTimer.unref();
  }
  do {
    try {
      const worked = await workOne(shutdown.signal);
      let builtApk = false;
      if (!worked && isLocalApkBuilderAvailable()) {
        builtApk = await processNextLocalApkBuild(shutdown.signal);
      }
      if (once) break;
      if (!worked && !builtApk) await new Promise((r) => setTimeout(r, 2000));
    } catch (error) {
      console.error("Worker error", error instanceof Error ? error.message : String(error));
      if (once) {
        process.exitCode = 1;
        break;
      }
      await new Promise((r) => setTimeout(r, 5000));
    }
  } while (!shutdown.signal.aborted);
}
main()
  .then(() => process.exit(process.exitCode ?? 0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
