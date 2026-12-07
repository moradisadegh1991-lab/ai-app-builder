#!/usr/bin/env bash
# Intended for a clean test checkout. No AI keys, service config, or external database.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
RUN_DIR="$(mktemp -d "$PWD/.class-preview.XXXXXXXX")"
trap 'rm -rf -- "$RUN_DIR"' EXIT
export PATH="$PWD/node_modules/.bin:$PATH"
export npm_config_cache="${npm_config_cache:-$RUN_DIR/npm-cache}"
if [[ ! -x node_modules/.bin/vitest ]]; then
  npm ci --no-audit --no-fund
fi
npm install --prefix "$RUN_DIR" --no-audit --no-fund --save-exact hono@4.13.14 --loglevel=error
cp scripts/class-private-preview.mts "$RUN_DIR/preview.mts"
node --import tsx "$RUN_DIR/preview.mts" "$@"
