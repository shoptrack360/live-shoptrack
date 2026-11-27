/**
 * Migration: creates wo_steps table.
 * Safe to call at startup — uses CREATE TABLE IF NOT EXISTS.
 * Can also be run standalone: npx tsx src/server/db/migrate-wo-steps.ts
 */
import { getDatabaseCredentials } from './config-gcp.js';
import mysql from 'mysql2/promise';

export async function migrateWoSteps(): Promise<void> {
  try {
    await migrate();
  } catch (err) {
    console.error('migrateWoSteps failed:', err);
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

  console.log('Connected. Running WO Steps migration...');

  await conn.execute(`
    CREATE TABLE IF NOT EXISTS wo_steps (
      id               INT AUTO_INCREMENT PRIMARY KEY,
      wo_id            INT          NOT NULL,
      step_number      INT          NOT NULL DEFAULT 1,
      title            VARCHAR(255) NOT NULL,
      description      TEXT         NULL,
      team             VARCHAR(64)  NULL,
      estimated_hours  INT          NULL,
      status           VARCHAR(32)  NOT NULL DEFAULT 'planned',
      assigned_to      VARCHAR(128) NULL,
      notes            TEXT         NULL,
      tenant_id        INT          NOT NULL DEFAULT 1,
      created_at       TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
      updated_at       TIMESTAMP    DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_wo_steps_wo_id (wo_id),
      INDEX idx_wo_steps_tenant (tenant_id, wo_id)
    )
  `);
  console.log('✅ wo_steps table ready.');

  await conn.end();
  console.log('WO Steps migration complete.');
}

// Standalone runner
if (process.argv[1] && process.argv[1].includes('migrate-wo-steps')) {
  migrate().catch((err) => {
    console.error('Migration failed:', err);
    process.exit(1);
  });
}
