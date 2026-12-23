import { execFile } from "node:child_process";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { Queue, Worker, type Job } from "bullmq";
import { eq } from "drizzle-orm";
import { grantRemixPublishReward } from "@/growth/remix";
import { db, schema } from "@/lib/db";
import { env } from "@/lib/env";
import { getRuntimeStoragePreviewSettings } from "@/lib/platform/settings-store";
import { scanProjectFiles, SecurityGateError, type ScannableFiles } from "@/security/scanner";

const execFileAsync = promisify(execFile);

export const APP_BUILDS_QUEUE_NAME = "app-builds";
export const APP_BUILDS_CONCURRENCY = 3;

export type BuildPlanCode = "free" | "starter" | "pro" | "agency";

export interface AppBuildJobPayload {
  projectId: string;
  jobId: string;
  slug: string;
  planCode: BuildPlanCode;
  filesJson: ScannableFiles;
  updateProjectRecord?: boolean;
}

export interface AppBuildJobResult {
  projectId: string;
  jobId: string;
  s3Prefix: string;
  uploadedFiles: string[];
  publicUrl: string | null;
  injectedFreeBadge: boolean;
  scanDurationMs: number;
}

export interface DockerBuildCommand {
  command: string;
  args: string[];
}

export interface BuildWorkerDeps {
  tmpRoot?: string;
  pnpmStoreDir?: string;
  builderImage?: string;
  runDockerBuild?: (cmd: DockerBuildCommand, buildDir: string) => Promise<void>;
  uploadDistObject?: (params: {
    key: string;
    body: Buffer;
    contentType: string;
    cacheControl: string;
  }) => Promise<void>;
  onProjectPublished?: (projectId: string, s3Prefix: string) => Promise<void>;
}

/**
 * BullMQ priority: lower integer = higher priority.
 * Agency jumps ahead of Pro, Starter, and Free.
 */
export function getPlanBuildPriority(planCode: BuildPlanCode): number {
  switch (planCode) {
    case "agency":
      return 1;
    case "pro":
      return 5;
    case "starter":
      return 10;
    case "free":
    default:
      return 20;
  }
}

function sanitizeSegment(raw: string, label: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!cleaned) {
    throw new Error(`Invalid ${label} for build directory`);
  }
  return cleaned;
}

function escapeHtmlAttr(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function buildFreePlanRtlBadge(slug: string): string {
  const safeSlug = encodeURIComponent(slug.trim() || "app");
  const href = `https://idea2app.ir/remix/${safeSlug}`;
  return `<a href="${escapeHtmlAttr(href)}" target="_blank" rel="noopener noreferrer" dir="rtl" style="position:fixed;inset-inline-start:12px;bottom:12px;z-index:2147483000;display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;background:rgba(15,23,42,.9);color:#fff;font:600 12px/1.3 Vazirmatn,Tahoma,system-ui,sans-serif;text-decoration:none;box-shadow:0 6px 20px rgba(15,23,42,.24);border:1px solid rgba(255,255,255,.16);backdrop-filter:blur(6px)">ساخته‌شده با idea2app — مشابهش را بساز</a>`;
}

export function normalizeFilesMap(filesJson: ScannableFiles): Record<string, string> {
  const map: Record<string, string> = {};
  if (Array.isArray(filesJson)) {
    for (const file of filesJson) {
      if (!file?.path || typeof file.content !== "string") continue;
      map[file.path.replace(/\\/g, "/").replace(/^\/+/, "")] = file.content;
    }
    return map;
  }
  for (const [filePath, content] of Object.entries(filesJson ?? {})) {
    if (!filePath || typeof content !== "string") continue;
    map[filePath.replace(/\\/g, "/").replace(/^\/+/, "")] = content;
  }
  return map;
}

export function injectFreeBadgeIntoFiles(
  files: Record<string, string>,
  slug: string,
): { files: Record<string, string>; injected: boolean } {
  const badge = buildFreePlanRtlBadge(slug);
  const next = { ...files };
  const targetKey = Object.keys(next).find(
    (k) => k === "index.html" || k === "public/index.html",
  );

  if (targetKey) {
    const html = next[targetKey];
    if (!html.includes("ساخته‌شده با idea2app")) {
      next[targetKey] = html.includes("</body>")
        ? html.replace("</body>", `${badge}\n  </body>`)
        : `${html}\n${badge}\n`;
    }
    return { files: next, injected: true };
  }

  return { files: next, injected: false };
}

export function buildDockerRunCommand(opts: {
  buildDir: string;
  pnpmStoreDir: string;
  builderImage: string;
}): DockerBuildCommand {
  return {
    command: "docker",
    args: [
      "run",
      "--rm",
      "--memory=2g",
      "--cpus=2.0",
      "--pids-limit=128",
      "--user=1000:1000",
      "-e",
      "NODE_OPTIONS=--max-old-space-size=1536",
      "-v",
      `${opts.buildDir}:/workspace`,
      "-v",
      `${opts.pnpmStoreDir}:/pnpm-store`,
      "-w",
      "/workspace",
      opts.builderImage,
      "sh",
      "-c",
      "pnpm install --store-dir=/pnpm-store --prefer-offline && pnpm run build",
    ],
  };
}

function guessContentType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case ".html":
      return "text/html; charset=utf-8";
    case ".js":
    case ".mjs":
      return "application/javascript; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".json":
      return "application/json; charset=utf-8";
    case ".svg":
      return "image/svg+xml";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".woff2":
      return "font/woff2";
    case ".woff":
      return "font/woff";
    case ".ico":
      return "image/x-icon";
    default:
      return "application/octet-stream";
  }
}

