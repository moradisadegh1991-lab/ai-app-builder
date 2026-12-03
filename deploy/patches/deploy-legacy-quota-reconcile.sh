#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

# Safe production rollout for IdeaApp Builder legacy quota reconciliation (0015 / 1795000000010).
# - Inspects all three real systemd services (web + spec worker + code worker).
# - Keeps any existing backup read-only for the disposable DB probe and takes a fresh DB backup pre-deploy.
# - Backs up the installed web release and builds a new one in an isolated staging directory.
# - Drains active workflow runs, stops workers, applies only unapplied migrations (never all-in-one.sql),
#   then activates the new web release and restarts the unchanged workers.
# - Preserves local worker patches and entrypoints; rolls back the exact web release on failure.

TARGET_SHA="${TARGET_SHA:-30f6f8dc52bbea09bcc8cdbdd89eb26c1320d621}"
EXPECTED_MIGRATION_TS="1795000000010"
SOURCE_REPO="${SOURCE_REPO:-/opt/moradi-apps/ideaapp}"

WEB_SERVICE="${WEB_SERVICE:-moradi-ideaapp.service}"
SPEC_WORKER_SERVICE="${SPEC_WORKER_SERVICE:-moradi-ideaapp-spec-worker.service}"
CODE_WORKER_SERVICE="${CODE_WORKER_SERVICE:-moradi-ideaapp-code-worker.service}"

ENV_FILE="${ENV_FILE:-}"
VERIFY_BACKUP_DUMP="${VERIFY_BACKUP_DUMP:-}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/ideaapp}"
PUBLIC_HEALTH_URL="${PUBLIC_HEALTH_URL:-https://ideaapp.anzanagenticai.ir/api/health}"
LOCAL_HEALTH_URL="${LOCAL_HEALTH_URL:-}"
WORKER_DRAIN_TIMEOUT_SEC="${WORKER_DRAIN_TIMEOUT_SEC:-180}"
ALLOW_STOP_ACTIVE_WORKERS="${ALLOW_STOP_ACTIVE_WORKERS:-0}"
HEALTH_WAIT_SEC="${HEALTH_WAIT_SEC:-15}"

TS="$(date -u +%Y%m%dT%H%M%SZ)"
SERVICES=("$WEB_SERVICE" "$SPEC_WORKER_SERVICE" "$CODE_WORKER_SERVICE")

die() { echo "ERROR: $*" >&2; exit 1; }
info() { printf '\n==> %s\n' "$*"; }

[[ $(id -u) -eq 0 ]] || die "Run this script as root."
for bin in git node npm psql pg_dump pg_restore systemctl curl tar sha256sum stat chown; do
  command -v "$bin" >/dev/null 2>&1 || die "Required tool not found: $bin"
done

# ---------------------------------------------------------------------------
# 1) Inspect all three real systemd services
# ---------------------------------------------------------------------------
info "1) Inspecting systemd services"
declare -A SVC_DIR SVC_UID SVC_GID SVC_ENV
UNIQUE_DIRS=()

add_unique_dir() {
  local d="$1" existing
  for existing in "${UNIQUE_DIRS[@]}"; do
    [[ "$existing" == "$d" ]] && return 0
  done
  UNIQUE_DIRS+=("$d")
}

