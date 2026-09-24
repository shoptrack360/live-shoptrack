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

// ── Ensure dataset + table exist ───────────────────────────────────────────────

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

  // Ensure table exists
  const tblRes = await fetch(`${baseUrl}/datasets/${datasetId}/tables/${tableId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (tblRes.status === 404) {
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
  }
}
