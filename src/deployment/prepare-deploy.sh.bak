#!/bin/sh
# prepare-deploy.sh — run this ONCE from the project root after unzipping
# the Airo export, before running gcloud builds submit.
#
# Usage:
#   cd ~/shoptrack360/Live_ShopTrack
#   sh src/deployment/prepare-deploy.sh
#
# What it does:
#   1. Copies the canonical Dockerfile to the project root
#   2. Copies bootstrap.mjs to the project root
#   3. Copies the gcp-secrets adapter to the project root
#   4. Verifies Node version requirement in package.json
#   5. Prints the next command to run

set -e
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

echo "[prepare-deploy] Project root: $ROOT"

# 1. Dockerfile
cp "$SCRIPT_DIR/Dockerfile" "$ROOT/Dockerfile"
echo "[prepare-deploy] ✅ Dockerfile copied (Node 22, no airo-secrets)"

# 2. bootstrap.mjs
cp "$SCRIPT_DIR/bootstrap.mjs" "$ROOT/bootstrap.mjs"
echo "[prepare-deploy] ✅ bootstrap.mjs copied"

# 3. gcp-secrets adapter
mkdir -p "$ROOT/gcp-secrets/src"
cp "$SCRIPT_DIR/gcp-secrets/src/index.ts" "$ROOT/gcp-secrets/src/index.ts"
echo "[prepare-deploy] ✅ gcp-secrets/src/index.ts copied"

# 4. Verify Node version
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