for svc in "${SERVICES[@]}"; do
  systemctl cat "$svc" >/dev/null 2>&1 || die "Systemd unit not found: $svc"
  state="$(systemctl show "$svc" -p ActiveState --value)"
  sub="$(systemctl show "$svc" -p SubState --value)"
  pid="$(systemctl show "$svc" -p MainPID --value)"
  wd="$(systemctl show "$svc" -p WorkingDirectory --value)"
  ef_raw="$(systemctl show "$svc" -p EnvironmentFiles --value)"
  ef_display="$(printf '%s\n' "$ef_raw" | awk 'NF {printf "%s%s", sep, $1; sep=","}')"
  [[ -n "$wd" && -d "$wd" ]] || die "WorkingDirectory for $svc is missing: ${wd:-<empty>}"
  wd="$(cd -- "$wd" && pwd -P)"
  SVC_DIR["$svc"]="$wd"
  SVC_ENV["$svc"]="$ef_raw"
  SVC_UID["$svc"]="$(stat -c '%u' "$wd")"
  SVC_GID["$svc"]="$(stat -c '%g' "$wd")"
  add_unique_dir "$wd"
  echo "  $svc: state=${state}/${sub} pid=${pid} dir=${wd} env=${ef_display:-<none>}"
done

WEB_DIR="${SVC_DIR[$WEB_SERVICE]}"
# Workers contain local, untracked entrypoints and patched source. Keep their
# directories intact; the legacy reservation path was verified against 0015.
DEPLOY_DIRS=("$WEB_DIR")
[[ -d "$SOURCE_REPO/.git" ]] || die "Git source repository is missing: $SOURCE_REPO. Set SOURCE_REPO=/path/to/checkout."
SOURCE_REPO="$(cd -- "$SOURCE_REPO" && pwd -P)"
ORIGIN_URL="$(git -c safe.directory="$SOURCE_REPO" -C "$SOURCE_REPO" remote get-url origin)"
env_has_database_url() {
  node - "$1" <<'NODE'
const fs = require("node:fs");
const { parseEnv } = require("node:util");
try {
  process.exit(parseEnv(fs.readFileSync(process.argv[2], "utf8")).DATABASE_URL ? 0 : 1);
} catch {
  process.exit(1);
}
NODE
}
if [[ -z "$ENV_FILE" ]]; then
  # systemd may return several EnvironmentFiles on separate lines. The last
  # readable file defining DATABASE_URL has the same precedence as systemd.
  while IFS= read -r ef; do
    ef="${ef%% *}"
    ef="${ef#-}"
    [[ -n "$ef" && -r "$ef" ]] || continue
    if env_has_database_url "$ef"; then
      ENV_FILE="$ef"
    fi
  done <<< "${SVC_ENV[$WEB_SERVICE]}"
fi
if [[ -z "$ENV_FILE" ]]; then
  # Next.js and the spec worker may load .env.local directly instead of using
  # an EnvironmentFile. Prefer the web release's copy, then the worker source.
  for ef in "$WEB_DIR/.env.local" "$SOURCE_REPO/.env.local"; do
    [[ -r "$ef" ]] || continue
    if env_has_database_url "$ef"; then
      ENV_FILE="$ef"
      break
    fi
  done
fi
[[ -n "$ENV_FILE" && -r "$ENV_FILE" ]] || die "DATABASE_URL was not found in the web EnvironmentFiles or the web/worker .env.local files. Set ENV_FILE=/path/to/database-env."

echo "  Using ENV_FILE=$ENV_FILE"
echo "  Git source: $SOURCE_REPO (HEAD $(git -c safe.directory="$SOURCE_REPO" -C "$SOURCE_REPO" rev-parse HEAD))"
for d in "${UNIQUE_DIRS[@]}"; do
  if [[ -d "$d/.git" ]]; then
    echo "  Installed HEAD ($d): $(git -c safe.directory="$d" -C "$d" rev-parse HEAD)"
    dirty="$(git -c safe.directory="$d" -C "$d" status --porcelain)"
    if [[ -n "$dirty" ]]; then
      echo "  Local changes in $d (will be preserved in full pre-deploy backup):"
      printf '%s\n' "$dirty" | sed 's/^/    /'
    fi
  else
    echo "  Installed release ($d): no .git; exact directory will be preserved for rollback"
  fi
done

