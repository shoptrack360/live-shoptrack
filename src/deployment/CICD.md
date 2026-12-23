# CI/CD Pipeline Setup Guide — ShopTrack Live

## Overview

Automated pipeline: **GitHub push → Cloud Build → Artifact Registry → Cloud Run**

Every push to the `main` branch triggers a full build and deploy automatically.

---

## One-Time GCP Setup

### 1. Enable APIs
```bash
gcloud services enable cloudbuild.googleapis.com
gcloud services enable run.googleapis.com
gcloud services enable artifactregistry.googleapis.com
gcloud services enable secretmanager.googleapis.com
```

### 2. Create Artifact Registry Repository
```bash
gcloud artifacts repositories create shoptrack-repo \
  --repository-format=docker \
  --location=us-central1 \
  --description="ShopTrack Live Docker images"
```

### 3. Grant Cloud Build Service Account Permissions
```bash
PROJECT_ID=$(gcloud config get-value project)
CB_SA="${PROJECT_ID}@cloudbuild.gserviceaccount.com"

gcloud projects add-iam-policy-binding $PROJECT_ID \
  --member="serviceAccount:$CB_SA" \
  --role="roles/run.admin"

gcloud projects add-iam-policy-binding $PROJECT_ID \
  --member="serviceAccount:$CB_SA" \
  --role="roles/artifactregistry.writer"

gcloud projects add-iam-policy-binding $PROJECT_ID \
  --member="serviceAccount:$CB_SA" \
  --role="roles/iam.serviceAccountUser"

gcloud projects add-iam-policy-binding $PROJECT_ID \
  --member="serviceAccount:$CB_SA" \
  --role="roles/secretmanager.secretAccessor"
```

### 4. Connect GitHub Repo to Cloud Build
1. Go to **Cloud Build → Triggers** in GCP Console
2. Click **Connect Repository**
3. Select **GitHub (Cloud Build GitHub App)**
4. Authenticate and select **shoptrack360/live-shoptrack**

### 5. Create the Build Trigger
1. Click **Create Trigger**
2. Name: `shoptrack-main-deploy`
3. Event: **Push to a branch**
4. Branch: `^main$`
5. Configuration: **Cloud Build configuration file (yaml)**
6. Location: **Repository** → `cloudbuild.yaml`
7. Click **Create**

---

## Daily Workflow (After Setup)

### Download from Airo Builder
1. Settings → Project → Download ZIP
2. Extract the ZIP locally

### Push to GitHub (triggers auto-deploy)
```bash
# Option A — use the included deploy.sh script
chmod +x deploy.sh
./deploy.sh "v3.4.x - description of changes"

# Option B — manual git commands
git add .
git commit -m "v3.4.x - description of changes"
git push origin main
```

### Monitor the Build
- **Cloud Build**: https://console.cloud.google.com/cloud-build/builds
- **Cloud Run**: https://console.cloud.google.com/run

---

## Pipeline Configuration (cloudbuild.yaml)

| Variable | Default | Description |
|---|---|---|
| `_REGION` | `us-central1` | GCP region |
| `_REPO` | `shoptrack-repo` | Artifact Registry repo name |
| `_SERVICE` | `shoptrack-live` | Cloud Run service name |
| `_IMAGE` | `shoptrack-app` | Docker image name |

Override any variable in the Cloud Build trigger settings.

---

## Secrets

All 14 production secrets are pulled from **GCP Secret Manager** at deploy time via `--set-secrets` in the Cloud Run deploy step. Ensure each secret exists in Secret Manager before the first deploy:

```bash
# Example — create a secret
echo -n "your-value" | gcloud secrets create DB_HOST --data-file=-
```

Secrets required: DB_HOST, DB_NAME, DB_USER, DB_PASSWORD, DB_POOL_SIZE,
OWNER_USERNAME, OWNER_PASSCODE, OWNER_STAMP, GCP_SERVICE_ACCOUNT_JSON,
PLANNING_REPORT_EMAIL, QA_MANAGER_EMAIL, COMPLIANCE_RECIPIENTS_1,
DATASTREAM_BEARER_TOKEN, DATASTREAM_WEBHOOK_SECRET

---

## Build Time

Typical build: **4–6 minutes** (E2_HIGHCPU_8 machine)
