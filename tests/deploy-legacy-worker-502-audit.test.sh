#!/usr/bin/env bash
set -Eeuo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
export REAL_NPM="$(command -v npm)"
fixture="$(mktemp -d /tmp/legacy-worker-502-audit.XXXXXX)"
trap 'rm -rf "$fixture"' EXIT
git clone --quiet --shared "$repo" "$fixture/app"
git -C "$fixture/app" checkout --quiet --detach 848fc2a9a0078f542bd7db6ba4a4b2c1a45b8747
ln -s "$repo/node_modules" "$fixture/app/node_modules"
mkdir -p "$fixture/mock" "$fixture/backups"

cat > "$fixture/mock/id" <<'SH'
#!/usr/bin/env bash
[[ "$1" == -u ]] && { echo 0; exit; }
exec /usr/bin/id "$@"
SH
cat > "$fixture/mock/runuser" <<'SH'
#!/usr/bin/env bash
if [[ "$*" == *"test -r"* ]]; then
  exit 0
fi
echo 0
SH
cat > "$fixture/mock/psql" <<'SH'
#!/usr/bin/env bash
exit 0
SH
cat > "$fixture/mock/systemctl" <<'SH'
#!/usr/bin/env bash
echo "$*" >> "$SERVICE_LOG"
if [[ "$1" == show ]]; then echo moradiidea; fi
exit 0
SH
cat > "$fixture/mock/npm" <<'SH'
#!/usr/bin/env bash
if [[ "${FAIL_TYPECHECK:-0}" == 1 ]]; then
  exit 1
fi
if [[ "${REAL_TYPECHECK:-0}" == 1 ]]; then
  exec "$REAL_NPM" "$@"
fi
exit 0
SH
cat > "$fixture/mock/curl" <<'SH'
#!/usr/bin/env bash
exit 0
SH
chmod +x "$fixture/mock/"*

export PATH="$fixture/mock:$PATH" SERVICE_LOG="$fixture/systemctl.log"
export APP_DIR="$fixture/app" BACKUP_DIR="$fixture/backups"
export PATCH_424_FILE="$repo/deploy/patches/legacy-worker-arvan-424.patch"
export PATCH_502_FILE="$repo/deploy/patches/legacy-worker-arvan-502-audit.patch"

files=(src/lib/ai/arvan-reference.ts src/lib/ai/providers.ts src/lib/ai/index.ts)

# 1. Production-like path: 848fc2a already has legacy-worker-arvan-424.patch applied.
git -C "$APP_DIR" apply "$PATCH_424_FILE"
for file in "${files[@]}"; do chmod 640 "$APP_DIR/$file"; done
REAL_TYPECHECK=1 bash "$repo/deploy/patches/apply-legacy-worker-arvan-502-audit.sh" > "$fixture/prod-success.log"
git -C "$APP_DIR" diff --check
grep -q 'AI call failed with retained reservation' "$APP_DIR/src/lib/ai/index.ts"
grep -q 'درگاه هوش مصنوعی آروان با خطای موقت HTTP' "$APP_DIR/src/lib/ai/providers.ts"
for file in "${files[@]}"; do
  [[ $(stat -c %a "$APP_DIR/$file") == 640 ]] || { echo "Patched mode changed: $file" >&2; exit 1; }
done

# 2. Idempotency guard: re-applying when already patched must fail cleanly before stopping services.
before_lines="$(wc -l < "$SERVICE_LOG")"
if bash "$repo/deploy/patches/apply-legacy-worker-arvan-502-audit.sh" > "$fixture/reapply.log" 2>&1; then
  echo "Re-applying already-patched worker unexpectedly succeeded" >&2
  exit 1
fi
after_lines="$(wc -l < "$SERVICE_LOG")"
[[ "$before_lines" == "$after_lines" ]] || { echo "Re-apply touched systemd services" >&2; exit 1; }

