#!/usr/bin/env bash
# Build self-hosted Sandpack static bundler assets for https://bundler.idea2app.ir
# Usage:
#   bash scripts/build-sandpack-bundler.sh [OUTPUT_DIR]
#
# Output:
#   Static assets in OUTPUT_DIR (default: ./sandpack-bundler-dist) ready to upload
#   to S3/CDN or serve behind Caddy at https://bundler.idea2app.ir with CORS headers.

set -Eeuo pipefail

OUTPUT_DIR="${1:-$(pwd)/sandpack-bundler-dist}"
WORK_DIR="$(mktemp -d /tmp/sandpack-bundler-build.XXXXXX)"
REPO_URL="${CODESANDBOX_CLIENT_REPO:-https://github.com/codesandbox/codesandbox-client.git}"
BRANCH="${CODESANDBOX_CLIENT_BRANCH:-master}"

cleanup() {
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

echo "[sandpack-bundler] Cloning codesandbox-client ($BRANCH) into $WORK_DIR..."
git clone --depth 1 --branch "$BRANCH" "$REPO_URL" "$WORK_DIR/codesandbox-client"

cd "$WORK_DIR/codesandbox-client"

if ! command -v yarn >/dev/null 2>&1; then
  echo "[sandpack-bundler] Enabling yarn via corepack..."
  corepack enable
fi

echo "[sandpack-bundler] Installing dependencies..."
yarn install --frozen-lockfile --network-timeout 120000

echo "[sandpack-bundler] Building Sandpack static bundler (NODE_OPTIONS=--max-old-space-size=4096)..."
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=4096}"
export SANDPACK_BUNDLER_URL="${NEXT_PUBLIC_SANDPACK_BUNDLER_URL:-https://bundler.idea2app.ir}"
yarn build:sandpack

if [ ! -d "www" ]; then
  echo "[sandpack-bundler] ERROR: Expected build output directory 'www/' was not produced." >&2
  exit 1
fi

rm -rf "$OUTPUT_DIR"
mkdir -p "$OUTPUT_DIR"
cp -a www/. "$OUTPUT_DIR/"

cat <<EOF
[sandpack-bundler] Done! Static bundler assets written to: $OUTPUT_DIR

Next steps to publish at https://bundler.idea2app.ir:
  1. Upload $OUTPUT_DIR to your S3/CDN bucket or Caddy static root for bundler.idea2app.ir.
  2. Ensure response headers include:
       Access-Control-Allow-Origin: *
       Cache-Control: public, max-age=31536000, immutable (for hashed assets)
  3. Set NEXT_PUBLIC_SANDPACK_BUNDLER_URL=https://bundler.idea2app.ir in the web app environment.
EOF
