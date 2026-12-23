#!/bin/bash
# deploy.sh — Push latest Airo ZIP to GitHub (shoptrack360/live-shoptrack)
# Usage: ./deploy.sh [commit message]
#
# Prerequisites:
#   - Git installed and configured
#   - GitHub repo already cloned locally at the same directory level
#   - Run from the extracted Airo ZIP folder
#
set -e

COMMIT_MSG="${1:-v3.4.0 - automated deploy push}"
GITHUB_REPO="https://github.com/shoptrack360/live-shoptrack.git"

echo "==> ShopTrack Live — GitHub Push"
echo "    Commit: $COMMIT_MSG"
echo ""

# Initialize git if not already a repo
if [ ! -d ".git" ]; then
  echo "==> Initializing git repo..."
  git init
  git remote add origin $GITHUB_REPO
fi

# Check remote
REMOTE=$(git remote get-url origin 2>/dev/null || echo "none")
if [ "$REMOTE" != "$GITHUB_REPO" ]; then
  echo "==> Setting remote origin to $GITHUB_REPO"
  git remote set-url origin $GITHUB_REPO 2>/dev/null || git remote add origin $GITHUB_REPO
fi

echo "==> Staging all files..."
git add .

echo "==> Committing..."
git commit -m "$COMMIT_MSG" || echo "Nothing new to commit."

echo "==> Pushing to main..."
git push origin main --force

echo ""
echo "✅ Push complete. Cloud Build will trigger automatically."
echo "   Monitor at: https://console.cloud.google.com/cloud-build/builds"
