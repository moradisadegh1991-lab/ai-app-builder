#!/usr/bin/env bash
set -Eeuo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
fixture="$(mktemp -d /tmp/legacy-worker-424.XXXXXX)"
trap 'rm -rf "$fixture"' EXIT
git clone --quiet --shared "$repo" "$fixture/app"
git -C "$fixture/app" checkout --quiet --detach 848fc2a9a0078f542bd7db6ba4a4b2c1a45b8747
mkdir -p "$fixture/mock" "$fixture/backups"

cat > "$fixture/mock/id" <<'SH'
#!/usr/bin/env bash
[[ "$1" == -u ]] && { echo 0; exit; }
exec /usr/bin/id "$@"
SH
cat > "$fixture/mock/runuser" <<'SH'
#!/usr/bin/env bash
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
[[ "${FAIL_TYPECHECK:-0}" != 1 ]]
SH
cat > "$fixture/mock/curl" <<'SH'
#!/usr/bin/env bash
exit 0
SH
chmod +x "$fixture/mock/"*

export PATH="$fixture/mock:$PATH" SERVICE_LOG="$fixture/systemctl.log"
export APP_DIR="$fixture/app" BACKUP_DIR="$fixture/backups"
export PATCH_FILE="$repo/deploy/patches/legacy-worker-arvan-424.patch"

files=(src/lib/ai/arvan-reference.ts src/lib/ai/providers.ts src/lib/ai/index.ts)
for file in "${files[@]}"; do chmod 640 "$APP_DIR/$file"; done
bash "$repo/deploy/patches/apply-legacy-worker-arvan-424.sh" > "$fixture/success.log"
git -C "$APP_DIR" diff --check
git -C "$APP_DIR" diff --quiet -- src/lib/ai/index.ts && { echo "Patch was not applied" >&2; exit 1; }
for file in "${files[@]}"; do
  [[ $(stat -c %a "$APP_DIR/$file") == 640 ]] || { echo "Patched mode changed: $file" >&2; exit 1; }
done

git -C "$APP_DIR" reset --quiet --hard 848fc2a9a0078f542bd7db6ba4a4b2c1a45b8747
for file in "${files[@]}"; do chmod 640 "$APP_DIR/$file"; done
export FAIL_TYPECHECK=1
if bash "$repo/deploy/patches/apply-legacy-worker-arvan-424.sh" > "$fixture/failure.log" 2>&1; then
  echo "Typecheck failure unexpectedly succeeded" >&2
  exit 1
fi
git -C "$APP_DIR" diff --quiet -- src/lib/ai/arvan-reference.ts src/lib/ai/providers.ts src/lib/ai/index.ts \
  || { echo "Failed rollout did not restore original source" >&2; exit 1; }
for file in "${files[@]}"; do
  [[ $(stat -c %a "$APP_DIR/$file") == 640 ]] || { echo "Rollback mode changed: $file" >&2; exit 1; }
done
grep -q 'restart moradi-ideaapp-spec-worker.service moradi-ideaapp-code-worker.service' "$SERVICE_LOG"
echo "Legacy worker patch success and rollback paths passed."