# 3. Real staging runtime test on the patched 848fc2a legacy worker checkout.
cat > "$APP_DIR/tests/legacy-848fc2a-502-staging.test.ts" <<'TS'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { readdirSync, readFileSync } from "node:fs";
import * as schema from "../src/lib/db/schema";
import { generateStructured } from "../src/lib/ai/index";
import { CompletionTruncatedError } from "../src/lib/ai/errors";
import { claimRun, enqueueWorkflow, taskStore } from "../src/lib/workflows/queue";
import { workOne } from "../src/lib/workflows/worker";

const h = vi.hoisted(() => ({ database: null as unknown }));
vi.mock("../src/lib/db", async () => ({
  db: () => h.database,
  schema: await import("../src/lib/db/schema"),
}));

let client: PGlite;
let database: ReturnType<typeof drizzle<typeof schema>>;
let user: schema.User;
let project: schema.Project;

const NGINX_502_HTML =
  "<html>\r\n<head><title>502 Bad Gateway</title></head>\r\n<body><center><h1>502 Bad Gateway</h1></center><hr><center>nginx</center></body>\r\n</html>";

beforeAll(async () => {
  client = new PGlite();
  for (const file of readdirSync("drizzle")
    .filter((f) => /^\d.*\.sql$/.test(f))
    .sort()) {
    await client.exec(readFileSync(`drizzle/${file}`, "utf8"));
  }
  database = drizzle(client, { schema });
  h.database = database;
}, 60000);

afterAll(async () => {
  await client.close();
});