# ---------------------------------------------------------------------------
# 2) Parse ENV_FILE with Node dotenv semantics (no shell evaluation)
# ---------------------------------------------------------------------------
info "2) Validating ENV_FILE format and preparing PG environment (no secrets printed)"
parse_systemd_env() {
  local env_path="$1"
  local parsed
  parsed="$(node - "$env_path" <<'NODE'
const fs = require("node:fs");
const { parseEnv } = require("node:util");
const values = parseEnv(fs.readFileSync(process.argv[2], "utf8"));
const dbUrl = values.DATABASE_URL;
const port = values.PORT || "";
if (!dbUrl) {
  console.error("DATABASE_URL not found in ENV_FILE");
  process.exit(4);
}
const u = new URL(dbUrl);
const out = {
  PGHOST: u.hostname || "127.0.0.1",
  PGPORT: u.port || "5432",
  PGDATABASE: decodeURIComponent(u.pathname.replace(/^\//, "")),
  PGUSER: decodeURIComponent(u.username || ""),
  PGPASSWORD: decodeURIComponent(u.password || ""),
  PGSSLMODE: u.searchParams.get("sslmode") || "",
  IDEAAPP_DETECTED_PORT: port,
};
for (const [k, v] of Object.entries(out)) {
  process.stdout.write(`${k}\t${Buffer.from(v, "utf8").toString("base64")}\n`);
}
NODE
)" || die "Failed to parse $ENV_FILE safely."

  while IFS=$'\t' read -r k b64; do
    [[ -n "$k" ]] || continue
    case "$k" in
      PGHOST|PGPORT|PGDATABASE|PGUSER|PGPASSWORD|PGSSLMODE|IDEAAPP_DETECTED_PORT) ;;
      *) die "Unexpected database setting from parser: $k" ;;
    esac
    val="$(printf '%s' "$b64" | base64 -d)" || die "Could not decode database setting $k."
    if [[ -n "$val" ]]; then
      export "$k=$val"
    else
      unset "$k"
    fi
  done <<< "$parsed"
  export PGCONNECT_TIMEOUT=10
}
parse_systemd_env "$ENV_FILE"

if [[ -z "$LOCAL_HEALTH_URL" ]]; then
  svc_port="$(systemctl show "$WEB_SERVICE" -p Environment --value | tr ' ' '\n' | awk -F= '$1=="PORT"{print $2}' | tail -n 1)"
  port="${svc_port:-${IDEAAPP_DETECTED_PORT:-3100}}"
  LOCAL_HEALTH_URL="http://127.0.0.1:${port}/api/health"
fi
echo "  Local health URL:  $LOCAL_HEALTH_URL"
echo "  Public health URL: $PUBLIC_HEALTH_URL"

psql_prod() { psql -X -v ON_ERROR_STOP=1 "$@"; }

# ---------------------------------------------------------------------------
# 3) Inspect DB ledger, schema, active workflow runs, and disk space
# ---------------------------------------------------------------------------
info "3) Checking DB migrations, schema, active workflow runs, and free space"
psql_prod <<'SQL'
SELECT id, left(hash, 12) AS hash_prefix, created_at
FROM drizzle.__drizzle_migrations
ORDER BY created_at;

SELECT column_name, data_type, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'usage_reservations' AND column_name = 'quota_exempt';

SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname IN ('reserve_ai_usage_exempt', 'reserve_ai_money');

SELECT id, status, attempts, left(coalesce(error, ''), 120) AS error_preview, updated_at
FROM workflow_runs
WHERE status IN ('queued', 'running', 'paused', 'failed')
ORDER BY updated_at DESC
LIMIT 20;
SQL

