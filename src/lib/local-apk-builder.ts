import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, copyFile, mkdir, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "./db";
import type { AppTemplate } from "./db/schema";
import { resolveProjectBackendUrl } from "./managed-hosting";
import { slugify } from "./templates";
import { CAPACITOR_ADD_PERMISSIONS_SCRIPT, CAPACITOR_BUILD_SCRIPT } from "./templates/capacitor";
import { ANDROID_BUILD_SCRIPT_PATH, BUILD_SCRIPT_PATH } from "./templates/common";
import { EXPO_BUILD_SCRIPT } from "./templates/expo";
import { queryRows } from "./workflows/sql";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_SDK_ROOT = "/opt/android-sdk";
const DEFAULT_JAVA_HOME = "/usr/lib/jvm/java-21-openjdk-amd64";
const DEFAULT_GRADLE_CACHE = "/opt/android-gradle-cache";
const SHARED_LIVE_APK_DIR = "/var/lib/ideaapp-live/apks";
const BUILD_TIMEOUT_MS = 12 * 60_000;
const MAX_LOG_CHARS = 16_000;

export function resolveAndroidSdkRoot(): string | null {
  const candidates = [
    process.env.ANDROID_HOME?.trim(),
    process.env.ANDROID_SDK_ROOT?.trim(),
    DEFAULT_SDK_ROOT,
  ].filter(Boolean) as string[];
  for (const dir of candidates) {
    if (existsSync(dir)) return dir;
  }
  return null;
}

export function resolveJavaHome(): string | null {
  const candidates = [process.env.JAVA_HOME?.trim(), DEFAULT_JAVA_HOME].filter(Boolean) as string[];
  for (const dir of candidates) {
    if (existsSync(path.join(dir, "bin", "java"))) return dir;
  }
  return null;
}

export function isLocalApkBuilderAvailable(): boolean {
  const override = process.env.LOCAL_APK_BUILDER_ENABLED?.trim().toLowerCase();
  if (override === "0" || override === "false") return false;
  if (override === "1" || override === "true") return true;
  return Boolean(resolveAndroidSdkRoot() && resolveJavaHome());
}

export function localApkStorageDir(): string {
  const configured = process.env.LOCAL_APK_STORAGE_DIR?.trim();
  if (configured) return configured;
  if (existsSync(SHARED_LIVE_APK_DIR)) return SHARED_LIVE_APK_DIR;
  return path.join(process.cwd(), ".data", "apks");
}

export function localApkFilePath(buildId: string): string {
  if (!UUID_RE.test(buildId)) {
    throw new Error(`Invalid build ID for local APK path: ${buildId}`);
  }
  return path.join(localApkStorageDir(), `${buildId}.apk`);
}

function safeRelativePath(rawPath: string): string {
  const normalized = rawPath.replace(/\\/g, "/").replace(/^\/+/, "");
  const parts = normalized.split("/");
  if (!normalized || parts.some((p) => !p || p === "." || p === "..")) {
    throw new Error(`Unsafe file path in generated snapshot: ${rawPath}`);
  }
  return parts.join("/");
}

export type BuildErrorCategory = "infra_error" | "code_error";

const INFRA_ERROR_PATTERNS: readonly RegExp[] = [
  /Could not create parent directory for lock file/i,
  /The SDK directory is not writable/i,
  /Failed to install the following SDK components/i,
  /ENOENT.*mkdir/i,
  /sh:\s*\d+:\s*vite:\s*not found/i,
  /scripts\/build-android\.sh/i,
  /CompletionTruncatedError/i,
  /\[timeout\]|بیلد APK بیش از ۱۲ دقیقه/i,
  /ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|ECONNRESET|socket hang up/i,
  /ENOSPC|ENOMEM|Java heap space|OutOfMemoryError/i,
  /AI provider error (?:429|502|503|504)/i,
  /پروژهٔ مرتبط با این بیلد یافت نشد|فایل‌های پروژه در نسخهٔ انتخابی یافت نشدند/i,
];

/**
 * Classifies build/execution errors into `infra_error` (server/SDK/cache/script/network/model ceiling)
 * vs `code_error` (generated app TypeScript/Vite/Gradle source errors).
 * `infra_error` MUST NOT trigger AI auto-fix and MUST NOT consume user quota.
 */
export function classifyBuildError(log: string | null | undefined): BuildErrorCategory {
  const text = (log ?? "").trim();
  if (!text) return "infra_error";
  for (const pattern of INFRA_ERROR_PATTERNS) {
    if (pattern.test(text)) return "infra_error";
  }
  return "code_error";
}

/**
 * Builds the isolated child process environment for local APK compilation.
 * Explicitly injects `npm_config_include=dev` and `npm_config_cache` while preserving `NODE_ENV=production`.
 */
