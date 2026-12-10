#!/usr/bin/env bash
# Deploy one tested main commit on the live VPS with independent web and Worker symlinks.
set -Eeuo pipefail
umask 077

root=/opt/ideaapp-live
web=ideaapp-live-web.service
worker=ideaapp-live-worker.service
repo=https://github.com/moradisadegh1991-lab/ai-app-builder.git
sha=${1:-}

die() { printf '%s\n' "$*" >&2; exit 1; }
[[ $(id -u) == 0 && "$sha" =~ ^[0-9a-f]{40}$ ]] || die 'Run as root with the tested GitHub merge SHA.'
[[ -L "$root/current" && -L "$root/worker-current" ]] || die 'Expected both live release symlinks.'
exec 9>"$root/.deploy.lock"
flock -n 9 || die 'Another deployment is in progress.'
[[ $(systemctl show "$web" -p WorkingDirectory --value) == "$root/current/.next/standalone" ]] ||
  die 'Unexpected web directory.'
[[ $(systemctl show "$worker" -p WorkingDirectory --value) == "$root/worker-current" ]] ||
  die 'Unexpected Worker directory.'
for unit in "$web" "$worker"; do systemctl is-active --quiet "$unit" || die "$unit is inactive."; done

old_web=$(readlink -f "$root/current")
old_worker=$(readlink -f "$root/worker-current")
new="$root/${sha:0:12}"
[[ -d "$old_web" && -d "$old_worker" && ! -e "$new" ]] || die "Unexpected release paths or existing destination: $new"
worker_command=$(systemctl show "$worker" -p ExecStart --value)
[[ "$worker_command" == *scripts/agent-worker.ts* && "$worker_command" != *"$old_worker"* &&
   "$worker_command" != *--lane=* ]] || die 'Inspect the existing Worker command before updating its release.'
unset worker_command

pg() { runuser -u postgres -- psql -X -v ON_ERROR_STOP=1 -Atq -d ideaapp_live "$@"; }
idle() { [[ $(pg -c "select count(*) from workflow_runs where status in ('queued','running')") == 0 ]]; }
idle || die 'The workflow queue is busy.'
stage=$(mktemp -d "$root/.release-stage.XXXXXX")
git clone --branch main --single-branch "$repo" "$stage"
git -C "$stage" merge-base --is-ancestor "$sha" origin/main
git -C "$stage" checkout --detach "$sha"
baseline=$(node -e 'const fs=require("node:fs"); process.stdout.write(JSON.parse(fs.readFileSync(process.argv[1])).entries.at(-1).tag)' "$stage/drizzle/meta/_journal.json")
[[ "$baseline" =~ ^[0-9]{4}_[a-z0-9_]+$ ]] || die 'Unexpected migration tag.'
hash=$(sha256sum "$stage/drizzle/$baseline.sql" | cut -d ' ' -f1)
baseline_applied() {
  [[ $(pg -c "select count(*) from drizzle.__drizzle_migrations where hash='$hash'") == 1 ]]
}
finance_migration=0
if [[ "$baseline" == 0020_finance_center && "${IDEAAPP_APPLY_FINANCE_MIGRATION:-0}" == 1 ]]; then
  finance_migration=1
  before_hash=$(sha256sum "$stage/drizzle/0019_public_showcase.sql" | cut -d ' ' -f1)
  [[ $(pg -c "select count(*) from drizzle.__drizzle_migrations where created_at=1795000000050 and hash='$before_hash'") == 1 ]] ||
    die 'Required pre-finance baseline 0019_public_showcase is missing or differs.'
elif ! baseline_applied; then
  die "Required baseline $baseline is missing or differs. No database changes were made."
fi
(cd "$stage" && npm ci && npm run build:selfhost </dev/null)
test -s "$stage/.next/standalone/server.js"
cmp -s "$stage/.next/BUILD_ID" "$stage/.next/standalone/.next/BUILD_ID"
if (( finance_migration )); then
  idle || die 'The workflow queue became busy during the build.'
  if ! baseline_applied; then
    backup_dir=/var/backups/ideaapp-live
    mkdir -p -- "$backup_dir"
    backup=$(mktemp "$backup_dir/ideaapp-live-pre-finance.XXXXXX.dump")
    runuser -u postgres -- pg_dump --format=custom --dbname=ideaapp_live >"$backup"
    test -s "$backup"
    pg_restore --list "$backup" >/dev/null
    printf 'Verified pre-finance database backup: %s\n' "$backup"
  fi
  source "$stage/deploy/patches/migrate-ideaapp-live-finance.sh"
  apply_live_finance_migration "$stage" "$before_hash" "$hash"
  baseline_applied || die 'The finance migration ledger could not be verified.'
fi
chown -R root:ideaappsvc "$stage"
chmod -R u=rwX,g=rX,o= "$stage"
mv -T -- "$stage" "$new"

switch_link() {
  local link="$1" target="$2" temp="$1.deploy-$$-$RANDOM"
  ln -s -- "$target" "$temp" && mv -Tf -- "$temp" "$link"
}

worker_stopped=0
cutover=0
rollback() {
  trap - ERR INT TERM
  if (( cutover )); then
    systemctl stop "$web" "$worker" || true
    switch_link "$root/current" "$old_web" &&
      switch_link "$root/worker-current" "$old_worker" ||
      die "Manual rollback required: web=$old_web worker=$old_worker"
  fi
  systemctl start "$web" || true
  if (( worker_stopped )); then systemctl start "$worker" || true; fi
  die "Deployment failed. Previous releases: web=$old_web worker=$old_worker"
}
trap rollback ERR INT TERM

systemctl stop "$web"
idle
worker_stopped=1
systemctl stop "$worker"
idle
for item in .env.local .data; do
  if [[ -e "$old_web/.next/standalone/$item" ]]; then
    test ! -e "$new/.next/standalone/$item"
    cp -a -- "$old_web/.next/standalone/$item" "$new/.next/standalone/$item"
  fi
  if [[ -e "$old_worker/$item" ]]; then
    test ! -e "$new/$item"
    cp -a -- "$old_worker/$item" "$new/$item"
  fi
done
cutover=1
switch_link "$root/current" "$new"
switch_link "$root/worker-current" "$new"
systemctl start "$web"

healthy=0
for attempt in {1..20}; do
  if curl -fsS --max-time 3 http://127.0.0.1:3100/api/health 2>/dev/null |
    node -e 'try { if (JSON.parse(require("node:fs").readFileSync(0)).ok !== true) process.exit(1) } catch { process.exit(1) }'; then
    healthy=1
    break
  fi
  sleep 1
done
[[ "$healthy" == 1 ]]
curl -fsS --max-time 10 -o /dev/null http://127.0.0.1:3100/showcase
curl -fsS --max-time 10 -o /dev/null http://127.0.0.1:3100/api/showcase/preview/toman-shop
systemctl start "$worker"
sleep 6
systemctl is-active --quiet "$worker"
[[ $(systemctl show "$worker" -p NRestarts --value) == 0 ]]
trap - ERR INT TERM
printf 'Deployment complete: %s\nPrevious web: %s\nPrevious Worker: %s\n' "$new" "$old_web" "$old_worker"
