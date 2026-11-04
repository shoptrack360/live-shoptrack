/**
 * BigQuery REST API client — pure HTTP, no SDK, no glibc dependency.
 * Uses the GCP service account JSON key to obtain a short-lived OAuth2
 * access token, then calls the BigQuery Storage Write / insertAll API.
 *
 * Token is cached and refreshed automatically before expiry.
 */

import { getSecret } from '#airo/secrets';
import { createSign } from 'node:crypto';

// ── Types ──────────────────────────────────────────────────────────────────────

interface ServiceAccountKey {
  type: string;
  project_id: string;
  private_key_id: string;
  private_key: string;
  client_email: string;
  token_uri: string;
}

interface TokenCache {
  accessToken: string;
  expiresAt: number; // ms epoch
}

// ── Module-level token cache ───────────────────────────────────────────────────

let tokenCache: TokenCache | null = null;
let serviceAccount: ServiceAccountKey | null = null;

function getServiceAccount(): ServiceAccountKey {
  if (serviceAccount) return serviceAccount;
  const raw = getSecret('GCP_SERVICE_ACCOUNT_JSON');
  if (!raw) throw new Error('[bq-client] GCP_SERVICE_ACCOUNT_JSON secret is not set');
  serviceAccount = JSON.parse(typeof raw === 'string' ? raw : String(raw)) as ServiceAccountKey;
  return serviceAccount;
}

// ── JWT / OAuth2 ───────────────────────────────────────────────────────────────

function base64url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input) : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function makeJwt(sa: ServiceAccountKey): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64url(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/bigquery',
    aud: sa.token_uri,
    iat: now,
    exp: now + 3600,
  }));
  const signingInput = `${header}.${payload}`;
  const sign = createSign('RSA-SHA256');
  sign.update(signingInput);
  const sig = base64url(sign.sign(sa.private_key));
  return `${signingInput}.${sig}`;
}

async function fetchAccessToken(): Promise<string> {
  const sa = getServiceAccount();
  const jwt = makeJwt(sa);
  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion: jwt,
  });
  const res = await fetch(sa.token_uri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`[bq-client] Token fetch failed ${res.status}: ${text}`);
  }
  const data = await res.json() as { access_token: string; expires_in: number };
  return data.access_token;
}

async function getAccessToken(): Promise<string> {
  const now = Date.now();
  // Refresh 60 s before expiry
  if (tokenCache && tokenCache.expiresAt - now > 60_000) {
    return tokenCache.accessToken;
  }
  const accessToken = await fetchAccessToken();
  tokenCache = { accessToken, expiresAt: now + 3_500_000 }; // ~58 min
  return accessToken;
}

// ── BigQuery insertAll (streaming insert) ──────────────────────────────────────

export interface BqRow {
  insertId?: string;
  json: Record<string, unknown>;
}

export async function bqInsertAll(
  datasetId: string,
  tableId: string,
  rows: BqRow[],
): Promise<void> {
  if (rows.length === 0) return;
  const sa = getServiceAccount();
  const token = await getAccessToken();
  const url = `https://bigquery.googleapis.com/bigquery/v2/projects/${sa.project_id}/datasets/${datasetId}/tables/${tableId}/insertAll`;

  const body = JSON.stringify({ rows, skipInvalidRows: false, ignoreUnknownValues: false });
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`[bq-client] insertAll ${tableId} failed ${res.status}: ${text}`);
  }

  const result = await res.json() as { insertErrors?: Array<{ index: number; errors: Array<{ reason: string; message: string }> }> };
  if (result.insertErrors && result.insertErrors.length > 0) {
    const summary = result.insertErrors.map(e =>
      `row ${e.index}: ${e.errors.map(x => x.message).join(', ')}`
    ).join(' | ');
    throw new Error(`[bq-client] insertAll ${tableId} row errors: ${summary}`);
  }
}

// ── Create or replace a BigQuery VIEW ─────────────────────────────────────────
// Uses the REST tables.insert / tables.update API to upsert a view definition.
// The view query is stored in BQ and evaluated at query time — no data is copied.

