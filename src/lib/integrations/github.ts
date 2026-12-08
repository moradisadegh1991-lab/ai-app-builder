import { env } from "../env";
import type { GeneratedFile } from "../templates/types";

const API = "https://api.github.com";

/** GitHub answered 401: the stored token was revoked, expired or belongs to a reset OAuth app. */
export const GITHUB_TOKEN_REJECTED =
  "GitHub توکن ذخیره‌شده را نپذیرفت (باطل یا لغو شده است). در صفحه «اتصال‌ها و کلیدها» روی «اتصال دوباره / تغییر حساب» بزنید و بعد دوباره تلاش کنید.";

/** GitHub rejected updating .github/workflows because the token lacks the `workflow` OAuth scope. */
export const GITHUB_WORKFLOW_SCOPE_MISSING =
  "حساب GitHub متصل‌شده مجوز اجرای Workflow (دسترسی workflow) ندارد. در صفحه «اتصال‌ها و کلیدها» روی «اتصال دوباره / تغییر حساب» بزنید تا مجوز کامل صادر شود.";

/** GitHub Actions is disabled on the repository, user account, or organization. */
export const GITHUB_ACTIONS_DISABLED =
  "سرویس GitHub Actions در این مخزن یا حساب GitHub غیرفعال است. در تنظیمات مخزن در GitHub بخش Actions را فعال کنید و دوباره تلاش کنید.";

const REQUEST_TIMEOUT_MS = 25_000;
const TRANSIENT_STATUSES = new Set([502, 503, 504]);

export class GitHubError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly rawMessage?: string,
  ) {
    super(message);
  }
}