db_bytes="$(psql_prod -Atqc "SELECT pg_database_size(current_database())")"
[[ "$db_bytes" =~ ^[0-9]+$ ]] || die "Could not determine database size."
mkdir -p "$BACKUP_DIR"
free_backup_bytes="$(df -B1 --output=avail "$BACKUP_DIR" | tail -n 1 | tr -d ' ')"
free_web_bytes="$(df -B1 --output=avail "$WEB_DIR" | tail -n 1 | tr -d ' ')"
echo "  DB size: ${db_bytes}B | Free($BACKUP_DIR): ${free_backup_bytes}B | Free($WEB_DIR): ${free_web_bytes}B"
(( free_backup_bytes >= db_bytes * 2 + 536870912 )) || die "Insufficient free space in $BACKUP_DIR for DB + code backups."
(( free_web_bytes >= 1073741824 )) || die "Insufficient free space on $WEB_DIR filesystem for staging build (<1 GiB)."

# ---------------------------------------------------------------------------
# 4) Build TARGET_SHA in isolated staging directories (live dirs untouched!)
# ---------------------------------------------------------------------------
info "4) Building $TARGET_SHA in isolated staging directories (live services untouched)"
declare -A STAGE_DIR PREDEPLOY_DIR CODE_ARCHIVE
STAGE_CREATED=()
ROLLBACK_ARMED=0
FRESH_BACKUP_DUMP=""

on_exit() {
  local rc=$?
  trap - EXIT
  if [[ "$rc" -eq 0 ]]; then
    return 0
  fi
  if [[ "$ROLLBACK_ARMED" -eq 1 ]]; then
    echo "!!! Deployment failed (exit=$rc). Rolling back to exact pre-deploy snapshot..." >&2
    systemctl stop "$SPEC_WORKER_SERVICE" "$CODE_WORKER_SERVICE" >/dev/null 2>&1 || true
    local d failed restore_failed=0
    # A failed second mv leaves the live path absent. Inspect every original
    # directory, including the one whose swap did not finish.
    for d in "${DEPLOY_DIRS[@]}"; do
      failed="${d}.failed-${TS}"
      [[ -d "${PREDEPLOY_DIR[$d]}" ]] || continue
      if [[ -e "$d" ]]; then
        if ! mv -- "$d" "$failed"; then
          echo "!!! Could not move failed release away from $d" >&2
          restore_failed=1
          continue
        fi
      fi
      if mv -- "${PREDEPLOY_DIR[$d]}" "$d"; then
        echo "  Restored live directory: $d (failed build moved to $failed)" >&2
      else
        echo "!!! Could not restore original release to $d; it remains at ${PREDEPLOY_DIR[$d]}" >&2
        restore_failed=1
      fi
    done
    if [[ "$restore_failed" -eq 0 && -d "$WEB_DIR" ]]; then
      systemctl restart "$WEB_SERVICE" >/dev/null 2>&1 || restore_failed=1
    fi
    if [[ "$restore_failed" -eq 0 ]]; then
      systemctl start "$SPEC_WORKER_SERVICE" "$CODE_WORKER_SERVICE" >/dev/null 2>&1 || restore_failed=1
    fi
    if [[ "$restore_failed" -eq 0 ]]; then
      echo "!!! Web release restored; unchanged workers restarted." >&2
    else
      echo "!!! Automatic rollback incomplete. Inspect the live and .predeploy paths before restarting services." >&2
    fi
    echo "!!! Fresh DB backup: ${FRESH_BACKUP_DUMP:-<none>}" >&2
  fi
  local s
  for s in "${STAGE_CREATED[@]}"; do
    [[ -d "$s" ]] && rm -rf "$s" || true
  done
  exit "$rc"
}
trap on_exit EXIT

