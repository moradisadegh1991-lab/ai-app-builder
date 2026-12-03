#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

# Backport PR #56 (sanitized Arvan 502/503/504 errors, 402 pre-inference release,
# and non-sensitive retained-reservation audit logging), plus the independent
# truncation retry counter already used on main, to the legacy 848fc2a
# worker checkout. Works both when legacy-worker-arvan-424.patch is already
# applied (production state) and on a clean 848fc2a checkout (staging state).
# Never modifies usage_reservations or resumes any workflow.
APP_DIR="${APP_DIR:-/opt/moradi-apps/ideaapp}"
SPEC_SERVICE="${SPEC_SERVICE:-moradi-ideaapp-spec-worker.service}"
CODE_SERVICE="${CODE_SERVICE:-moradi-ideaapp-code-worker.service}"
PATCH_DIR="$(dirname "${BASH_SOURCE[0]}")"
PATCH_424_FILE="${PATCH_424_FILE:-$PATCH_DIR/legacy-worker-arvan-424.patch}"
PATCH_502_FILE="${PATCH_502_FILE:-$PATCH_DIR/legacy-worker-arvan-502-audit.patch}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/moradi-ideaapp}"
EXPECTED_HEAD="848fc2a9a0078f542bd7db6ba4a4b2c1a45b8747"
EXPECTED_PATCH_424_SHA256="74e3d85b7a10ceb84d276a5f021fbf89632077ce812ab46d8dc3a2096b166072"
EXPECTED_PATCH_502_SHA256="3fa0fa3e8e5a661895e4924dde37009f3b7ea743a66fcc0cf8ea969cb9ebc461"
FILES=(src/lib/ai/arvan-reference.ts src/lib/ai/providers.ts src/lib/ai/index.ts)

die() { echo "ERROR: $*" >&2; exit 1; }
[[ $(id -u) -eq 0 ]] || die "Run as root."
for tool in git sha256sum runuser psql systemctl npm curl cp chown chmod mktemp; do
  command -v "$tool" >/dev/null || die "Missing command: $tool"
done
[[ -f "$PATCH_424_FILE" ]] || die "424 patch file missing: $PATCH_424_FILE"
[[ -f "$PATCH_502_FILE" ]] || die "502-audit patch file missing: $PATCH_502_FILE"
printf '%s  %s\n' "$EXPECTED_PATCH_424_SHA256" "$PATCH_424_FILE" | sha256sum -c -
printf '%s  %s\n' "$EXPECTED_PATCH_502_SHA256" "$PATCH_502_FILE" | sha256sum -c -
[[ -d "$APP_DIR/.git" && ! -L "$APP_DIR" ]] || die "Worker checkout missing or a symlink: $APP_DIR"
[[ $(git -c safe.directory="$APP_DIR" -C "$APP_DIR" rev-parse HEAD) == "$EXPECTED_HEAD" ]] \
  || die "Worker checkout HEAD changed; review the patch against the new version."
for file in "${FILES[@]}"; do
  [[ -f "$APP_DIR/$file" && ! -L "$APP_DIR/$file" ]] || die "Unexpected worker source: $file"
done

apply_424=0
if git -c safe.directory="$APP_DIR" -C "$APP_DIR" apply --reverse --check "$PATCH_502_FILE" 2>/dev/null; then
  die "PR #56 backport patch is already applied to $APP_DIR."
elif git -c safe.directory="$APP_DIR" -C "$APP_DIR" apply --check "$PATCH_502_FILE" 2>/dev/null; then
  git -c safe.directory="$APP_DIR" -C "$APP_DIR" apply --reverse --check "$PATCH_424_FILE" 2>/dev/null \
    || die "Worker source does not match expected legacy-worker-arvan-424.patch base."
  apply_424=0
else
  for file in "${FILES[@]}"; do
    [[ -z $(git -c safe.directory="$APP_DIR" -C "$APP_DIR" status --porcelain -- "$file") ]] \
      || die "Worker source has unexpected local edits; preserve them before patching: $file"
  done
  git -c safe.directory="$APP_DIR" -C "$APP_DIR" apply --check "$PATCH_424_FILE" \
    || die "Base 424 patch does not apply cleanly to the installed worker source."
  apply_424=1
fi

running="$(runuser -u postgres -- psql -X -Atqc "select count(*) from workflow_runs where status='running'" -d idea2app)"
[[ "$running" == 0 ]] || die "$running workflow run(s) are active; retry when idle."
systemctl is-active --quiet "$SPEC_SERVICE" || die "$SPEC_SERVICE is not active."
systemctl is-active --quiet "$CODE_SERVICE" || die "$CODE_SERVICE is not active."

mkdir -p "$BACKUP_DIR"
backup="$(mktemp -d "$BACKUP_DIR/worker-ai-before-502-audit-$(date -u +%Y%m%dT%H%M%SZ).XXXXXX")"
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
if (( apply_424 == 1 )); then
  git -c safe.directory="$APP_DIR" -C "$APP_DIR" apply "$PATCH_424_FILE"
fi
git -c safe.directory="$APP_DIR" -C "$APP_DIR" apply "$PATCH_502_FILE"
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
echo "Legacy workers patched with PR #56 backport and active; local web is healthy. Backup: $backup"
echo "Do NOT modify held reservations or re-run workflows until Arvan invoice reconciliation is complete."
