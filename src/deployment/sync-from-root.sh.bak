#!/bin/sh
# sync-from-root.sh — run from the project root whenever drizzle/ or scripts/ changes,
# or to refresh any deployment asset that lives outside src/.
#
# Usage:
#   sh src/deployment/sync-from-root.sh
#
# This script keeps src/deployment/ in sync so the Airo ZIP download always
# contains an up-to-date copy of every file that prepare-deploy.sh needs.

set -e
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

echo "[sync-from-root] Project root: $ROOT"

# ── drizzle/ ──────────────────────────────────────────────────────────────────
echo "[sync-from-root] Syncing drizzle/ ..."
rm -rf "$SCRIPT_DIR/drizzle"
mkdir -p "$SCRIPT_DIR/drizzle/meta"
cp "$ROOT/drizzle/"*.sql "$SCRIPT_DIR/drizzle/" 2>/dev/null || true
cp "$ROOT/drizzle/meta/"*.json "$SCRIPT_DIR/drizzle/meta/" 2>/dev/null || true
echo "[sync-from-root] ✅ drizzle/ synced"

# ── scripts/ ──────────────────────────────────────────────────────────────────
echo "[sync-from-root] Syncing scripts/ ..."
rm -rf "$SCRIPT_DIR/scripts"
mkdir -p "$SCRIPT_DIR/scripts"

# .mjs files — copy as-is
for f in "$ROOT/scripts/"*.mjs; do
  [ -f "$f" ] && cp "$f" "$SCRIPT_DIR/scripts/" && echo "[sync-from-root]   copied $(basename "$f")"
done

# .ts files — copy with .ts.txt suffix so TypeScript does not compile them
for f in "$ROOT/scripts/"*.ts; do
  [ -f "$f" ] && cp "$f" "$SCRIPT_DIR/scripts/$(basename "$f").txt" && echo "[sync-from-root]   copied $(basename "$f").txt"
done
echo "[sync-from-root] ✅ scripts/ synced"

# ── ignore files ──────────────────────────────────────────────────────────────
if [ -f "$ROOT/.dockerignore" ]; then
  cp "$ROOT/.dockerignore" "$SCRIPT_DIR/dockerignore"
  echo "[sync-from-root] ✅ .dockerignore → dockerignore"
fi
if [ -f "$ROOT/.gcloudignore" ]; then
  cp "$ROOT/.gcloudignore" "$SCRIPT_DIR/gcloudignore"
  echo "[sync-from-root] ✅ .gcloudignore → gcloudignore"
fi
if [ -f "$ROOT/.gitignore" ]; then
  cp "$ROOT/.gitignore" "$SCRIPT_DIR/gitignore"
  echo "[sync-from-root] ✅ .gitignore → gitignore"
fi
if [ -f "$ROOT/.npmrc" ]; then
  cp "$ROOT/.npmrc" "$SCRIPT_DIR/npmrc"
  echo "[sync-from-root] ✅ .npmrc → npmrc"
fi

# ── docs ──────────────────────────────────────────────────────────────────────
if [ -f "$ROOT/DEPLOY.md" ]; then
  cp "$ROOT/DEPLOY.md" "$SCRIPT_DIR/DEPLOY.md"
  echo "[sync-from-root] ✅ DEPLOY.md synced"
fi
if [ -f "$ROOT/SECURITY.md" ]; then
  cp "$ROOT/SECURITY.md" "$SCRIPT_DIR/SECURITY.md"
  echo "[sync-from-root] ✅ SECURITY.md synced"
fi

# ── core deployment assets ────────────────────────────────────────────────────
if [ -f "$ROOT/Dockerfile" ]; then
  cp "$ROOT/Dockerfile" "$SCRIPT_DIR/Dockerfile"
  echo "[sync-from-root] ✅ Dockerfile synced"
fi
if [ -f "$ROOT/bootstrap.mjs" ]; then
  cp "$ROOT/bootstrap.mjs" "$SCRIPT_DIR/bootstrap.mjs"
  echo "[sync-from-root] ✅ bootstrap.mjs synced"
fi
if [ -f "$ROOT/gcp-secrets/src/index.ts" ]; then
  mkdir -p "$SCRIPT_DIR/gcp-secrets/src"
  cp "$ROOT/gcp-secrets/src/index.ts" "$SCRIPT_DIR/gcp-secrets/src/index.ts"
  echo "[sync-from-root] ✅ gcp-secrets/src/index.ts synced"
fi
if [ -f "$ROOT/cloudbuild.yaml" ]; then
  cp "$ROOT/cloudbuild.yaml" "$SCRIPT_DIR/cloudbuild.yaml"
  echo "[sync-from-root] ✅ cloudbuild.yaml synced"
fi
if [ -f "$ROOT/deploy.sh" ]; then
  cp "$ROOT/deploy.sh" "$SCRIPT_DIR/deploy.sh"
  echo "[sync-from-root] ✅ deploy.sh synced"
fi
if [ -f "$ROOT/package.json" ]; then
  cp "$ROOT/package.json" "$SCRIPT_DIR/package.json"
  echo "[sync-from-root] ✅ package.json synced"
fi
if [ -f "$ROOT/package-lock.json" ]; then
  cp "$ROOT/package-lock.json" "$SCRIPT_DIR/package-lock.json"
  echo "[sync-from-root] ✅ package-lock.json synced"
fi

echo ""
echo "[sync-from-root] ✅ All deployment assets synced to src/deployment/"
echo "[sync-from-root] Commit src/deployment/ to include these files in the next Airo ZIP download."