function guessCacheControl(relativePath: string): string {
  if (relativePath.endsWith(".html")) {
    return "public, max-age=60, stale-while-revalidate=300";
  }
  if (relativePath.startsWith("assets/") || /\.[a-f0-9]{8,}\./i.test(relativePath)) {
    return "public, max-age=31536000, immutable";
  }
  return "public, max-age=3600";
}

async function writeProjectFilesToDisk(
  buildDir: string,
  files: Record<string, string>,
): Promise<void> {
  const resolvedRoot = path.resolve(buildDir);
  await mkdir(resolvedRoot, { recursive: true });

  for (const [relPath, content] of Object.entries(files)) {
    const normalized = path.posix.normalize(relPath).replace(/^\/+/, "");
    if (!normalized || normalized.startsWith("..") || normalized.includes("/../")) {
      throw new Error(`Unsafe file path rejected: ${relPath}`);
    }
    const targetPath = path.resolve(resolvedRoot, normalized);
    if (!targetPath.startsWith(`${resolvedRoot}${path.sep}`)) {
      throw new Error(`Path traversal rejected: ${relPath}`);
    }
    await mkdir(path.dirname(targetPath), { recursive: true });
    await writeFile(targetPath, content, "utf8");
  }
}

async function collectFilesRecursively(dir: string, baseDir = dir): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const results: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await collectFilesRecursively(fullPath, baseDir)));
    } else if (entry.isFile()) {
      results.push(path.relative(baseDir, fullPath).replace(/\\/g, "/"));
    }
  }
  return results;
}

async function createS3UploaderRuntime(): Promise<{
  upload: NonNullable<BuildWorkerDeps["uploadDistObject"]>;
  publicBaseUrl: string | undefined;
}> {
  const runtime = await getRuntimeStoragePreviewSettings().catch(() => null);
  const endpoint = runtime?.s3Endpoint || env.s3Endpoint();
  const region = runtime?.s3Region || env.s3Region();
  const bucket = runtime?.s3Bucket || env.s3Bucket();
  const accessKeyId = runtime?.s3AccessKeyId || env.s3AccessKeyId();
  const secretAccessKey = runtime?.s3SecretAccessKey || env.s3SecretAccessKey();
  const publicBaseUrl = runtime?.s3PublicBaseUrl || env.s3PublicBaseUrl();

  if (!bucket || !accessKeyId || !secretAccessKey) {
    throw new Error(
      "S3 object storage is not configured. Configure S3 in /admin/keys or set S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY (and S3_ENDPOINT if using S3-compatible storage).",
    );
  }

  const client = new S3Client({
    region,
    ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
    credentials: { accessKeyId, secretAccessKey },
  });

  return {
    publicBaseUrl,
    upload: async ({ key, body, contentType, cacheControl }) => {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
          CacheControl: cacheControl,
        }),
      );
    },
  };
}

/**
 * Executes a single isolated build job:
 * 1. Writes files_json into /tmp/builds/{projectId}-{jobId}
 * 2. Injects Free-plan RTL remix badge when workspace.plan_code === 'free'
 * 3. Runs Pre-Publish Security Gate (scanner.ts) BEFORE building or uploading
 * 4. Runs ephemeral Docker build container with shared /var/lib/pnpm-store
 * 5. Uploads ONLY dist/ to S3 under sites/{projectId}/
 * 6. ALWAYS deletes /tmp/builds/{projectId}-{jobId} in a finally block
 */
