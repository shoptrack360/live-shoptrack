# ShopTrack 360 — Deployment Assets

This directory contains everything needed to deploy ShopTrack 360 to GCP Cloud Run.

## Files

| File | Purpose |
|---|---|
| `Dockerfile` | Multi-stage Node 22 Alpine build for Cloud Run |
| `bootstrap.mjs` | Writes `/local/config.json` from env vars before server starts |
| `gcp-secrets/src/index.ts` | Drop-in replacement for `#airo/secrets` — reads from `process.env` |
| `prepare-deploy.sh` | Copies all assets to project root before `gcloud builds submit` |

## Usage

After unzipping the Airo export in Cloud Shell:

```bash
cd ~/shoptrack360/Live_ShopTrack
sh src/deployment/prepare-deploy.sh
```

Then build and deploy:

```bash
gcloud builds submit \
  --tag us-west1-docker.pkg.dev/live-shoptrack-bq/shoptrack360/app \
  --project live-shoptrack-bq \
  --region us-west1 \
  .

gcloud run deploy shoptrack360 \
  --image us-west1-docker.pkg.dev/live-shoptrack-bq/shoptrack360/app \
  --region us-west1 \
  --project live-shoptrack-bq
```

## Verify after deploy

```bash
curl -s https://shoptrack360-349596706451.us-west1.run.app/healthz
# Expected: {"ok":true}

curl -s https://shoptrack360-349596706451.us-west1.run.app/build-fingerprint.txt
# Expected: BUILD_SHA=20261205T...Z-shoptrack360

curl -s -o /dev/null -w "%{http_code}" https://shoptrack360-349596706451.us-west1.run.app/
# Expected: 200
```

## Required Cloud Run env vars

| Variable | Value |
|---|---|
| `DB_HOST` | `10.109.160.3` (Private IP) |
| `DB_USER` | MySQL username |
| `DB_PASSWORD` | MySQL password |
| `DB_NAME` | Database name |
| `DB_PORT` | `3306` (default) |