export async function createOrReplaceView(
  datasetId: string,
  viewId: string,
  query: string,
): Promise<void> {
  const sa = getServiceAccount();
  const token = await getAccessToken();
  const baseUrl = `https://bigquery.googleapis.com/bigquery/v2/projects/${sa.project_id}`;
  const tableUrl = `${baseUrl}/datasets/${datasetId}/tables/${viewId}`;

  const body = JSON.stringify({
    tableReference: { projectId: sa.project_id, datasetId, tableId: viewId },
    view: { query, useLegacySql: false },
  });

  // Check if view already exists
  const checkRes = await fetch(tableUrl, { headers: { Authorization: `Bearer ${token}` } });

  if (checkRes.status === 404) {
    // Create new view
    const createRes = await fetch(`${baseUrl}/datasets/${datasetId}/tables`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body,
    });
    if (!createRes.ok) {
      const t = await createRes.text();
      throw new Error(`[bq-client] Create view ${viewId} failed ${createRes.status}: ${t}`);
    }
    console.log(`[bq-client] Created view ${datasetId}.${viewId}`);
  } else {
    // Update existing view
    const updateRes = await fetch(tableUrl, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body,
    });
    if (!updateRes.ok) {
      const t = await updateRes.text();
      throw new Error(`[bq-client] Update view ${viewId} failed ${updateRes.status}: ${t}`);
    }
    console.log(`[bq-client] Updated view ${datasetId}.${viewId}`);
  }
}

// ── Drop and recreate a table (for schema type migrations) ────────────────────
// BigQuery does not support ALTER COLUMN type changes in place.
// Call this when a column type has changed (e.g. FLOAT → STRING).
// All existing rows are lost — only use for tables that are fully re-synced
// from MySQL on the next scheduler cycle.

export async function dropAndRecreateTable(
  datasetId: string,
  tableId: string,
  schema: { fields: Array<{ name: string; type: string; mode?: string }> },
): Promise<void> {
  const sa = getServiceAccount();
  const token = await getAccessToken();
  const baseUrl = `https://bigquery.googleapis.com/bigquery/v2/projects/${sa.project_id}`;
  const tableUrl = `${baseUrl}/datasets/${datasetId}/tables/${tableId}`;

  // Check if table exists
  const checkRes = await fetch(tableUrl, { headers: { Authorization: `Bearer ${token}` } });
  if (checkRes.status === 404) {
    // Doesn't exist — just create it via ensureTable
    await ensureTable(datasetId, tableId, schema);
    return;
  }

  // Fetch current schema to compare
  const existing = await checkRes.json() as {
    schema?: { fields?: Array<{ name: string; type: string }> };
  };
  const existingFields = existing.schema?.fields ?? [];

  // Build a map of current field types
  const currentTypes = new Map(existingFields.map(f => [f.name, f.type]));
  const desiredTypes = new Map(schema.fields.map(f => [f.name, f.type]));

  // Check if any type has changed OR if new fields were added
  let needsRecreate = false;
  for (const [name, desiredType] of desiredTypes) {
    const currentType = currentTypes.get(name);
    if (!currentType) {
      // Field exists in desired schema but not in BQ — new column added
      console.log(`[bq-client] New field on ${tableId}.${name} — recreate needed`);
      needsRecreate = true;
      break;
    }
    if (currentType !== desiredType) {
      console.log(`[bq-client] Schema mismatch on ${tableId}.${name}: ${currentType} → ${desiredType}`);
      needsRecreate = true;
      break;
    }
  }

  if (!needsRecreate) {
    console.log(`[bq-client] Schema OK for ${datasetId}.${tableId} — no migration needed`);
    return;
  }

  // Drop the table
  console.log(`[bq-client] Dropping ${datasetId}.${tableId} for schema migration...`);
  const dropRes = await fetch(tableUrl, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!dropRes.ok && dropRes.status !== 404) {
    const t = await dropRes.text();
    throw new Error(`[bq-client] Drop table ${tableId} failed ${dropRes.status}: ${t}`);
  }

  // Recreate with new schema
  const createRes = await fetch(`${baseUrl}/datasets/${datasetId}/tables`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tableReference: { projectId: sa.project_id, datasetId, tableId },
      schema,
      timePartitioning: { type: 'DAY' },
    }),
  });
  if (!createRes.ok) {
    const t = await createRes.text();
    throw new Error(`[bq-client] Recreate table ${tableId} failed ${createRes.status}: ${t}`);
  }
  console.log(`[bq-client] Recreated ${datasetId}.${tableId} with updated schema`);
}

// ── Ensure dataset + table exist (also detects new columns) ───────────────────
// If the table exists but is missing columns that are in the desired schema,
// it is dropped and recreated — same logic as dropAndRecreateTable.
// BQ does not support ADD COLUMN, so drop+recreate is the only safe path.

