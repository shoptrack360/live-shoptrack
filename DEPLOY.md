# ShopTrack 360 — IT Tech Deployment Guide

Live site: https://shoptrack360.com  
Code: `~/Live_ShopTrack` on Google Cloud Shell  
GCP services: Cloud Run · Cloud SQL (MySQL) · Secret Manager · Datastream · BigQuery  
No Load Balancer — Cloud Run handles TLS automatically.

---

## Standard Deploy — Push a Code Change Live

```bash
cd ~/Live_ShopTrack
git pull
npm run build
gcloud run deploy shoptrack360 --source . --region us-central1 --project YOUR_PROJECT_ID
```

Replace `YOUR_PROJECT_ID` with the actual GCP project ID.  
Build + deploy takes 3–5 minutes. The site stays live the entire time — no downtime.

---

## Verify the Deploy Succeeded

- The `gcloud run deploy` command prints the live URL when it finishes.
- GCP Console → Cloud Run → shoptrack360 → Revisions: new revision shows **ACTIVE**, traffic **100%**.
- If the new revision shows **FAILED**: click it → read the startup logs → fix the code → redeploy.

---

## Roll Back a Bad Deploy

GCP Console → Cloud Run → shoptrack360 → Revisions  
→ Find the last known-good revision  
→ Three-dot menu → Manage Traffic → set to **100%**

The site immediately reverts. Fix the code, build, and redeploy when ready.

---

## View Production Logs

GCP Console → Cloud Run → shoptrack360 → **Logs** tab  
- Filter by severity: Error / Warning / Info  
- Logs stream in real time  
- Search by error text in the filter bar  
- Retained 30 days by default

---

## Secrets — Secret Manager

All credentials live in GCP Secret Manager. The app reads them at runtime. **Never put secrets in code or git.**

| Secret | What it does |
|---|---|
| `DB_HOST` | Cloud SQL private IP |
| `DB_NAME` | Database name |
| `DB_USER` | Database username |
| `DB_PASSWORD` | Database password |
| `DB_POOL_SIZE` | Connection pool size (default 10) |
| `GCP_SERVICE_ACCOUNT_JSON` | Service account key for BigQuery/Datastream |
| `DATASTREAM_BEARER_TOKEN` | Auth token for Datastream webhook |
| `DATASTREAM_WEBHOOK_SECRET` | HMAC secret for Datastream webhook verification |
| `OWNER_USERNAME` | Owner-role login username |
| `OWNER_PASSCODE` | Owner-role login passcode (bcrypt-hashed at runtime) |
| `OWNER_STAMP` | Owner-role stamp number |
| `COMPLIANCE_RECIPIENTS_1` | Email(s) for nightly compliance export |
| `PLANNING_REPORT_EMAIL` | Email for planning reports |
| `_PLACEHOLDER` | Reserved — do not delete |

**Add a new secret:**  
GCP Console → Secret Manager → Create Secret → name + value → Create

**Update an existing secret:**  
Click secret name → New Version → paste new value → Add Version  
App picks up the new version on the next deploy — no code change needed.

---

## Database — Cloud SQL

MySQL 8 on Cloud SQL. App connects via private IP (`DB_HOST` secret).  
Schema migrations run automatically at server startup — safe to re-run, never manual.

**Connect directly:**
```bash
gcloud sql connect INSTANCE_NAME --user=DB_USER --database=DB_NAME
```
Replace `INSTANCE_NAME`, `DB_USER`, `DB_NAME` with actual values from Secret Manager.  
This opens a MySQL shell. Standard SQL works: `SHOW TABLES;`, `SELECT COUNT(*) FROM task_timesheets;` etc.

---

## Restart Without a Code Change

Cloud Run is stateless — no traditional restart command. To force fresh containers:

```bash
gcloud run deploy shoptrack360 --region us-central1 --project YOUR_PROJECT_ID
```

No code changes needed. Use this if the server becomes unresponsive or you need to pick up a new secret version.

---

## Nightly Compliance Export

Fires midnight UTC (4 PM PST) every night.  
Exports all 13 operational tables per active tenant → CSV files + Excel → emailed to `COMPLIANCE_RECIPIENTS_1` and `PLANNING_REPORT_EMAIL`.  
Files stored at `/private/exports/{tenantId}/YYYY-MM-DD/` — 90-day rolling archive.  
If an export fails: check Cloud Run logs around 00:00 UTC.

---

## BigQuery / Datastream

GCP Datastream replicates MySQL → BigQuery via CDC. 18 tables → `live_shoptrack` dataset.

**Phase 7 (one-time manual step — not yet done):**  
GCP Console → Datastream → Streams → your stream → Edit  
→ Add `workforce_events` and `safety_events` to included tables → Save

---

## Add a New Admin User

Log in to the 360 as owner or admin → Admin Panel → Users tab → Add User  
Set role to `admin`. Assign username, passcode, stamp number.  
No server restart needed. Admin roles bypass all module gates automatically.

---

## Add a New Tenant

Log in as owner → Admin Panel → Tenants tab → Add Tenant  
Fill in tenant name and subdomain. Active immediately.  
All data is tenant-scoped — users, aircraft, timesheets, NCRs are fully isolated.

---

## GCP Account Migration (Future)

When the client is ready to own the GCP infrastructure:

1. Create a new GCP project in the client account
2. Enable APIs: Cloud Run, Cloud SQL, Secret Manager, Datastream, BigQuery, Cloud Build
3. Create a new Cloud SQL instance — restore database from a Cloud SQL export
4. Re-create all 14 secrets in the new project's Secret Manager
5. Deploy the app: `gcloud run deploy shoptrack360 --source . --region us-central1 --project NEW_PROJECT_ID`
6. Update `shoptrack360.com` DNS A record to point to the new Cloud Run URL
7. Verify the site loads and all modules work
8. Decommission the old GCP project

Get comfortable with all the steps above before attempting the migration.

---

## Quick Reference

```bash
# Open Cloud Shell
# GCP Console → top-right terminal icon

# Navigate to code
cd ~/Live_ShopTrack

# Pull latest
git pull

# Build
npm run build

# Deploy
gcloud run deploy shoptrack360 --source . --region us-central1 --project YOUR_PROJECT_ID

# Connect to database
gcloud sql connect INSTANCE_NAME --user=DB_USER --database=DB_NAME
```

**GCP Console shortcuts:**  
- Logs: Cloud Run → shoptrack360 → Logs  
- Secrets: Secret Manager  
- Rollback: Cloud Run → shoptrack360 → Revisions  
- Database: Cloud SQL  
- BigQuery: BigQuery → live_shoptrack dataset  

---

*A copy of this guide also lives in Admin Panel → Instructions tab inside the 360 itself.*
