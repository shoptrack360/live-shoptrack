#!/bin/sh
# prepare-deploy.sh — run this ONCE from the project root after unzipping
# the Airo export, before running gcloud builds submit.
#
# Usage:
#   cd ~/shoptrack360/Live_ShopTrack
#   sh src/deployment/prepare-deploy.sh
#
# What it does:
#   1. Restores Dockerfile, bootstrap.mjs, gcp-secrets to the project root
#   2. Restores drizzle/ migrations to the project root
#   3. Restores scripts/ to the project root (.ts.txt → .ts)
#   4. Restores .dockerignore, .gcloudignore, DEPLOY.md, SECURITY.md
#   5. Verifies Node version requirement in package.json
#   6. Prints the next command to run

set -e
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

echo "[prepare-deploy] Project root: $ROOT"

# 1. Dockerfile
cp "$SCRIPT_DIR/Dockerfile" "$ROOT/Dockerfile"
echo "[prepare-deploy] ✅ Dockerfile restored"

# 2. bootstrap.mjs
cp "$SCRIPT_DIR/bootstrap.mjs" "$ROOT/bootstrap.mjs"
echo "[prepare-deploy] ✅ bootstrap.mjs restored"

# 3. gcp-secrets adapter
mkdir -p "$ROOT/gcp-secrets/src"
cp "$SCRIPT_DIR/gcp-secrets/src/index.ts" "$ROOT/gcp-secrets/src/index.ts"
echo "[prepare-deploy] ✅ gcp-secrets/src/index.ts restored"

# 4. drizzle/ migrations
mkdir -p "$ROOT/drizzle/meta"
cp "$SCRIPT_DIR/drizzle/"*.sql "$ROOT/drizzle/" 2>/dev/null || true
cp "$SCRIPT_DIR/drizzle/meta/"*.json "$ROOT/drizzle/meta/" 2>/dev/null || true
echo "[prepare-deploy] ✅ drizzle/ migrations restored"

# 5. scripts/
mkdir -p "$ROOT/scripts"
# .mjs files — copy as-is
for f in "$SCRIPT_DIR/scripts/"*.mjs; do
  [ -f "$f" ] && cp "$f" "$ROOT/scripts/" && echo "[prepare-deploy]   restored $(basename "$f")"
done
# .ts.txt files — strip .txt suffix
for f in "$SCRIPT_DIR/scripts/"*.ts.txt; do
  [ -f "$f" ] && base=$(basename "$f" .txt) && cp "$f" "$ROOT/scripts/$base" && echo "[prepare-deploy]   restored $base"
done
echo "[prepare-deploy] ✅ scripts/ restored"

# 6. ignore files
if [ -f "$SCRIPT_DIR/dockerignore" ]; then
  cp "$SCRIPT_DIR/dockerignore" "$ROOT/.dockerignore"
  echo "[prepare-deploy] ✅ .dockerignore restored"
fi
if [ -f "$SCRIPT_DIR/gcloudignore" ]; then
  cp "$SCRIPT_DIR/gcloudignore" "$ROOT/.gcloudignore"
  echo "[prepare-deploy] ✅ .gcloudignore restored"
fi
if [ -f "$SCRIPT_DIR/gitignore" ]; then
  cp "$SCRIPT_DIR/gitignore" "$ROOT/.gitignore"
  echo "[prepare-deploy] ✅ .gitignore restored"
fi
if [ -f "$SCRIPT_DIR/npmrc" ]; then
  cp "$SCRIPT_DIR/npmrc" "$ROOT/.npmrc"
  echo "[prepare-deploy] ✅ .npmrc restored"
fi

# 7. docs
if [ -f "$SCRIPT_DIR/DEPLOY.md" ]; then
  cp "$SCRIPT_DIR/DEPLOY.md" "$ROOT/DEPLOY.md"
  echo "[prepare-deploy] ✅ DEPLOY.md restored"
fi
if [ -f "$SCRIPT_DIR/SECURITY.md" ]; then
  cp "$SCRIPT_DIR/SECURITY.md" "$ROOT/SECURITY.md"
  echo "[prepare-deploy] ✅ SECURITY.md restored"
fi

# 8. Verify Node version
NODE_REQ=$(node -e "const p=require('./package.json'); console.log(p.engines && p.engines.node || 'not set')" 2>/dev/null || echo "unknown")
echo "[prepare-deploy] package.json engines.node: $NODE_REQ"

echo ""
echo "[prepare-deploy] ✅ All deployment assets in place."
echo ""
echo "Next steps:"
echo "  gcloud builds submit \\"
echo "    --tag us-west1-docker.pkg.dev/live-shoptrack-bq/shoptrack360/app \\"
echo "    --project live-shoptrack-bq \\"
echo "    --region us-west1 \\"
echo "    ."
echo ""
echo "  gcloud run deploy shoptrack360 \\"
echo "    --image us-west1-docker.pkg.dev/live-shoptrack-bq/shoptrack360/app \\"
echo "    --region us-west1 \\"
echo "    --project live-shoptrack-bq"
echo ""
echo "After deploy, verify:"
echo "  curl -s https://shoptrack360-349596706451.us-west1.run.app/healthz"
echo "  curl -s https://shoptrack360-349596706451.us-west1.run.app/build-fingerprint.txt"
echo "  curl -s -o /dev/null -w '%{http_code}' https://shoptrack360-349596706451.us-west1.run.app/"