verify_next_build_artifacts() {
  local root="$1"
  local rel path build_id standalone_build_id
  local required_files=(
    ".next/BUILD_ID"
    ".next/standalone/server.js"
    ".next/standalone/.next/BUILD_ID"
    ".next/server/app/api/health/route.js"
    ".next/standalone/.next/server/app/api/health/route.js"
  )
  for rel in "${required_files[@]}"; do
    path="${root}/${rel}"
    [[ -f "$path" && -s "$path" ]] || die "Staged Next.js build is incomplete: missing or empty ${rel} in ${root}"
  done
  [[ -d "${root}/.next/standalone/.next/static" ]] || die "Staged Next.js build is incomplete: missing .next/standalone/.next/static in ${root}"
  build_id="$(tr -d '[:space:]' < "${root}/.next/BUILD_ID")"
  [[ -n "$build_id" ]] || die "Staged Next.js build has whitespace-only .next/BUILD_ID in ${root}"
  standalone_build_id="$(tr -d '[:space:]' < "${root}/.next/standalone/.next/BUILD_ID")"
  [[ "$standalone_build_id" == "$build_id" ]] \
    || die "Staged Next.js build has mismatched BUILD_ID (${standalone_build_id:-<empty>} != ${build_id}) in ${root}"
  echo "  Verified staged Next.js build artifacts (BUILD_ID=${build_id}, standalone server.js, /api/health route)"
}

for d in "${DEPLOY_DIRS[@]}"; do
  stage="${d}.stage-${TS}"
  [[ ! -e "$stage" ]] || die "Staging path already exists: $stage"
  STAGE_DIR["$d"]="$stage"
  pre="${d}.predeploy-${TS}"
  [[ ! -e "$pre" ]] || die "Pre-deploy path already exists: $pre"
  PREDEPLOY_DIR["$d"]="$pre"
  STAGE_CREATED+=("$stage")

  echo "  Cloning pinned release into $stage (reference: $SOURCE_REPO)"
  git clone --no-checkout --reference-if-able "$SOURCE_REPO" --dissociate "$ORIGIN_URL" "$stage"
  [[ ! -s "$stage/.git/objects/info/alternates" ]] || die "Staged git clone still depends on the live repository: $stage"
  git -C "$stage" fetch --prune origin
  git -C "$stage" cat-file -e "${TARGET_SHA}^{commit}" || die "Commit $TARGET_SHA not found in origin."
  git -C "$stage" checkout --detach "$TARGET_SHA"

  echo "  Installing dependencies in $stage"
  (cd "$stage" && npm ci)
  if [[ "$d" == "$WEB_DIR" ]]; then
    echo "  Building Next.js self-hosted bundle in $stage"
    # Detach stdin so Next.js 16.4+ never opens its interactive agentUpgrade TTY prompt
    # during unattended deployment builds (which can SIGTERM the build child and exit 0).
    (cd "$stage" && npm run build:selfhost </dev/null)
    verify_next_build_artifacts "$stage"
  fi
done

WEB_STAGE="${STAGE_DIR[$WEB_DIR]}"
[[ -x "$WEB_STAGE/deploy/patches/verify-legacy-quota-reconcile.sh" || -f "$WEB_STAGE/deploy/patches/verify-legacy-quota-reconcile.sh" ]] \
  || die "verify-legacy-quota-reconcile.sh missing in staged commit $TARGET_SHA"

# ---------------------------------------------------------------------------
# 5) Test migration on disposable DB copy (using existing backup if provided)
#    AND take a FRESH pre-deploy DB backup + live source/.next backup
# ---------------------------------------------------------------------------
info "5) Taking fresh pre-deploy DB backup & running disposable migration probe"
FRESH_BACKUP_DUMP="$BACKUP_DIR/idea2app-predeploy-${TS}.dump"
pg_dump --format=custom --no-owner --no-acl --file="$FRESH_BACKUP_DUMP"
pg_restore --list "$FRESH_BACKUP_DUMP" >/dev/null || die "Fresh DB backup verification failed: $FRESH_BACKUP_DUMP"
echo "  Fresh pre-deploy DB backup verified: $FRESH_BACKUP_DUMP"