export function buildLocalApkChildEnv(opts: {
  baseEnv?: NodeJS.ProcessEnv;
  sdkRoot: string;
  javaHome: string;
  gradleHome: string;
  backendUrl?: string;
}): NodeJS.ProcessEnv {
  const base = opts.baseEnv ?? process.env;
  const npmCache = base.npm_config_cache?.trim() || path.join(os.tmpdir(), "ideaapp-npm-cache");
  return {
    ...base,
    NODE_ENV: base.NODE_ENV || "production",
    npm_config_include: "dev",
    npm_config_cache: npmCache,
    ANDROID_HOME: opts.sdkRoot,
    ANDROID_SDK_ROOT: opts.sdkRoot,
    JAVA_HOME: opts.javaHome,
    GRADLE_USER_HOME: opts.gradleHome,
    GRADLE_OPTS: "-Xmx2048m -Dorg.gradle.daemon=false -Dfile.encoding=UTF-8",
    PATH: `${path.join(opts.javaHome, "bin")}:${path.join(opts.sdkRoot, "cmdline-tools", "latest", "bin")}:${path.join(opts.sdkRoot, "platform-tools")}:${base.PATH ?? "/usr/local/bin:/usr/bin:/bin"}`,
    ...(opts.backendUrl ? { API_URL: opts.backendUrl, VITE_API_URL: opts.backendUrl } : {}),
  };
}

export interface PrepareLocalApkWorkspaceResult {
  ok: boolean;
  error?: string;
  scriptSource: "snapshot" | "ci-build-alias" | "platform-injected" | "missing";
}

/**
 * Validates required project build files and ensures `scripts/build-android.sh` is present
 * and executable (`0o755`) in the temporary local APK build workspace.
 * Supports legacy snapshots that only have `scripts/ci-build.sh` or lack the script entirely.
 */
export async function prepareLocalApkWorkspace(
  workDir: string,
  template: AppTemplate,
): Promise<PrepareLocalApkWorkspaceResult> {
  if (!existsSync(path.join(workDir, "package.json"))) {
    return {
      ok: false,
      error: "فایل ضروری package.json در فایل‌های این اسنپ‌شات وجود ندارد.",
      scriptSource: "missing",
    };
  }

  if (template === "capacitor") {
    const hasCapConfig =
      existsSync(path.join(workDir, "capacitor.config.json")) ||
      existsSync(path.join(workDir, "capacitor.config.ts")) ||
      existsSync(path.join(workDir, "capacitor.config.js"));
    if (!hasCapConfig) {
      return {
        ok: false,
        error: "فایل پیکربندی Capacitor (capacitor.config.json) در فایل‌های پروژه وجود ندارد.",
        scriptSource: "missing",
      };
    }
  } else if (template === "expo") {
    const hasExpoConfig =
      existsSync(path.join(workDir, "app.json")) ||
      existsSync(path.join(workDir, "app.config.js")) ||
      existsSync(path.join(workDir, "app.config.ts"));
    if (!hasExpoConfig) {
      return {
        ok: false,
        error: "فایل پیکربندی Expo (app.json) در فایل‌های پروژه وجود ندارد.",
        scriptSource: "missing",
      };
    }
  }

  const androidScriptPath = path.join(workDir, ANDROID_BUILD_SCRIPT_PATH);
  const ciScriptPath = path.join(workDir, BUILD_SCRIPT_PATH);
  let scriptSource: PrepareLocalApkWorkspaceResult["scriptSource"] = "snapshot";

  await mkdir(path.dirname(androidScriptPath), { recursive: true });

  if (existsSync(androidScriptPath)) {
    await chmod(androidScriptPath, 0o755);
  } else if (existsSync(ciScriptPath)) {
    await copyFile(ciScriptPath, androidScriptPath);
    await chmod(androidScriptPath, 0o755);
    scriptSource = "ci-build-alias";
  } else {
    const canonicalScript = template === "expo" ? EXPO_BUILD_SCRIPT : CAPACITOR_BUILD_SCRIPT;
    await writeFile(androidScriptPath, canonicalScript, "utf8");
    await chmod(androidScriptPath, 0o755);
    scriptSource = "platform-injected";
  }

  // Ensure helper script exists if android-permissions.txt is present on Capacitor projects.
  if (
    template === "capacitor" &&
    existsSync(path.join(workDir, "android-permissions.txt")) &&
    !existsSync(path.join(workDir, "scripts", "add-android-permissions.mjs"))
  ) {
    await writeFile(
      path.join(workDir, "scripts", "add-android-permissions.mjs"),
      CAPACITOR_ADD_PERMISSIONS_SCRIPT,
      "utf8",
    );
  }

  return { ok: true, scriptSource };
}

function runBuildCommand(
  workDir: string,
  envVars: NodeJS.ProcessEnv,
  signal?: AbortSignal,
): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    let output = "";
    const append = (chunk: Buffer | string) => {
      output += chunk.toString();
      if (output.length > MAX_LOG_CHARS) {
        output = output.slice(-MAX_LOG_CHARS);
      }
    };

    const child = spawn("bash", ["scripts/build-android.sh"], {
      cwd: workDir,
      env: envVars,
      stdio: ["ignore", "pipe", "pipe"],
    });

    child.stdout.on("data", append);
    child.stderr.on("data", append);

    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, BUILD_TIMEOUT_MS);

    const onAbort = () => {
      child.kill("SIGTERM");
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    child.on("error", (err) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      append(`\n[spawn error] ${err.message}`);
      resolve({ code: 1, output });
    });

    child.on("close", (code) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      if (timedOut) {
        append("\n[timeout] بیلد APK بیش از ۱۲ دقیقه طول کشید و متوقف شد.");
      }
      resolve({ code: timedOut ? 124 : (code ?? 1), output });
    });
  });
}

