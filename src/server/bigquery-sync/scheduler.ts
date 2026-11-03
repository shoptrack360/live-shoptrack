/**
 * BigQuery 1-Minute Sync Scheduler
 *
 * Runs every 60 seconds. For each of the 18 MySQL tables:
 *   1. Reads the last-synced timestamp from an in-memory watermark map
 *   2. Queries MySQL for rows newer than that watermark
 *   3. Pushes them to BigQuery via streaming insertAll
 *   4. Advances the watermark to the latest row's timestamp
 *
 * On first boot, watermarks default to 30 days ago so existing data
 * is backfilled without overwhelming BigQuery.
 *
 * Called once at server startup from src/server/entry.ts.
 */

import mysql from 'mysql2/promise';
import { getDatabaseCredentials } from '../db/config.js';
import { bqInsertAll, ensureTable, dropAndRecreateTable } from './bq-client.js';
import { TABLE_DEFS } from './tables.js';

const DATASET_ID = 'live_shoptrack';
const SYNC_INTERVAL_MS = 60_000; // 1 minute
const BACKFILL_DAYS = 30;

// ── Watermark map: tableId → last synced Date ──────────────────────────────────
// Loaded from bq_watermarks DB table on startup; persisted after each sync.
// Falls back to 30-day backfill for any table not yet in the DB.
const watermarks = new Map<string, Date>();

function getWatermark(tableId: string): Date {
  if (!watermarks.has(tableId)) {
    const d = new Date();
    d.setDate(d.getDate() - BACKFILL_DAYS);
    watermarks.set(tableId, d);
  }
  return watermarks.get(tableId)!;
}

/** Load all watermarks from DB into the in-memory map. */
async function loadWatermarksFromDb(): Promise<void> {
  try {
    const [rows] = await getPool().execute<mysql.RowDataPacket[]>(
      'SELECT table_id, watermark FROM bq_watermarks'
    );
    for (const row of rows) {
      const d = row.watermark instanceof Date ? row.watermark : new Date(row.watermark as string);
      if (!isNaN(d.getTime())) {
        watermarks.set(row.table_id as string, d);
      }
    }
    console.log(`[bq-sync] Loaded ${rows.length} watermarks from DB`);
  } catch (err) {
    console.warn('[bq-sync] Could not load watermarks from DB (will use 30-day backfill):', String(err));
  }
}

/** Persist a single watermark to DB after a successful sync. */
async function persistWatermark(tableId: string, ts: Date): Promise<void> {
  try {
    await getPool().execute(
      `INSERT INTO bq_watermarks (table_id, watermark)
       VALUES (?, ?)
       ON DUPLICATE KEY UPDATE watermark = VALUES(watermark)`,
      [tableId, ts]
    );
  } catch (err) {
    // Non-fatal — next cycle will re-persist
    console.warn(`[bq-sync] Could not persist watermark for ${tableId}:`, String(err));
  }
}

// ── Shared pool for raw queries ────────────────────────────────────────────────
let pool: mysql.Pool | null = null;

function getPool(): mysql.Pool {
  if (!pool) {
    const cfg = getDatabaseCredentials();
    pool = mysql.createPool({
      host: cfg.host, port: cfg.port, user: cfg.user,
      password: cfg.password, database: cfg.database,
      ssl: { rejectUnauthorized: false },
      waitForConnections: true,
      connectionLimit: 3,
      // Keep connections alive so MySQL doesn't close them during idle periods
      // between 60-second sync cycles (prevents ER_CLIENT_INTERACTION_TIMEOUT).
      enableKeepAlive: true,
      keepAliveInitialDelay: 10000,
      connectTimeout: 30000,
    });
    // Swallow pool-level connection errors (EPIPE on stale socket, etc.)
    // so they don't crash the process. If the error is fatal (the pool itself
    // is broken), null out the reference so getPool() recreates it next cycle.
    (pool as unknown as NodeJS.EventEmitter).on('error', (err: NodeJS.ErrnoException) => {
      console.warn('[bq-sync] Pool connection error (will reconnect):', err.code ?? err.message);
      if ((err as { fatal?: boolean }).fatal) {
        pool = null;
      }
    });
  }
  return pool;
}


let totalRowsSynced = 0;
let lastSyncAt: string | null = null;
let syncErrors = 0;

export function getBqSyncStats() {
  return { totalRowsSynced, lastSyncAt, syncErrors, tables: TABLE_DEFS.length };
}

// ── Tables that require schema migration (type changes) ───────────────────────
// BigQuery cannot ALTER column types in place — these tables are dropped and
// recreated if their schema has changed. Data is re-synced from MySQL on the
// next cycle via the 30-day backfill watermark.
//
// SCHEMA_VERSION: bump this string whenever a SCHEMA_MIGRATE_TABLES entry
// changes shape. The init guard compares against this value so a new deploy
// always forces a fresh drop+recreate even if tablesInitialized was already set.
const SCHEMA_VERSION = '2026-09-29-v7'; // feat: aircraft_summary total_actual_hours, total_rework_hours, total_planned_hours added for Looker Studio

