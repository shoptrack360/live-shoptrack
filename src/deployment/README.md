# ShopTrack 360 — Deployment Assets

This directory contains everything needed to deploy ShopTrack 360 to GCP Cloud Run.
It is included in the Airo ZIP download so you always have the full deployment package.

## Files

| File | Purpose |
|---|---|
| `Dockerfile` | Multi-stage Node 22 Alpine build for Cloud Run |
| `bootstrap.mjs` | Writes `/local/config.json` from env vars before server starts |
| `gcp-secrets/src/index.ts` | Drop-in replacement for `#airo/secrets` — reads from `process.env` |
| `prepare-deploy.sh` | Restores all assets to project root after unzipping |
| `sync-from-root.sh` | Syncs root-level files back into this folder (run after migrations/script changes) |
| `drizzle/` | Database migration SQL files and Drizzle meta snapshots |
| `scripts/` | Utility scripts (.mjs as-is; .ts files stored as .ts.txt to avoid TypeScript compilation) |
| `dockerignore` | Stored copy of root `.dockerignore` |
| `gcloudignore` | Stored copy of root `.gcloudignore` |
| `DEPLOY.md` | Deployment guide |
| `SECURITY.md` | Security notes |

## After unzipping the Airo download

Open a terminal in the project folder (the one with `package.json`) and run:

```bash
sh src/deployment/prepare-deploy.sh
```

This restores the Dockerfile, bootstrap.mjs, gcp-secrets, database migrations, scripts,
and the two ignore files to the project root — everything `gcloud builds submit` needs.

## Build and deploy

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

## Keeping this folder in sync

Whenever `drizzle/` or `scripts/` changes (new migration, new script), run:

```bash
sh src/deployment/sync-from-root.sh
```

Then commit `src/deployment/` so the next ZIP download picks up the changes.

## Required Cloud Run env vars

| Variable | Value |
|---|---|
| `DB_HOST` | `10.109.160.3` (Private IP) |
| `DB_USER` | MySQL username |
| `DB_PASSWORD` | MySQL password |
| `DB_NAME` | Database name |
| `DB_PORT` | `3306` (default) |

## Table data

Table data is NOT included in the ZIP. Export it from **Settings → Database** using each
table's export menu (CSV or JSON) before migrating to a new environment.