export async function processBuildJob(
  payload: AppBuildJobPayload,
  deps: BuildWorkerDeps = {},
): Promise<AppBuildJobResult> {
  const safeProjectId = sanitizeSegment(payload.projectId, "projectId");
  const safeJobId = sanitizeSegment(payload.jobId, "jobId");
  const tmpRoot = deps.tmpRoot ?? env.buildTmpRoot();
  const pnpmStoreDir = deps.pnpmStoreDir ?? env.pnpmStoreDir();
  const builderImage = deps.builderImage ?? env.buildWorkerImage();
  const buildDir = path.join(tmpRoot, `${safeProjectId}-${safeJobId}`);

  try {
    let files = normalizeFilesMap(payload.filesJson);
    let injectedFreeBadge = false;

    if (payload.planCode === "free") {
      const injected = injectFreeBadgeIntoFiles(files, payload.slug);
      files = injected.files;
      injectedFreeBadge = injected.injected;
    }

    await writeProjectFilesToDisk(buildDir, files);

    // Run Pre-Publish Security Gate BEFORE building or uploading
    const scanResult = scanProjectFiles(files);
    if (scanResult.blocked) {
      throw new SecurityGateError(scanResult.findings);
    }

    // Run ephemeral Docker build container
    const dockerCmd = buildDockerRunCommand({
      buildDir,
      pnpmStoreDir,
      builderImage,
    });

    if (deps.runDockerBuild) {
      await deps.runDockerBuild(dockerCmd, buildDir);
    } else {
      await execFileAsync(dockerCmd.command, dockerCmd.args, {
        timeout: 180_000,
        maxBuffer: 4 * 1024 * 1024,
      });
    }

    // Upload ONLY dist/ to S3-compatible Object Storage at sites/{projectId}/
    const distDir = path.join(buildDir, "dist");
    const distFiles = await collectFilesRecursively(distDir);
    if (distFiles.length === 0) {
      throw new Error("Build finished but produced no files in dist/");
    }

    const runtimeUploader = deps.uploadDistObject ? null : await createS3UploaderRuntime();
    const uploader = deps.uploadDistObject ?? runtimeUploader!.upload;
    const s3Prefix = `sites/${safeProjectId}/`;
    const uploadedFiles: string[] = [];

    for (const relFile of distFiles) {
      const fullPath = path.join(distDir, relFile);
      const body = await readFile(fullPath);
      const key = `${s3Prefix}${relFile}`;
      await uploader({
        key,
        body,
        contentType: guessContentType(relFile),
        cacheControl: guessCacheControl(relFile),
      });
      uploadedFiles.push(key);
    }

    if (deps.onProjectPublished) {
      await deps.onProjectPublished(payload.projectId, s3Prefix);
    } else if (payload.updateProjectRecord !== false) {
      await db()
        .update(schema.projects)
        .set({ filesS3Key: s3Prefix, updatedAt: new Date() })
        .where(eq(schema.projects.id, payload.projectId));
      await grantRemixPublishReward(payload.projectId).catch((err) => {
        console.error("[remix] failed to grant publish reward in buildWorker", err);
      });
    }

    const publicBase = runtimeUploader?.publicBaseUrl || env.s3PublicBaseUrl();
    return {
      projectId: payload.projectId,
      jobId: payload.jobId,
      s3Prefix,
      uploadedFiles,
      publicUrl: publicBase ? `${publicBase}/${s3Prefix}index.html` : null,
      injectedFreeBadge,
      scanDurationMs: scanResult.durationMs,
    };
  } finally {
    // Hard invariant: NEVER leave build directories or node_modules on disk.
    await rm(buildDir, { recursive: true, force: true });
  }
}

function getBullMqConnection() {
  const url = env.redisUrl();
  if (!url) {
    throw new Error("REDIS_URL is required to use the app-builds BullMQ queue.");
  }
  const parsed = new URL(url);
  return {
    host: parsed.hostname || "127.0.0.1",
    port: parsed.port ? Number(parsed.port) : 6379,
    ...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
    ...(parsed.username ? { username: decodeURIComponent(parsed.username) } : {}),
    maxRetriesPerRequest: null,
  };
}

export function createAppBuildsQueue(): Queue<AppBuildJobPayload, AppBuildJobResult> {
  return new Queue<AppBuildJobPayload, AppBuildJobResult>(APP_BUILDS_QUEUE_NAME, {
    connection: getBullMqConnection(),
    defaultJobOptions: {
      attempts: 2,
      backoff: { type: "exponential", delay: 5000 },
      removeOnComplete: 200,
      removeOnFail: 200,
    },
  });
}

export async function enqueueAppBuild(payload: AppBuildJobPayload): Promise<{ jobId: string; priority: number }> {
  const queue = createAppBuildsQueue();
  try {
    const priority = getPlanBuildPriority(payload.planCode);
    const job = await queue.add(`build-${payload.projectId}`, payload, {
      jobId: payload.jobId,
      priority,
    });
    return { jobId: job.id ?? payload.jobId, priority };
  } finally {
    await queue.close();
  }
}

export function startAppBuildWorker(deps: BuildWorkerDeps = {}): Worker<AppBuildJobPayload, AppBuildJobResult> {
  return new Worker<AppBuildJobPayload, AppBuildJobResult>(
    APP_BUILDS_QUEUE_NAME,
    async (job: Job<AppBuildJobPayload, AppBuildJobResult>) => {
      return processBuildJob(
        {
          ...job.data,
          jobId: String(job.id ?? job.data.jobId),
        },
        deps,
      );
    },
    {
      connection: getBullMqConnection(),
      concurrency: APP_BUILDS_CONCURRENCY,
    },
  );
}