const SCHEMA_MIGRATE_TABLES = new Set([
  'task_timesheets',  // total_hours: FLOAT → STRING (HH:MM:SS)
  'task_planning',    // actual_hours/non_rework_hours/planned_hours/rework_hours: FLOAT → STRING
                      // productivity/target: FLOAT → STRING; added planned_productivity
  'aircraft_summary', // productivity_per_sn: FLOAT → STRING
  'qa_ncr_reports',   // expanded from 10-field stub to full 35-field schema (all 6 steps)
  'ncr_log',          // actual_hours: FLOAT → STRING (HH:MM:SS)
]);

// ── Table setup (run once per schema version) ─────────────────────────────────
let initializedSchemaVersion = '';

async function initTables(): Promise<void> {
  if (initializedSchemaVersion === SCHEMA_VERSION) return;
  console.log(`[bq-sync] Initializing BigQuery tables (schema ${SCHEMA_VERSION})...`);
  let allSucceeded = true;
  for (const def of TABLE_DEFS) {
    try {
      if (SCHEMA_MIGRATE_TABLES.has(def.bqTableId)) {
        // Drop and recreate — handles type changes and new columns alike
        await dropAndRecreateTable(DATASET_ID, def.bqTableId, def.schema);
      } else {
        await ensureTable(DATASET_ID, def.bqTableId, def.schema);
      }
    } catch (err) {
      allSucceeded = false;
      console.error(`[bq-sync] Failed to init table ${def.bqTableId}:`, err);
    }
  }
  // Only mark this schema version as initialized if every table succeeded.
  // If any failed, initTables() will retry on the next server restart.
  if (allSucceeded) {
    initializedSchemaVersion = SCHEMA_VERSION;
    console.log(`[bq-sync] ${TABLE_DEFS.length} tables ready in dataset ${DATASET_ID}`);
  } else {
    console.warn(`[bq-sync] Some tables failed to initialize — will retry on next restart`);
  }
}

// ── Single sync cycle ──────────────────────────────────────────────────────────
async function syncTable(def: typeof TABLE_DEFS[0]): Promise<number> {
  const watermark = getWatermark(def.bqTableId);

  const [rows] = await getPool().execute<mysql.RowDataPacket[]>(def.mysqlQuery, [watermark]);

  if (!Array.isArray(rows) || rows.length === 0) return 0;

  const bqRows = rows.map(def.toRow);

  // Insert first — only advance the watermark if the insert succeeds.
  // If bqInsertAll throws, the watermark stays at its current value so
  // this batch is retried on the next cycle instead of being permanently lost.
  await bqInsertAll(DATASET_ID, def.bqTableId, bqRows);

  // Advance watermark to the latest created_at / changed_at / updated_at in this batch
  const tsKeys = ['created_at', 'changed_at', 'updated_at'];
  let latest = watermark;
  for (const row of rows) {
    for (const key of tsKeys) {
      const val = row[key];
      if (val instanceof Date && val > latest) latest = val;
      else if (typeof val === 'string') {
        const d = new Date(val);
        if (!isNaN(d.getTime()) && d > latest) latest = d;
      }
    }
  }
  watermarks.set(def.bqTableId, latest);
  void persistWatermark(def.bqTableId, latest);

  return rows.length;
}

async function runSyncCycle(): Promise<void> {
  let cycleRows = 0;
  for (const def of TABLE_DEFS) {
    try {
      const count = await syncTable(def);
      cycleRows += count;
    } catch (err) {
      syncErrors++;
      console.error(`[bq-sync] Error syncing ${def.bqTableId}:`, err);
    }
  }
  totalRowsSynced += cycleRows;
  lastSyncAt = new Date().toISOString();
  if (cycleRows > 0) {
    console.log(`[bq-sync] ${lastSyncAt} — pushed ${cycleRows} rows across ${TABLE_DEFS.length} tables`);
  }
}

// ── Scheduler lifecycle ────────────────────────────────────────────────────────
let syncTimer: ReturnType<typeof setInterval> | null = null;

export async function startBqSyncScheduler(): Promise<void> {
  if (syncTimer !== null) return; // already running

  // Check secret is present before starting
  try {
    const { getSecret } = await import('#airo/secrets');
    const key = getSecret('GCP_SERVICE_ACCOUNT_JSON');
    if (!key) {
      console.warn('[bq-sync] GCP_SERVICE_ACCOUNT_JSON not set — BigQuery sync disabled');
      return;
    }
  } catch {
    console.warn('[bq-sync] Could not read GCP_SERVICE_ACCOUNT_JSON — BigQuery sync disabled');
    return;
  }

  console.log(`[bq-sync] Starting 1-minute BigQuery sync (dataset: ${DATASET_ID})`);

  // Load persisted watermarks from DB before first cycle so we don't re-backfill on restart
  await loadWatermarksFromDb();

  // Init tables first, then start the interval
  try {
    await initTables();
    // Reset watermarks for migrated tables so they backfill from scratch
    for (const tableId of SCHEMA_MIGRATE_TABLES) {
      watermarks.delete(tableId);
    }
  } catch (err) {
    console.error('[bq-sync] Table init failed — sync will retry on next cycle:', err);
  }

  // Run immediately on start, then every 60 s
  void runSyncCycle();
  syncTimer = setInterval(() => { void runSyncCycle(); }, SYNC_INTERVAL_MS);
}

export function stopBqSyncScheduler(): void {
  if (syncTimer !== null) {
    clearInterval(syncTimer);
    syncTimer = null;
    console.log('[bq-sync] Scheduler stopped');
  }
}