if [[ -n "$VERIFY_BACKUP_DUMP" ]]; then
  [[ "$VERIFY_BACKUP_DUMP" == /* && -s "$VERIFY_BACKUP_DUMP" ]] || die "VERIFY_BACKUP_DUMP must be an absolute readable file: $VERIFY_BACKUP_DUMP"
  pg_restore --list "$VERIFY_BACKUP_DUMP" >/dev/null || die "VERIFY_BACKUP_DUMP is invalid: $VERIFY_BACKUP_DUMP"
  PROBE_DUMP="$VERIFY_BACKUP_DUMP"
  echo "  Using existing backup (read-only) for disposable migration probe: $PROBE_DUMP"
else
  PROBE_DUMP="$FRESH_BACKUP_DUMP"
  echo "  Using fresh backup for disposable migration probe: $PROBE_DUMP"
fi

# Scrub exported app PG* credentials so verify-legacy-quota-reconcile.sh's
# `runuser -u postgres` commands connect as local superuser postgres over the
# Unix socket rather than as the non-superuser app role.
env \
  -u PGHOST -u PGHOSTADDR -u PGPORT -u PGDATABASE -u PGUSER \
  -u PGPASSWORD -u PGPASSFILE -u PGSERVICE -u PGSERVICEFILE \
  -u PGSSLMODE -u PGCONNECT_TIMEOUT -u PGOPTIONS \
  bash "$WEB_STAGE/deploy/patches/verify-legacy-quota-reconcile.sh" "$PROBE_DUMP"

info "6) Archiving live installed source + .next before cutover"
for d in "${DEPLOY_DIRS[@]}"; do
  slug="$(printf '%s' "$d" | tr '/ ' '__' | sed 's/^_*//')"
  arch="$BACKUP_DIR/code-${slug}-${TS}.tar.gz"
  tar -czf "$arch" --exclude='./node_modules' --exclude='./.git' --exclude='./.next-recovery-old-*' -C "$d" .
  tar -tzf "$arch" >/dev/null || die "Code backup archive verification failed: $arch"
  CODE_ARCHIVE["$d"]="$arch"
  echo "  Live source + .next archived: $arch"
done

# ---------------------------------------------------------------------------
# 7) Drain active workflow runs, stop workers, run migration, atomic cutover
# ---------------------------------------------------------------------------
info "7) Waiting for active workflow runs to finish before stopping workers"
deadline=$(( $(date +%s) + WORKER_DRAIN_TIMEOUT_SEC ))
while true; do
  active_runs="$(psql_prod -Atqc "SELECT count(*) FROM workflow_runs WHERE status = 'running'")"
  if [[ "$active_runs" == "0" ]]; then
    echo "  No active running workflow runs."
    break
  fi
  if (( $(date +%s) >= deadline )); then
    if [[ "$ALLOW_STOP_ACTIVE_WORKERS" == "1" ]]; then
      echo "  WARN: $active_runs run(s) still active after ${WORKER_DRAIN_TIMEOUT_SEC}s; proceeding because ALLOW_STOP_ACTIVE_WORKERS=1"
      break
    fi
    die "$active_runs workflow run(s) still running after ${WORKER_DRAIN_TIMEOUT_SEC}s. Re-run when idle or set ALLOW_STOP_ACTIVE_WORKERS=1."
  fi
  echo "  Waiting for $active_runs active run(s)..."
  sleep 5
done

ROLLBACK_ARMED=1

info "8) Stopping workers, applying unapplied migrations, and activating staged release"
systemctl stop "$SPEC_WORKER_SERVICE" "$CODE_WORKER_SERVICE"

# Apply ONLY unapplied migrations using the real service ENV_FILE (never drizzle/all-in-one.sql)
(cd "$WEB_STAGE" && node --env-file="$ENV_FILE" --import tsx scripts/migrate.ts)

# Atomic directory swap preserving runtime .data and any local .env* files + original ownership
for d in "${DEPLOY_DIRS[@]}"; do
  stage="${STAGE_DIR[$d]}"
  pre="${PREDEPLOY_DIR[$d]}"
  uid="$(stat -c '%u' "$d")"
  gid="$(stat -c '%g' "$d")"

  if [[ -d "$d/.data" ]]; then
    rm -rf "$stage/.data"
    cp -a "$d/.data" "$stage/.data"
  fi
  for envf in "$d"/.env*; do
    [[ -f "$envf" && "$(basename "$envf")" != ".env.example" ]] && cp -a "$envf" "$stage/"
  done
  chown -R "${uid}:${gid}" "$stage"

  mv "$d" "$pre"
  mv "$stage" "$d"
  git -c safe.directory="$d" -C "$d" cat-file -e "${TARGET_SHA}^{commit}" || die "Activated repository cannot read its own commit: $d"
  echo "  Activated $d -> $TARGET_SHA (previous live snapshot at $pre)"
done

systemctl restart "$WEB_SERVICE"
systemctl start "$SPEC_WORKER_SERVICE" "$CODE_WORKER_SERVICE"

# ---------------------------------------------------------------------------
# 9) Post-deploy verification (services, local + public health, DB & quotas)
# ---------------------------------------------------------------------------
info "9) Verifying all 3 services, local + public /api/health, migration ledger, and quotas"
for svc in "${SERVICES[@]}"; do
  status="$(systemctl is-active "$svc")"
  echo "  $svc: $status"
  [[ "$status" == "active" ]] || die "Service is not active: $svc ($status)"
done

check_health() {
  local label="$1" url="$2" body=""
  local end=$(( $(date +%s) + HEALTH_WAIT_SEC ))
  while true; do
    if body="$(curl -fsS --max-time 10 "$url" 2>/dev/null)"; then
      if node -e 'const h=JSON.parse(process.argv[1]); if(!h.ok||!h.checks?.database||!h.checks?.schema) process.exit(1);' "$body"; then
        echo "  $label OK: $body"
        return 0
      fi
    fi
    (( $(date +%s) >= end )) && die "$label health check failed at $url (last=${body:-<empty>})"
    sleep 2
  done
}
check_health "Local Web" "$LOCAL_HEALTH_URL"
check_health "Public Web" "$PUBLIC_HEALTH_URL"

# Rolled-back DB verification accounting for EXISTING production spend
psql_prod <<'SQL'
BEGIN;
DO $post_verify$
DECLARE
  mig_count integer;
  unpriced_count integer;
  base_day bigint;
  base_month bigint;
  dev_id uuid;
  reg_id uuid;
  dev_res uuid := gen_random_uuid();
  reg_res_ok uuid := gen_random_uuid();
  reg_res_over uuid := gen_random_uuid();
  ok boolean;
  dev_exempt boolean;
  dev_cost bigint;
  limits_json jsonb;
BEGIN
  SELECT count(*) INTO mig_count
  FROM drizzle.__drizzle_migrations WHERE created_at = 1795000000010;
  IF mig_count <> 1 THEN
    RAISE EXCEPTION 'Migration 1795000000010 not recorded (count=%)', mig_count;
  END IF;

  SELECT id INTO dev_id FROM users WHERE lower(email) = 'moradisadegh1991@gmail.com' LIMIT 1;
  IF dev_id IS NULL THEN
    INSERT INTO users(email) VALUES ('moradisadegh1991@gmail.com') RETURNING id INTO dev_id;
  END IF;

  -- Measure existing non-exempt platform spend so we never assume shared caps start at 0
  SELECT coalesce(sum(reserved_toman), 0) INTO base_day
  FROM usage_reservations
  WHERE used_platform_key AND NOT quota_exempt AND state <> 'released'
    AND reserved_toman IS NOT NULL AND created_at >= now() - interval '1 day';

  SELECT coalesce(sum(reserved_toman), 0) INTO base_month
  FROM usage_reservations
  WHERE used_platform_key AND NOT quota_exempt AND state <> 'released'
    AND reserved_toman IS NOT NULL AND created_at >= now() - interval '30 days';

  -- Check for non-exempt unpriced rows in the last 30 days
  SELECT count(*) INTO unpriced_count
  FROM usage_records u
  WHERE u.used_platform_key AND u.created_at >= now() - interval '30 days'
    AND NOT EXISTS (SELECT 1 FROM usage_reservations x WHERE x.id = u.reservation_id AND x.quota_exempt)
    AND (u.estimated_cost_toman IS NULL OR u.reservation_id IS NULL
         OR NOT EXISTS (SELECT 1 FROM usage_reservations x WHERE x.id = u.reservation_id AND x.reserved_toman IS NOT NULL));

  -- 1) Developer exempt reservation + real cost recording in usage_records
  SELECT reserve_ai_usage_exempt(dev_res, dev_id, NULL, NULL, 10000, true, 500000) INTO ok;
  IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'Developer exempt reservation failed'; END IF;
  SELECT quota_exempt INTO dev_exempt FROM usage_reservations WHERE id = dev_res;
  IF dev_exempt IS DISTINCT FROM true THEN RAISE EXCEPTION 'Developer reservation not marked quota_exempt'; END IF;

  UPDATE usage_reservations SET state = 'settled', reserved_toman = 12345 WHERE id = dev_res;
  INSERT INTO usage_records(user_id, provider, model, purpose, input_tokens, output_tokens, used_platform_key, reservation_id, estimated_cost_toman)
  VALUES (dev_id, 'arvan', 'Gemini-2.5-Pro', 'post-deploy-probe', 1000, 500, true, dev_res, 12345);
  SELECT estimated_cost_toman INTO dev_cost FROM usage_records WHERE reservation_id = dev_res;
  IF dev_cost IS DISTINCT FROM 12345 THEN RAISE EXCEPTION 'Developer cost not recorded in usage_records'; END IF;

  -- 2) Regular user cap test relative to existing production spend
  INSERT INTO users(email) VALUES ('quota-probe-' || replace(gen_random_uuid()::text, '-', '') || '@example.invalid')
  RETURNING id INTO reg_id;

  limits_json := jsonb_build_object(
    'platform_day', base_day + 100,
    'platform_month', base_month + 1000,
    'user_day', 100,
    'user_month', 1000,
    'project_day', 100,
    'project_month', 1000,
    'run', 100
  );

  IF unpriced_count > 0 THEN
    RAISE NOTICE 'Found % non-exempt unpriced usage_records in last 30d; reserve_ai_money intentionally fails closed until priced.', unpriced_count;
  ELSE
    SELECT reserve_ai_money(reg_res_ok, reg_id, NULL, NULL, 500, 100000, 500000, 50, limits_json) INTO ok;
    IF ok IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Regular user blocked despite headroom above base_day=% base_month=%', base_day, base_month;
    END IF;
    SELECT reserve_ai_money(reg_res_over, reg_id, NULL, NULL, 500, 100000, 500000, 60, limits_json) INTO ok;
    IF ok IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'Regular user exceeded quota cap without rejection';
    END IF;
  END IF;
END;
$post_verify$;
ROLLBACK;
SQL

ROLLBACK_ARMED=0
info "Deployment completed and verified"
for d in "${DEPLOY_DIRS[@]}"; do
  echo "  Active dir: $d -> $(git -c safe.directory="$d" -C "$d" rev-parse HEAD) (pre-deploy snapshot: ${PREDEPLOY_DIR[$d]}, archive: ${CODE_ARCHIVE[$d]})"
done
echo "  Fresh DB backup: $FRESH_BACKUP_DUMP"
echo "  Resumable/recent workflow runs:"
psql_prod -c "SELECT id, status, attempts, left(coalesce(error, ''), 120) AS error_preview, updated_at FROM workflow_runs WHERE status IN ('paused', 'failed', 'queued', 'running') ORDER BY updated_at DESC LIMIT 10;"