export class GitHubRepoNotFoundError extends GitHubError {
  constructor(owner: string, repo: string) {
    super(404, `مخزن GitHub (${owner}/${repo}) پیدا نشد یا حذف شده است.`);
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function classifyGitHubError(status: number, method: string, path: string, rawMessage: string): string {
  if (status === 401) return GITHUB_TOKEN_REJECTED;
  if (
    (status === 403 || status === 422) &&
    /without [`'"]?workflow[`'"]? scope|create or update workflow|workflow scope/i.test(rawMessage)
  ) {
    return GITHUB_WORKFLOW_SCOPE_MISSING;
  }
  if (status === 403 && /actions (?:is|are) disabled|workflow (?:is|are) disabled/i.test(rawMessage)) {
    return GITHUB_ACTIONS_DISABLED;
  }
  return `GitHub ${method} ${path} → ${status}: ${rawMessage}`;
}

async function gh<T = any>(
  token: string,
  method: string,
  path: string,
  body?: unknown,
  options: { retries?: number } = {},
): Promise<T> {
  const maxRetries = options.retries ?? (method === "GET" ? 2 : 1);
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    let response: Response;
    try {
      response = await fetch(`${API}${path}`, {
        method,
        headers: {
          accept: "application/vnd.github+json",
          authorization: `Bearer ${token}`,
          "x-github-api-version": "2022-11-28",
          "user-agent": "idea2app-ai",
          ...(body ? { "content-type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      lastError = error;
      if (attempt < maxRetries) {
        await sleep(500 * (attempt + 1));
        continue;
      }
      throw new GitHubError(503, "اتصال به GitHub با وقفه یا خطای شبکه مواجه شد. چند لحظه بعد دوباره تلاش کنید.");
    }

    if (response.status === 204) return undefined as T;
    const text = await response.text();
    if (!response.ok) {
      if (TRANSIENT_STATUSES.has(response.status) && attempt < maxRetries) {
        await sleep(600 * (attempt + 1));
        continue;
      }
      let message = text;
      try {
        const parsed = JSON.parse(text) as { message?: string; errors?: Array<{ message?: string }> };
        const details = Array.isArray(parsed.errors)
          ? parsed.errors.map((e) => e?.message).filter(Boolean).join("; ")
          : "";
        message = details && parsed.message ? `${parsed.message} (${details})` : (parsed.message ?? text);
      } catch {
        // keep raw text
      }
      throw new GitHubError(response.status, classifyGitHubError(response.status, method, path, message), message);
    }
    return (text ? JSON.parse(text) : undefined) as T;
  }

  throw lastError instanceof Error
    ? lastError
    : new GitHubError(503, "اتصال به GitHub ناموفق بود. دوباره تلاش کنید.");
}

/** Follows a GitHub download endpoint that answers with a short-lived redirect. */
async function signedRedirect(token: string, path: string, accept: string): Promise<string> {
  const response = await fetch(`${API}${path}`, {
    headers: {
      accept,
      authorization: `Bearer ${token}`,
      "x-github-api-version": "2022-11-28",
      "user-agent": "idea2app-ai",
    },
    redirect: "manual",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const location = response.headers.get("location");
  if (response.status >= 300 && response.status < 400 && location) return location;
  throw new GitHubError(
    response.status,
    response.status === 401 ? GITHUB_TOKEN_REJECTED : `GitHub download ${path} did not return a redirect (${response.status})`,
  );
}

// ------------------------------------------------------------------ OAuth

/** Connecting GitHub: the platform creates repositories and runs workflows for the user. */
export const GITHUB_SCOPES = "repo workflow read:user user:email";
/** Signing in only proves identity, so it asks for no repository access. */
export const GITHUB_LOGIN_SCOPES = "read:user user:email";

export function authorizeUrl(state: string, scope: string = GITHUB_SCOPES): string {
  const params = new URLSearchParams({
    client_id: env.githubClientId(),
    redirect_uri: `${env.appUrl()}/api/auth/github/callback`,
    scope,
    state,
    allow_signup: "true",
  });
  return `https://github.com/login/oauth/authorize?${params}`;
}

/** A failed GitHub code exchange; `detail` is GitHub's short error code, safe to show the user. */
export class GitHubOAuthError extends Error {
  constructor(
    message: string,
    readonly detail: string,
  ) {
    super(message);
  }
}

export async function exchangeCode(code: string): Promise<{ accessToken: string; scope: string }> {
  const response = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({
      client_id: env.githubClientId(),
      client_secret: env.githubClientSecret(),
      code,
      redirect_uri: `${env.appUrl()}/api/auth/github/callback`,
    }),
  });
  const data = await response.json();
  if (!response.ok || !data.access_token) {
    const code = typeof data.error === "string" && /^[a-z_]{1,40}$/.test(data.error) ? data.error : `http_${response.status}`;
    throw new GitHubOAuthError(`GitHub OAuth failed: ${data.error_description ?? data.error ?? response.status}`, code);
  }
  return { accessToken: data.access_token, scope: data.scope ?? "" };
}

export interface GitHubUser {
  id: number;
  login: string;
  name: string | null;
  email: string | null;
  avatar_url: string;
}

export function getAuthenticatedUser(token: string) {
  return gh<GitHubUser>(token, "GET", "/user");
}

export interface GitHubEmail {
  email: string;
  primary: boolean;
  verified: boolean;
}

/**
 * The address to identify a user by: their primary verified e-mail (GitHub returns
 * it even when it is hidden on the profile). A noreply address is never used —
 * it cannot receive login codes or receipts.
 */
export function pickVerifiedEmail(emails: GitHubEmail[]): string | null {
  const usable = emails.filter((e) => e.verified && !e.email.toLowerCase().endsWith("@users.noreply.github.com"));
  const chosen = usable.find((e) => e.primary) ?? usable[0];
  return chosen ? chosen.email.toLowerCase() : null;
}

export async function getVerifiedEmail(token: string): Promise<string | null> {
  return pickVerifiedEmail(await gh<GitHubEmail[]>(token, "GET", "/user/emails"));
}

// ------------------------------------------------------------ repositories

export interface RepoInfo {
  id: number;
  owner: string;
  name: string;
  htmlUrl: string;
  defaultBranch: string;
}

/** Ensures repository names always satisfy GitHub naming rules (ASCII alphanumeric + hyphens). */
export function sanitizeRepoName(raw: string, fallback = "idea2app"): string {
  const clean = raw
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^[-._]+|[-._]+$/g, "")
    .slice(0, 80)
    .replace(/[-._]+$/g, "");
  return clean || fallback;
}

/**
 * Strips newlines and ASCII control characters from repo descriptions.
 * GitHub rejects descriptions containing `\n`/`\r`/`\t` with HTTP 422!
 */
export function sanitizeRepoDescription(raw: string): string {
  return raw
    .replace(/[\u0000-\u001F\u007F]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

export async function getRepository(token: string, owner: string, repo: string): Promise<RepoInfo | null> {
  try {
    const data = await gh(token, "GET", `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`);
    return {
      id: data.id,
      owner: data.owner?.login ?? owner,
      name: data.name ?? repo,
      htmlUrl: data.html_url,
      defaultBranch: data.default_branch ?? "main",
    };
  } catch (error) {
    if (error instanceof GitHubError && error.status === 404) return null;
    throw error;
  }
}

export async function createRepository(
  token: string,
  baseName: string,
  description: string,
  org?: string,
): Promise<RepoInfo> {
  const endpoint = org ? `/orgs/${encodeURIComponent(org)}/repos` : "/user/repos";
  const safeBase = sanitizeRepoName(baseName);
  const safeDescription = sanitizeRepoDescription(description);

  for (let attempt = 0; attempt < 5; attempt++) {
    const name = attempt === 0 ? safeBase : `${safeBase.slice(0, 72)}-${Math.random().toString(36).slice(2, 6)}`;
    try {
      const repo = await gh(token, "POST", endpoint, {
        name,
        description: safeDescription,
        private: true,
        auto_init: true,
        has_wiki: false,
      });
      return {
        id: repo.id,
        owner: repo.owner.login,
        name: repo.name,
        htmlUrl: repo.html_url,
        defaultBranch: repo.default_branch ?? "main",
      };
    } catch (error) {
      // Only treat 422 as a name collision when GitHub reports name already exists (or generic 422 without control-char/other errors).
      if (error instanceof GitHubError && error.status === 422) {
        const raw = error.rawMessage ?? error.message;
        const isOtherValidationError =
          /control characters|too long|not valid|invalid|permission|suspended|quota|limit|workflow/i.test(raw) &&
          !/already exists/i.test(raw);
        if (!isOtherValidationError) continue;
      }
      throw error;
    }
  }
  throw new Error("ساخت Repository ممکن نشد: نام‌های پیشنهادی همگی تکراری بودند.");
}

async function bootstrapEmptyRepository(token: string, owner: string, repo: string, branch: string): Promise<string> {
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const res = await gh<{ commit?: { sha?: string } }>(token, "PUT", `${base}/contents/.gitkeep`, {
    message: "chore: initialize repository",
    content: Buffer.from("").toString("base64"),
    branch,
  });
  if (res.commit?.sha) return res.commit.sha;
  const ref = await gh(token, "GET", `${base}/git/ref/heads/${encodeURIComponent(branch)}`);
  return ref.object.sha as string;
}

async function resolveBranchHead(
  token: string,
  owner: string,
  repo: string,
  preferredBranch: string,
): Promise<{ sha: string; branch: string }> {
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  let branch = preferredBranch || "main";
  let checkedRepo = false;

  // A freshly auto-initialised repository can take a moment to expose its ref.
  for (let attempt = 0; ; attempt++) {
    try {
      const ref = await gh(token, "GET", `${base}/git/ref/heads/${encodeURIComponent(branch)}`, undefined, { retries: 0 });
      return { sha: ref.object.sha as string, branch };
    } catch (error) {
      if (!(error instanceof GitHubError)) throw error;

      // Empty repository (0 commits): bootstrap cleanly with an initial file instead of failing!
      if (error.status === 409) {
        if (attempt < 2) {
          await sleep(800 * (attempt + 1));
          continue;
        }
        const sha = await bootstrapEmptyRepository(token, owner, repo, branch);
        return { sha, branch };
      }

      if (error.status === 404) {
        // Inspect the repo once on 404 to detect deleted repos OR custom default branches (e.g., master).
        if (!checkedRepo) {
          checkedRepo = true;
          const info = await getRepository(token, owner, repo);
          if (!info) throw new GitHubRepoNotFoundError(owner, repo);
          if (info.defaultBranch && info.defaultBranch !== branch) {
            branch = info.defaultBranch;
            continue;
          }
        }
        if (attempt < 4) {
          await sleep(800 * (attempt + 1));
          continue;
        }
        // If the repo exists but still has no ref after waiting, bootstrap it cleanly.
        const sha = await bootstrapEmptyRepository(token, owner, repo, branch);
        return { sha, branch };
      }

      throw error;
    }
  }
}

/**
 * Commits a full snapshot of the project in a single commit using the Git
 * Data API (one tree + one commit instead of one commit per file). Files not
 * in the snapshot are removed. Automatically handles non-main default branches,
 * empty repositories, and non-fast-forward concurrent ref updates.
 */
export async function commitSnapshot(
  token: string,
  repo: { owner: string; name: string; branch: string },
  files: GeneratedFile[],
  message: string,
): Promise<string> {
  const base = `/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}`;
  const normalizedFiles = new Map<string, GeneratedFile>();
  for (const file of files) {
    const cleanPath = file.path.trim().replace(/^\/+/, "");
    if (!cleanPath) continue;
    normalizedFiles.set(cleanPath, { ...file, path: cleanPath });
  }
  const treeEntries = [...normalizedFiles.values()].map((file) => ({
    path: file.path,
    mode: file.executable ? "100755" : "100644",
    type: "blob",
    content: file.content,
  }));

  let { sha: parentSha, branch } = await resolveBranchHead(token, repo.owner, repo.name, repo.branch);

  const tree = await gh(token, "POST", `${base}/git/trees`, { tree: treeEntries });

  for (let attempt = 0; attempt < 2; attempt++) {
    const commit = await gh(token, "POST", `${base}/git/commits`, {
      message,
      tree: tree.sha,
      parents: [parentSha],
    });
    try {
      await gh(token, "PATCH", `${base}/git/refs/heads/${encodeURIComponent(branch)}`, {
        sha: commit.sha,
        force: false,
      });
      return commit.sha as string;
    } catch (error) {
      // If another commit landed concurrently on GitHub (non-fast-forward 422), refresh head and retry once.
      if (attempt === 0 && error instanceof GitHubError && error.status === 422 && /fast forward/i.test(error.rawMessage ?? error.message)) {
        const refreshed = await resolveBranchHead(token, repo.owner, repo.name, branch);
        parentSha = refreshed.sha;
        branch = refreshed.branch;
        continue;
      }
      throw error;
    }
  }

  throw new GitHubError(409, "ثبت نسخه در GitHub به دلیل تغییر هم‌زمان شاخه کامل نشد؛ دوباره تلاش کنید.");
}

export async function setRepositoryVariable(token: string, owner: string, repo: string, name: string, value: string) {
  try {
    await gh(token, "PATCH", `/repos/${owner}/${repo}/actions/variables/${name}`, { name, value });
  } catch (error) {
    if (!(error instanceof GitHubError) || error.status !== 404) throw error;
    await gh(token, "POST", `/repos/${owner}/${repo}/actions/variables`, { name, value });
  }
}

// ----------------------------------------------------------------- actions

export interface WorkflowRun {
  id: number;
  run_number: number;
  html_url: string;
  status: string;
  conclusion: string | null;
  head_sha: string;
  path: string;
  event: string;
  created_at: string;
}

export async function dispatchWorkflow(token: string, owner: string, repo: string, workflowFile: string, ref: string) {
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/workflows/${encodeURIComponent(workflowFile)}/dispatches`;
  let targetRef = ref || "main";
  let checkedBranch = false;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await gh(token, "POST", base, { ref: targetRef });
      return;
    } catch (error) {
      if (error instanceof GitHubError && (error.status === 422 || error.status === 404)) {
        if (!checkedBranch) {
          checkedBranch = true;
          const info = await getRepository(token, owner, repo);
          if (info && info.defaultBranch && info.defaultBranch !== targetRef) {
            targetRef = info.defaultBranch;
            continue;
          }
        }
        // GitHub can take a moment to index a newly committed workflow file.
        if (attempt === 0 && error.status === 404) {
          await sleep(1200);
          continue;
        }
      }
      throw error;
    }
  }
}

/** Newest run of the given workflow for a commit, created after `notBefore`. */
export async function findWorkflowRun(
  token: string,
  owner: string,
  repo: string,
  workflowFile: string,
  headSha: string,
  notBefore: Date,
): Promise<WorkflowRun | null> {
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/workflows/${encodeURIComponent(workflowFile)}/runs`;
  const threshold = notBefore.getTime() - 60_000;
  const pickBest = (runs: WorkflowRun[]) =>
    runs
      .filter((run) => run.head_sha === headSha && new Date(run.created_at).getTime() >= threshold)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0] ?? null;

  try {
    const data = await gh<{ workflow_runs: WorkflowRun[] }>(
      token,
      "GET",
      `${base}?head_sha=${encodeURIComponent(headSha)}&per_page=20`,
    );
    const direct = pickBest(data.workflow_runs ?? []);
    if (direct) return direct;
  } catch (error) {
    // Newly created repos may return 404 for the workflow endpoint for a few seconds before indexing completes.
    if (error instanceof GitHubError && error.status === 404) return null;
    throw error;
  }

  // Fallback: GitHub's head_sha index occasionally lags behind the main workflow runs list.
  try {
    const recent = await gh<{ workflow_runs: WorkflowRun[] }>(token, "GET", `${base}?per_page=10`);
    return pickBest(recent.workflow_runs ?? []);
  } catch {
    return null;
  }
}

export async function getWorkflowRun(token: string, owner: string, repo: string, runId: number) {
  return gh<WorkflowRun>(token, "GET", `/repos/${owner}/${repo}/actions/runs/${runId}`);
}

export async function findRunArtifact(token: string, owner: string, repo: string, runId: number) {
  const data = await gh<{ artifacts: { id: number; name: string; size_in_bytes: number; expired: boolean }[] }>(
    token,
    "GET",
    `/repos/${owner}/${repo}/actions/runs/${runId}/artifacts`,
  );
  return data.artifacts.find((a) => !a.expired) ?? null;
}

export async function findReleaseApk(token: string, owner: string, repo: string, tag: string) {
  try {
    const release = await gh<{ assets: { id: number; name: string; size: number }[] }>(
      token,
      "GET",
      `/repos/${owner}/${repo}/releases/tags/${encodeURIComponent(tag)}`,
    );
    return release.assets.find((asset) => asset.name.endsWith(".apk")) ?? null;
  } catch (error) {
    if (error instanceof GitHubError && error.status === 404) return null;
    throw error;
  }
}

const HIGH_SIGNAL_LOG_RE =
  /error TS\d+|SyntaxError|TypeError|ReferenceError|ERESOLVE|FAILURE:|Execution failed|Build failed|MISSING_EXPORT|RollupError|Could not resolve|Cannot find module|npm ERR!|npm error|FATAL|Exception:/i;

/**
 * Extracts high-signal compiler/Gradle/npm error lines plus the tail of the failed
 * job's log so AI auto-fix pinpoints the exact root cause instead of noisy teardown lines.
 */
export function extractFailedLogExcerpt(rawLog: string, maxLines = 150): string {
  const cleaned = rawLog
    .split(/\r?\n/)
    .map((line) => line.replace(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z\s/, ""));
  if (cleaned.length <= maxLines) return cleaned.join("\n");

  const signalBudget = Math.floor(maxLines * 0.45);
  const tailBudget = maxLines - signalBudget;
  const tailStart = Math.max(0, cleaned.length - tailBudget);

  const signalLines: string[] = [];
  const seen = new Set<number>();
  for (let i = 0; i < tailStart && signalLines.length < signalBudget; i++) {
    if (HIGH_SIGNAL_LOG_RE.test(cleaned[i]!)) {
      const from = Math.max(0, i - 1);
      const to = Math.min(tailStart - 1, i + 2);
      for (let j = from; j <= to && signalLines.length < signalBudget; j++) {
        if (!seen.has(j)) {
          seen.add(j);
          signalLines.push(cleaned[j]!);
        }
      }
    }
  }

  const tailLines = cleaned.slice(tailStart);
  if (signalLines.length === 0) return cleaned.slice(-maxLines).join("\n");
  return [...signalLines, "--- (tail of build log) ---", ...tailLines].join("\n");
}

/** Last lines + high-signal error excerpt of the failed job's log, used as context for AI auto-fix. */
export async function failedJobLog(token: string, owner: string, repo: string, runId: number, maxLines = 150) {
  const jobs = await gh<{ jobs: { id: number; name: string; conclusion: string | null }[] }>(
    token,
    "GET",
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs/${runId}/jobs`,
  );
  const failed = jobs.jobs.find((job) => job.conclusion === "failure") ?? jobs.jobs[0];
  if (!failed) return "";
  const url = await signedRedirect(
    token,
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/jobs/${failed.id}/logs`,
    "application/vnd.github+json",
  );
  const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!response.ok) return "";
  return extractFailedLogExcerpt(await response.text(), maxLines);
}

export function releaseAssetDownloadUrl(token: string, owner: string, repo: string, assetId: number) {
  return signedRedirect(token, `/repos/${owner}/${repo}/releases/assets/${assetId}`, "application/octet-stream");
}

export function artifactDownloadUrl(token: string, owner: string, repo: string, artifactId: number) {
  return signedRedirect(token, `/repos/${owner}/${repo}/actions/artifacts/${artifactId}/zip`, "application/vnd.github+json");
}

// ------------------------------------------------------------- deploy keys

/** Adds a read-only SSH deploy key (used by the VPS agent to pull the code). */
export async function addDeployKey(token: string, owner: string, repo: string, title: string, key: string) {
  const data = await gh<{ id: number }>(token, "POST", `/repos/${owner}/${repo}/keys`, { title, key, read_only: true });
  return data.id;
}

export async function deleteDeployKey(token: string, owner: string, repo: string, keyId: number) {
  try {
    await gh(token, "DELETE", `/repos/${owner}/${repo}/keys/${keyId}`);
  } catch (error) {
    if (!(error instanceof GitHubError) || error.status !== 404) throw error;
  }
}