/**
 * Claims one queued `provider = 'local'` APK build job and compiles the Android APK
 * directly on this server using Android SDK + Gradle cache + OpenJDK 21 (zero GitHub needed).
 */
export async function processNextLocalApkBuild(signal?: AbortSignal): Promise<boolean> {
  if (!isLocalApkBuilderAvailable()) return false;

  const claimed = await queryRows<{
    id: string;
    project_id: string;
    generation_id: string | null;
  }>(sql`
    UPDATE build_jobs
    SET status = 'in_progress', updated_at = now()
    WHERE id = (
      SELECT id FROM build_jobs
      WHERE provider = 'local' AND status = 'queued'
      ORDER BY created_at ASC
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    RETURNING id, project_id, generation_id
  `);

  const job = claimed[0];
  if (!job) return false;

  const workDir = path.join(os.tmpdir(), `ideaapp-apk-${job.id}`);
  const failJob = async (message: string, category?: BuildErrorCategory) => {
    const errorCategory = category ?? classifyBuildError(message);
    await db()
      .update(schema.buildJobs)
      .set({
        status: "completed",
        conclusion: "failure",
        failureLog: message.slice(-8_000),
        errorCategory,
        updatedAt: new Date(),
      })
      .where(eq(schema.buildJobs.id, job.id));
  };

  try {
    const [project] = await db()
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.id, job.project_id))
      .limit(1);

    if (!project) {
      await failJob("پروژهٔ مرتبط با این بیلد یافت نشد.");
      return true;
    }

    const genId = job.generation_id ?? project.currentGenerationId;
    if (!genId) {
      await failJob("کد تولیدشده‌ای برای ساخت APK وجود ندارد.");
      return true;
    }

    const [generation] = await db()
      .select()
      .from(schema.generationJobs)
      .where(eq(schema.generationJobs.id, genId))
      .limit(1);

    if (!generation?.files?.length) {
      await failJob("فایل‌های پروژه در نسخهٔ انتخابی یافت نشدند.");
      return true;
    }

    await rm(workDir, { recursive: true, force: true });
    await mkdir(workDir, { recursive: true });

    for (const file of generation.files) {
      const rel = safeRelativePath(file.path);
      const dest = path.join(workDir, rel);
      await mkdir(path.dirname(dest), { recursive: true });
      await writeFile(dest, file.content, "utf8");
      if (rel.endsWith(".sh") || file.executable) {
        await chmod(dest, 0o755);
      }
    }

    const prepared = await prepareLocalApkWorkspace(workDir, project.template);
    if (!prepared.ok) {
      await failJob(prepared.error ?? "فایل‌های ضروری ساخت اندروید در پروژه کامل نیستند.");
      return true;
    }

    let backendUrl = "";
    if (project.spec?.needsBackend) {
      backendUrl = (await resolveProjectBackendUrl(project.id)) ?? "";
      if (backendUrl) {
        await writeFile(
          path.join(workDir, ".env.production.local"),
          `VITE_API_URL=${backendUrl}\nAPI_URL=${backendUrl}\n`,
          "utf8",
        );
      }
    }

    const sdkRoot = resolveAndroidSdkRoot() ?? DEFAULT_SDK_ROOT;
    const javaHome = resolveJavaHome() ?? DEFAULT_JAVA_HOME;
    const gradleHome = process.env.GRADLE_USER_HOME?.trim() || DEFAULT_GRADLE_CACHE;

    const childEnv = buildLocalApkChildEnv({
      sdkRoot,
      javaHome,
      gradleHome,
      backendUrl,
    });

    const { code, output } = await runBuildCommand(workDir, childEnv, signal);
    const builtApk = path.join(workDir, "dist-apk", "app.apk");

    if (code !== 0 || !existsSync(builtApk)) {
      const msg = output || `ساخت APK با کد خطای ${code} متوقف شد.`;
      await failJob(msg, classifyBuildError(msg));
      return true;
    }

    const targetDir = localApkStorageDir();
    await mkdir(targetDir, { recursive: true });
    const targetPath = localApkFilePath(job.id);
    await copyFile(builtApk, targetPath);
    await chmod(targetPath, 0o640).catch(() => undefined);
    const info = await stat(targetPath);

    const apkName = `${slugify(project.slug || project.name, "app")}.apk`;
    await db()
      .update(schema.buildJobs)
      .set({
        status: "completed",
        conclusion: "success",
        apkName,
        apkSizeBytes: info.size,
        failureLog: null,
        updatedAt: new Date(),
      })
      .where(eq(schema.buildJobs.id, job.id));

    return true;
  } catch (err) {
    await failJob(err instanceof Error ? err.message : String(err));
    return true;
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