beforeEach(async () => {
  await client.exec("DELETE FROM ai_tariffs; DELETE FROM rate_limits; DELETE FROM users;");
  [user] = await database.insert(schema.users).values({ email: "moradisadegh1991@gmail.com" }).returning();
  [project] = await database
    .insert(schema.projects)
    .values({
      userId: user!.id,
      name: "تست استیجینگ",
      slug: "staging-test",
      idea: "SECRET_IDEA_PROMPT_SHOULD_NOT_APPEAR_IN_LOGS",
      aiProvider: "gemini",
      kind: "website",
    })
    .returning();
  vi.stubEnv("UNLIMITED_EMAILS", "moradisadegh1991@gmail.com");
  vi.stubEnv(
    "AI_TOMAN_LIMITS_JSON",
    JSON.stringify({
      common: {
        platform_day: 5_000_000,
        platform_month: 50_000_000,
        user_day: 2_000_000,
        user_month: 20_000_000,
        project_day: 2_000_000,
        project_month: 20_000_000,
        run: 1_000_000,
      },
      free: {
        platform_day: 5_000_000,
        platform_month: 50_000_000,
        user_day: 500_000,
        user_month: 5_000_000,
        project_day: 500_000,
        project_month: 5_000_000,
        run: 500_000,
      },
    }),
  );
  vi.stubEnv("AI_GATEWAY_KIND", "arvan");
  vi.stubEnv("AI_GATEWAY_BASE_URL", "https://api.arvancloudai.ir/v1");
  vi.stubEnv("AI_GATEWAY_API_KEY", "test-arvan-secret-key-848fc2a");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Legacy 848fc2a worker PR #56 backport staging test", () => {
  it("keeps the truncation retry independent of a 424 fallback", async () => {
    const completion = (finishReason: string, outputTokens: number) =>
      new Response(JSON.stringify({
        choices: [{ message: { content: '{"ok":true}' }, finish_reason: finishReason }],
        model: "moonshotai/kimi-k2.6",
        usage: { prompt_tokens: 100, completion_tokens: outputTokens },
      }), { status: 200 });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('{"error":"failed dependency"}', { status: 424 }))
      .mockResolvedValueOnce(completion("length", 6000))
      .mockResolvedValueOnce(completion("stop", 7000));
    vi.stubGlobal("fetch", fetchMock);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const runId = await enqueueWorkflow(user!, project!, { kind: "spec", provider: "gemini" });
      const claimed = await claimRun(runId);
      expect(claimed).not.toBeNull();
      const result = await taskStore(claimed!, new AbortController().signal)
        .step("design", "designer", { scenario: "fallback-truncation" }, () => generateStructured({
        userId: user!.id, projectId: project!.id, runId, role: "designer",
        provider: "gemini", purpose: "spec", system: "Design JSON", prompt: "Design the screen",
        schema: z.object({ ok: z.boolean() }), maxOutputTokens: 6000,
      }));
      expect(result.data).toEqual({ ok: true });
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(fetchMock.mock.calls.map(([, request]) => {
        const body = JSON.parse(String(request?.body));
        return [body.model, body.max_tokens];
      })).toEqual([["Gemini-2.5-Pro", 6000], ["Kimi-K2.6", 6000], ["Kimi-K2.6", 12000]]);
      const reservations = await database.select().from(schema.usageReservations)
        .where(eq(schema.usageReservations.runId, runId));
      expect(reservations.map((r) => r.state).sort()).toEqual(["held", "settled", "settled"].sort());
      const records = await database.select().from(schema.usageRecords)
        .where(eq(schema.usageRecords.runId, runId));
      expect(records.map((r) => r.outputTokens).sort((a, b) => a - b)).toEqual([6000, 7000]);
      expect(records.every((r) => r.estimatedCostToman !== null)).toBe(true);
      const tasks = await database.select().from(schema.agentTasks)
        .where(eq(schema.agentTasks.runId, runId));
      expect(tasks).toMatchObject([{ key: "design", status: "succeeded" }]);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("stops after the one expanded-output retry following fallback", async () => {
    const truncated = (outputTokens: number) => new Response(JSON.stringify({
      choices: [{ message: { content: '{"ok":' }, finish_reason: "length" }],
      model: "moonshotai/kimi-k2.6",
      usage: { prompt_tokens: 100, completion_tokens: outputTokens },
    }), { status: 200 });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('{"error":"failed dependency"}', { status: 424 }))
      .mockResolvedValueOnce(truncated(6000))
      .mockResolvedValueOnce(truncated(12000));
    vi.stubGlobal("fetch", fetchMock);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const runId = await enqueueWorkflow(user!, project!, { kind: "spec", provider: "gemini" });
      const claimed = await claimRun(runId);
      expect(claimed).not.toBeNull();
      await expect(taskStore(claimed!, new AbortController().signal)
        .step("design", "designer", { scenario: "double-truncation" }, () => generateStructured({
        userId: user!.id, projectId: project!.id, runId, role: "designer",
        provider: "gemini", purpose: "spec", system: "Design JSON", prompt: "Design the screen",
        schema: z.object({ ok: z.boolean() }), maxOutputTokens: 6000,
      }))).rejects.toBeInstanceOf(CompletionTruncatedError);
      expect(fetchMock).toHaveBeenCalledTimes(3);
      const reservations = await database.select().from(schema.usageReservations)
        .where(eq(schema.usageReservations.runId, runId));
      expect(reservations.map((r) => r.state).sort()).toEqual(["held", "settled", "settled"].sort());
      const tasks = await database.select().from(schema.agentTasks)
        .where(eq(schema.agentTasks.runId, runId));
      expect(tasks).toMatchObject([{ key: "design", status: "failed" }]);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("does not send the expanded-output call when its separate reservation is rejected", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('{"error":"failed dependency"}', { status: 424 }))
      .mockImplementationOnce(async () => {
        const limits = JSON.parse(process.env.AI_TOMAN_LIMITS_JSON!);
        limits.common.run = 1;
        limits.free.run = 1;
        vi.stubEnv("AI_TOMAN_LIMITS_JSON", JSON.stringify(limits));
        return new Response(JSON.stringify({
          choices: [{ message: { content: '{"ok":' }, finish_reason: "length" }],
          model: "moonshotai/kimi-k2.6",
          usage: { prompt_tokens: 100, completion_tokens: 6000 },
        }), { status: 200 });
      });
    vi.stubGlobal("fetch", fetchMock);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const runId = await enqueueWorkflow(user!, project!, { kind: "spec", provider: "gemini" });
      expect(await claimRun(runId)).not.toBeNull();
      await expect(generateStructured({
        userId: user!.id, projectId: project!.id, runId, role: "designer",
        provider: "gemini", purpose: "spec", system: "Design JSON", prompt: "Design the screen",
        schema: z.object({ ok: z.boolean() }), maxOutputTokens: 6000,
      })).rejects.toMatchObject({ status: 429 });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      const reservations = await database.select().from(schema.usageReservations)
        .where(eq(schema.usageReservations.runId, runId));
      expect(reservations.map((r) => r.state).sort()).toEqual(["held", "settled"].sort());
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("handles 424 -> 502 nginx HTML without leakage or extra retries, retains both holds, and logs safe audit metadata", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('{"error":"upstream failed dependency"}', {
          status: 424,
          headers: { "content-type": "application/json", "x-request-id": "legacy-424-req-1" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(NGINX_502_HTML, {
          status: 502,
          headers: { "content-type": "text/html", "x-request-id": "legacy-502-req-2" },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    let runId: string;
    try {
      runId = await enqueueWorkflow(user!, project!, { kind: "spec", provider: "gemini" });
      expect(await workOne(undefined, { runId })).toBe(true);
    } finally {
      errSpy.mockRestore();
    }

    try {
      expect(fetchMock).toHaveBeenCalledTimes(2);
      const req1 = JSON.parse(String(fetchMock.mock.calls[0]![1]?.body));
      const req2 = JSON.parse(String(fetchMock.mock.calls[1]![1]?.body));
      expect(req1.model).toBe("Gemini-2.5-Pro");
      expect(req2.model).toBe("Kimi-K2.6");

      const [run] = await database.select().from(schema.workflowRuns).where(eq(schema.workflowRuns.id, runId!));
      expect(run?.status).toBe("failed");
      expect(run?.error).toContain("HTTP 502");
      expect(run?.error).toContain("legacy-502-req-2");
      expect(run?.error).not.toMatch(/<html|nginx|Bad Gateway/i);

      expect(await workOne(undefined, { runId })).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(2);

      const reservations = await database
        .select()
        .from(schema.usageReservations)
        .where(eq(schema.usageReservations.runId, runId!));
      expect(reservations).toHaveLength(2);
      expect(reservations.every((r) => r.state === "held")).toBe(true);

      const records = await database
        .select()
        .from(schema.usageRecords)
        .where(eq(schema.usageRecords.runId, runId!));
      expect(records).toHaveLength(0);

      const auditCalls = warnSpy.mock.calls.filter(([msg]) => msg === "AI call failed with retained reservation");
      expect(auditCalls).toHaveLength(2);
      const log1 = JSON.parse(String(auditCalls[0]![1]));
      const log2 = JSON.parse(String(auditCalls[1]![1]));
      expect(log1).toMatchObject({
        runId,
        projectId: project!.id,
        role: "architect",
        gateway: "api.arvancloudai.ir",
        model: "Gemini-2.5-Pro",
        status: 424,
        requestId: "legacy-424-req-1",
        fallbackAttempt: false,
      });
      expect(log2).toMatchObject({
        runId,
        projectId: project!.id,
        role: "architect",
        gateway: "api.arvancloudai.ir",
        model: "Kimi-K2.6",
        status: 502,
        requestId: "legacy-502-req-2",
        fallbackAttempt: true,
      });
      const serialized = warnSpy.mock.calls.flat().join(" ");
      expect(serialized).not.toContain("SECRET_IDEA_PROMPT_SHOULD_NOT_APPEAR_IN_LOGS");
      expect(serialized).not.toContain("test-arvan-secret-key-848fc2a");
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("releases reservation before inference on HTTP 402 without retained-reservation warning", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response('{"error":"insufficient credit"}', { status: 402 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const runId = await enqueueWorkflow(user!, project!, { kind: "spec", provider: "gemini" });
      expect(await workOne(undefined, { runId })).toBe(true);
      const reservations = await database
        .select()
        .from(schema.usageReservations)
        .where(eq(schema.usageReservations.runId, runId));
      expect(reservations).toHaveLength(1);
      expect(reservations[0]?.state).toBe("released");
      const auditCalls = warnSpy.mock.calls.filter(([msg]) => msg === "AI call failed with retained reservation");
      expect(auditCalls).toHaveLength(0);
    } finally {
      warnSpy.mockRestore();
      errSpy.mockRestore();
    }
  });
});
TS

(cd "$APP_DIR" && "$repo/node_modules/.bin/vitest" run tests/legacy-848fc2a-502-staging.test.ts)
rm -f "$APP_DIR/tests/legacy-848fc2a-502-staging.test.ts"

# 4. Rollback from production-like (424-patched) state must restore 424-patched files intact.
git -C "$APP_DIR" reset --quiet --hard 848fc2a9a0078f542bd7db6ba4a4b2c1a45b8747
git -C "$APP_DIR" apply "$PATCH_424_FILE"
for file in "${files[@]}"; do chmod 640 "$APP_DIR/$file"; done
if FAIL_TYPECHECK=1 bash "$repo/deploy/patches/apply-legacy-worker-arvan-502-audit.sh" > "$fixture/prod-rollback.log" 2>&1; then
  echo "Typecheck failure unexpectedly succeeded (prod state)" >&2
  exit 1
fi
git -C "$APP_DIR" apply --reverse --check "$PATCH_424_FILE" \
  || { echo "Rollback from 424-patched state did not preserve 424 patch" >&2; exit 1; }
if grep -q 'AI call failed with retained reservation' "$APP_DIR/src/lib/ai/index.ts"; then
  echo "Rollback from 424-patched state left 502-audit changes behind" >&2
  exit 1
fi
for file in "${files[@]}"; do
  [[ $(stat -c %a "$APP_DIR/$file") == 640 ]] || { echo "Rollback mode changed (prod): $file" >&2; exit 1; }
done

# 5. Clean 848fc2a staging path: applies both 424 + 502-audit cleanly and rolls back to clean on failure.
git -C "$APP_DIR" reset --quiet --hard 848fc2a9a0078f542bd7db6ba4a4b2c1a45b8747
for file in "${files[@]}"; do chmod 640 "$APP_DIR/$file"; done
bash "$repo/deploy/patches/apply-legacy-worker-arvan-502-audit.sh" > "$fixture/clean-success.log"
git -C "$APP_DIR" diff --check
grep -q 'arvanFallbackModel' "$APP_DIR/src/lib/ai/arvan-reference.ts"
grep -q 'AI call failed with retained reservation' "$APP_DIR/src/lib/ai/index.ts"
for file in "${files[@]}"; do
  [[ $(stat -c %a "$APP_DIR/$file") == 640 ]] || { echo "Patched mode changed (clean): $file" >&2; exit 1; }
done

git -C "$APP_DIR" reset --quiet --hard 848fc2a9a0078f542bd7db6ba4a4b2c1a45b8747
for file in "${files[@]}"; do chmod 640 "$APP_DIR/$file"; done
if FAIL_TYPECHECK=1 bash "$repo/deploy/patches/apply-legacy-worker-arvan-502-audit.sh" > "$fixture/clean-rollback.log" 2>&1; then
  echo "Typecheck failure unexpectedly succeeded (clean state)" >&2
  exit 1
fi
git -C "$APP_DIR" diff --quiet -- "${files[@]}" \
  || { echo "Rollback from clean state did not restore original source" >&2; exit 1; }
for file in "${files[@]}"; do
  [[ $(stat -c %a "$APP_DIR/$file") == 640 ]] || { echo "Rollback mode changed (clean): $file" >&2; exit 1; }
done
grep -q 'restart moradi-ideaapp-spec-worker.service moradi-ideaapp-code-worker.service' "$SERVICE_LOG"

echo "Legacy 848fc2a PR #56 backport patch, rollback, and staging runtime tests passed."