export async function ensureTable(
  datasetId: string,
  tableId: string,
  schema: { fields: Array<{ name: string; type: string; mode?: string }> },
): Promise<void> {
  const sa = getServiceAccount();
  const token = await getAccessToken();
  const baseUrl = `https://bigquery.googleapis.com/bigquery/v2/projects/${sa.project_id}`;

  // Ensure dataset exists
  const dsRes = await fetch(`${baseUrl}/datasets/${datasetId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (dsRes.status === 404) {
    const createDs = await fetch(`${baseUrl}/datasets`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        datasetReference: { projectId: sa.project_id, datasetId },
        location: 'US',
      }),
    });
    if (!createDs.ok) {
      const t = await createDs.text();
      throw new Error(`[bq-client] Create dataset failed: ${t}`);
    }
  }

  // Check if table exists
  const tblRes = await fetch(`${baseUrl}/datasets/${datasetId}/tables/${tableId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (tblRes.status === 404) {
    // Table doesn't exist — create it fresh
    const createTbl = await fetch(`${baseUrl}/datasets/${datasetId}/tables`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tableReference: { projectId: sa.project_id, datasetId, tableId },
        schema,
        timePartitioning: { type: 'DAY' },
      }),
    });
    if (!createTbl.ok) {
      const t = await createTbl.text();
      throw new Error(`[bq-client] Create table ${tableId} failed: ${t}`);
    }
    console.log(`[bq-client] Created table ${datasetId}.${tableId}`);
    return;
  }

  // Table exists — check for missing columns (BQ cannot ADD COLUMN, must recreate)
  const existing = await tblRes.json() as {
    schema?: { fields?: Array<{ name: string; type: string }> };
  };
  const existingNames = new Set((existing.schema?.fields ?? []).map(f => f.name));
  const desiredFields = schema.fields;

  const missingField = desiredFields.find(f => !existingNames.has(f.name));
  if (missingField) {
    console.log(`[bq-client] New field on ${tableId}.${missingField.name} — recreate needed`);
    // Drop the table
    const dropRes = await fetch(`${baseUrl}/datasets/${datasetId}/tables/${tableId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!dropRes.ok && dropRes.status !== 404) {
      const t = await dropRes.text();
      throw new Error(`[bq-client] Drop table ${tableId} failed ${dropRes.status}: ${t}`);
    }
    // Recreate with full schema
    const createRes = await fetch(`${baseUrl}/datasets/${datasetId}/tables`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tableReference: { projectId: sa.project_id, datasetId, tableId },
        schema,
        timePartitioning: { type: 'DAY' },
      }),
    });
    if (!createRes.ok) {
      const t = await createRes.text();
      throw new Error(`[bq-client] Recreate table ${tableId} failed ${createRes.status}: ${t}`);
    }
    console.log(`[bq-client] Recreated ${datasetId}.${tableId} with updated schema`);
  }
}

// ── Run a DML query (DELETE / UPDATE) via the BigQuery Jobs API ───────────────
// Submits a query job and polls until completion. Returns the number of rows
// affected (numDmlAffectedRows). Throws on job failure.
export async function bqRunQuery(query: string): Promise<number> {
  const sa = getServiceAccount();
  const token = await getAccessToken();
  const baseUrl = `https://bigquery.googleapis.com/bigquery/v2/projects/${sa.project_id}`;

  // Submit the job
  const submitRes = await fetch(`${baseUrl}/jobs`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      configuration: {
        query: {
          query,
          useLegacySql: false,
        },
      },
    }),
  });
  if (!submitRes.ok) {
    const t = await submitRes.text();
    throw new Error(`[bq-client] Job submit failed ${submitRes.status}: ${t}`);
  }
  const job = await submitRes.json() as { jobReference: { jobId: string }; status?: { state: string; errorResult?: { message: string } } };
  const jobId = job.jobReference.jobId;

  // Poll until done (max 30 s)
  for (let i = 0; i < 30; i++) {
    await new Promise(r => setTimeout(r, 1000));
    const pollRes = await fetch(`${baseUrl}/jobs/${jobId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!pollRes.ok) continue;
    const status = await pollRes.json() as {
      status: { state: string; errorResult?: { message: string } };
      statistics?: { query?: { numDmlAffectedRows?: string } };
    };
    if (status.status.state === 'DONE') {
      if (status.status.errorResult) {
        throw new Error(`[bq-client] Job ${jobId} failed: ${status.status.errorResult.message}`);
      }
      return parseInt(status.statistics?.query?.numDmlAffectedRows ?? '0', 10);
    }
  }
  throw new Error(`[bq-client] Job ${jobId} timed out after 30 s`);
}
