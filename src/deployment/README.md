# ShopTrack 360 — Deployment Assets
<!-- v2 -->

This directory contains all files needed to deploy to GCP Cloud Run.
These files are **included in the Airo export ZIP** under `src/deployment/`.

## Why this directory exists

The standard Airo export ZIP does not include root-level files like `Dockerfile`,
`bootstrap.mjs`, or the `gcp-secrets/` directory. Keeping them here ensures
they survive every export and can be materialized into the project root with
a single preparation step before building.

## Files

| File | Purpose |
|------|---------|
| `Dockerfile` | Node 22-alpine multi-stage build (no airo-secrets copy) |
| `bootstrap.mjs` | Writes /local/config.json from env vars before server starts |
| `gcp-secrets/src/index.ts` | Secrets adapter — reads from process.env |
| `prepare-deploy.sh` | Copies all assets to project root before `gcloud builds submit` |

## Deployment steps

```bash
# 1. Export ZIP from Airo and unzip into your Cloud Shell directory
cd ~/shoptrack360/Live_ShopTrack

# 2. Run the preparation script (copies Dockerfile, bootstrap.mjs, gcp-secrets)
sh src/deployment/prepare-deploy.sh

# 3. Build and deploy
gcloud builds submit \
  --tag us-west1-docker.pkg.dev/live-shoptrack-bq/shoptrack360/app \
  --project live-shoptrack-bq \
  --region us-west1 \
  . && \
gcloud run deploy shoptrack360 \
  --image us-west1-docker.pkg.dev/live-shoptrack-bq/shoptrack360/app \
  --region us-west1 \
  --project live-shoptrack-bq

# 4. Verify
curl -s https://shoptrack360-6b4vxh7saq-uw.a.run.app/healthz
# Expected: {"ok":true}

curl -s https://shoptrack360-6b4vxh7saq-uw.a.run.app/build-fingerprint.txt
# Expected: BUILD_SHA=20261205T...Z-shoptrack360

curl -s -o /dev/null -w "%{http_code}" https://shoptrack360-6b4vxh7saq-uw.a.run.app/
# Expected: 200
```

## Key facts

- **Node 22** is required (`package.json engines: >=22.22.0`)
- **No `airo-secrets` directory** — that directory does not exist in the export; the secrets adapter is `gcp-secrets/src/index.ts`
- **Build fingerprint** is written to `dist/client/build-fingerprint.txt` and served at `/build-fingerprint.txt`
- **All migrations** run after `app.listen` via `setTimeout` — the server responds to `/healthz` instantly
