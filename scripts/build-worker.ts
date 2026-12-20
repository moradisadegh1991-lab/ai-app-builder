import { APP_BUILDS_CONCURRENCY, APP_BUILDS_QUEUE_NAME, startAppBuildWorker } from "../src/workers/buildWorker";

// Start with: node --env-file=.env.local --import tsx scripts/build-worker.ts
async function main() {
  const worker = startAppBuildWorker();

  worker.on("completed", (job, result) => {
    console.log(
      `[${APP_BUILDS_QUEUE_NAME}] job=${job.id} completed project=${result.projectId} files=${result.uploadedFiles.length} prefix=${result.s3Prefix}`,
    );
  });

  worker.on("failed", (job, err) => {
    console.error(
      `[${APP_BUILDS_QUEUE_NAME}] job=${job?.id ?? "unknown"} failed: ${err.message}`,
    );
  });

  console.log(
    `[${APP_BUILDS_QUEUE_NAME}] BullMQ isolated build worker started (concurrency=${APP_BUILDS_CONCURRENCY})`,
  );

  const shutdown = async () => {
    console.log(`[${APP_BUILDS_QUEUE_NAME}] Shutting down build worker...`);
    await worker.close();
    process.exit(0);
  };

  process.on("SIGTERM", () => void shutdown());
  process.on("SIGINT", () => void shutdown());
}

main().catch((error) => {
  console.error("Build worker fatal error:", error);
  process.exit(1);
});
