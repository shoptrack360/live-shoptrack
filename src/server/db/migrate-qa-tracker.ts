/**
 * Migration: creates qa_inspections table and adds qa_status column
 * to task_timesheets and wo_tracker.
 * Safe to call at startup — uses IF NOT EXISTS / column pre-checks.
 * Can also be run standalone: npx tsx src/server/db/migrate-qa-tracker.ts
 */
import { getDatabaseCredentials } from './config-gcp.js';
import mysql from 'mysql2/promise';

export async function migrateQaTracker(): Promise<void> {
  try {
    await migrate();
  } catch (err) {
    console.error('migrateQaTracker failed:', err);
  }
}

async function migrate() {
  const creds = getDatabaseCredentials();
  const conn = await mysql.createConnection({
    host: creds.host,
    port: creds.port,
    user: creds.user,
    password: creds.password,
    database: creds.database,
    ssl: { rejectUnauthorized: false },
  });

  console.log('Connected. Running QA Tracker migration...');

  // ── 1. qa_inspections ──────────────────────────────────────────────────────
  await conn.execute(`
    CREATE TABLE IF NOT EXISTS qa_inspections (
      id                  INT AUTO_INCREMENT PRIMARY KEY,
      inspection_id       VARCHAR(64)  NOT NULL UNIQUE,
      inspector_name      VARCHAR(128) NOT NULL,
      inspector_stamp     VARCHAR(32)  NOT NULL,
      inspection_type     VARCHAR(16)  NOT NULL,
      aircraft_sn         VARCHAR(64)  NULL,
      task_number         VARCHAR(64)  NULL,
      work_order_number   VARCHAR(64)  NULL,
      step_number         VARCHAR(64)  NULL,
      result              VARCHAR(16)  NOT NULL,
      ncr_required        BOOLEAN      NOT NULL DEFAULT FALSE,
      ncr_type            VARCHAR(16)  NULL,
      notes               TEXT         NULL,
      created_at          TIMESTAMP    DEFAULT CURRENT_TIMESTAMP
    )
  `);
  console.log('✅ qa_inspections table ready.');

  // ── 2. qa_status on task_timesheets ────────────────────────────────────────
  const [ttCols] = await conn.execute(`
    SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'task_timesheets'
      AND COLUMN_NAME = 'qa_status'
  `) as [Array<{ COLUMN_NAME: string }>, unknown];

  if (ttCols.length === 0) {
    await conn.execute(`
      ALTER TABLE task_timesheets
      ADD COLUMN qa_status VARCHAR(16) NOT NULL DEFAULT 'PENDING_QA'
    `);
    // Existing COMPLETE rows → PENDING_QA (already default); IN PROGRESS rows stay PENDING_QA
    console.log('✅ qa_status column added to task_timesheets.');
  } else {
    console.log('ℹ️  qa_status already exists on task_timesheets.');
  }

  // ── 3. qa_status on wo_tracker ─────────────────────────────────────────────
  const [woCols] = await conn.execute(`
    SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'wo_tracker'
      AND COLUMN_NAME = 'qa_status'
  `) as [Array<{ COLUMN_NAME: string }>, unknown];

  if (woCols.length === 0) {
    await conn.execute(`
      ALTER TABLE wo_tracker
      ADD COLUMN qa_status VARCHAR(16) NOT NULL DEFAULT 'PENDING_QA'
    `);
    console.log('✅ qa_status column added to wo_tracker.');
  } else {
    console.log('ℹ️  qa_status already exists on wo_tracker.');
  }

  await conn.end();
  console.log('QA Tracker migration complete.');
}

// Standalone runner
if (process.argv[1] && process.argv[1].includes('migrate-qa-tracker')) {
  migrate().catch((err) => {
    console.error('Migration failed:', err);
    process.exit(1);
  });
}
