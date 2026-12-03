#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

# Backport only the Arvan 424 fallback and Kimi cost alias to the legacy worker
# source. The web release and the locally modified worker entrypoints stay intact.
APP_DIR="${APP_DIR:-/opt/moradi-apps/ideaapp}"
SPEC_SERVICE="${SPEC_SERVICE:-moradi-ideaapp-spec-worker.service}"
CODE_SERVICE="${CODE_SERVICE:-moradi-ideaapp-code-worker.service}"
PATCH_FILE="${PATCH_FILE:-$(dirname "${BASH_SOURCE[0]}")/legacy-worker-arvan-424.patch}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/moradi-ideaapp}"
EXPECTED_HEAD="848fc2a9a0078f542bd7db6ba4a4b2c1a45b8747"
EXPECTED_PATCH_SHA256="74e3d85b7a10ceb84d276a5f021fbf89632077ce812ab46d8dc3a2096b166072"
FILES=(src/lib/ai/arvan-reference.ts src/lib/ai/providers.ts src/lib/ai/index.ts)

die() { echo "ERROR: $*" >&2; exit 1; }
[[ $(id -u) -eq 0 ]] || die "Run as root."
for tool in git sha256sum runuser psql systemctl npm curl cp chown chmod; do
  command -v "$tool" >/dev/null || die "Missing command: $tool"
done
[[ -f "$PATCH_FILE" ]] || die "Patch file missing: $PATCH_FILE"
printf '%s  %s\n' "$EXPECTED_PATCH_SHA256" "$PATCH_FILE" | sha256sum -c -
[[ -d "$APP_DIR/.git" && ! -L "$APP_DIR" ]] || die "Worker checkout missing or a symlink: $APP_DIR"
[[ $(git -c safe.directory="$APP_DIR" -C "$APP_DIR" rev-parse HEAD) == "$EXPECTED_HEAD" ]] \
  || die "Worker checkout HEAD changed; review the patch against the new version."
for file in "${FILES[@]}"; do
  [[ -f "$APP_DIR/$file" && ! -L "$APP_DIR/$file" ]] || die "Unexpected worker source: $file"
  [[ -z $(git -c safe.directory="$APP_DIR" -C "$APP_DIR" status --porcelain -- "$file") ]] \
    || die "Worker source has local edits; preserve them before patching: $file"
done
git -c safe.directory="$APP_DIR" -C "$APP_DIR" apply --check "$PATCH_FILE" \
  || die "Patch does not apply cleanly to the installed worker source."

running="$(runuser -u postgres -- psql -X -Atqc "select count(*) from workflow_runs where status='running'" -d idea2app)"
[[ "$running" == 0 ]] || die "$running workflow run(s) are active; retry when idle."
systemctl is-active --quiet "$SPEC_SERVICE" || die "$SPEC_SERVICE is not active."
systemctl is-active --quiet "$CODE_SERVICE" || die "$CODE_SERVICE is not active."

backup="$BACKUP_DIR/worker-ai-before-424-$(date -u +%Y%m%dT%H%M%SZ)"
[[ ! -e "$backup" ]] || die "Backup path already exists: $backup"
mkdir -p "$backup"
for file in "${FILES[@]}"; do
  mkdir -p "$backup/$(dirname "$file")"
  cp -a "$APP_DIR/$file" "$backup/$file"
done

armed=1
on_exit() {
  local rc=$?
  trap - EXIT
  if (( rc != 0 && armed == 1 )); then
    echo "Worker patch failed; restoring the three original source files." >&2
    for file in "${FILES[@]}"; do cp -a "$backup/$file" "$APP_DIR/$file"; done
    systemctl restart "$SPEC_SERVICE" "$CODE_SERVICE" || true
    echo "Original files saved at: $backup" >&2
  fi
  exit "$rc"
}
trap on_exit EXIT

systemctl stop "$SPEC_SERVICE" "$CODE_SERVICE"
git -c safe.directory="$APP_DIR" -C "$APP_DIR" apply "$PATCH_FILE"
for file in "${FILES[@]}"; do
  chown --reference="$backup/$file" "$APP_DIR/$file"
  chmod --reference="$backup/$file" "$APP_DIR/$file"
done
for service in "$SPEC_SERVICE" "$CODE_SERVICE"; do
  service_user="$(systemctl show "$service" -p User --value)"
  if [[ -n "$service_user" ]]; then
    for file in "${FILES[@]}"; do
      runuser -u "$service_user" -- test -r "$APP_DIR/$file" \
        || die "$service cannot read $file after patching."
    done
  fi
done
(cd "$APP_DIR" && npm run typecheck)
git -c safe.directory="$APP_DIR" -C "$APP_DIR" diff --check -- "${FILES[@]}"
systemctl start "$SPEC_SERVICE" "$CODE_SERVICE"
sleep 2
systemctl is-active --quiet "$SPEC_SERVICE" || die "$SPEC_SERVICE did not start."
systemctl is-active --quiet "$CODE_SERVICE" || die "$CODE_SERVICE did not start."
curl -fsS --max-time 10 http://127.0.0.1:3100/api/health >/dev/null \
  || die "Local web health check failed."

armed=0
echo "Legacy workers patched and active; local web is healthy. Backup: $backup"
echo "Resume only one failed workflow from its checkpoint and verify its model and cost."
