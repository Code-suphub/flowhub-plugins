#!/usr/bin/env bash
# Run from a clean checkout. No native helpers, signing keys or live service access.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${FLOWHUB_HOST_ROOT:?Set FLOWHUB_HOST_ROOT to the FlowHub checkout}"
pnpm --dir "$FLOWHUB_HOST_ROOT/app" install --frozen-lockfile
pnpm --dir "$FLOWHUB_HOST_ROOT/app" run build:ui
# Native-adapter doubles cover failed writes, queue rebasing and mode changes
# that a read-only browser preview cannot send to a real Mac.
(
  cd "$FLOWHUB_HOST_ROOT/app"
  node --test --test-concurrency=1 scripts/tests/widget-frame.test.cjs \
    scripts/tests/widget-canvas-react.test.cjs scripts/tests/settings-json-react.test.cjs \
    scripts/tests/react-host.test.cjs
)
pnpm --dir plugins/common install --frozen-lockfile
pnpm --dir plugins/common test
for manifest in plugins/*/flowhub-plugin.json; do
  dir=$(dirname "$manifest")
  pnpm --dir "$dir" install --frozen-lockfile
  pnpm --dir "$dir" run typecheck
  node scripts/package-plugin.mjs "${dir##*/}" --ui-only
  pnpm --dir "$dir" run build:ui
  node scripts/check-built-ui.mjs "$dir/build"
done
"${FLOWHUB_PYTHON:-python3}" scripts/check-rendered-ui.py
