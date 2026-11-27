/**
 * Migration: add ncr_counter_seed, rncr_counter_seed, wo_counter_seed to tenants.
 * Safe to run multiple times — uses try/catch per column (ADD COLUMN IF NOT EXISTS
 * is not supported on all MySQL versions, so we catch duplicate-column errors).
 *
 * Run automatically on server startup via entry.ts, or manually:
 *   npx tsx src/server/db/migrate-counter-seeds.ts
 */
import { getDatabaseCredentials } from './config-gcp.js';
import mysql from 'mysql2/promise';

export async function migrateCounterSeeds() {
  const creds = getDatabaseCredentials();
  const conn = await mysql.createConnection({
    host: creds.host,
    port: creds.port,
    user: creds.user,
    password: creds.password,
    database: creds.database,
    ssl: { rejectUnauthorized: false },
  });

  const columns = [
    { name: 'ncr_counter_seed',  sql: 'INT NOT NULL DEFAULT 0' },
    { name: 'rncr_counter_seed', sql: 'INT NOT NULL DEFAULT 0' },
    { name: 'wo_counter_seed',   sql: 'INT NOT NULL DEFAULT 0' },
  ];

  for (const col of columns) {
    try {
      await conn.execute(`ALTER TABLE tenants ADD COLUMN ${col.name} ${col.sql}`);
      console.log(`[migrate-counter-seeds] Added column: ${col.name}`);
    } catch (err: unknown) {
      const msg = String(err);
      if (msg.includes('Duplicate column') || msg.includes('already exists')) {
        // Already present — no action needed
      } else {
        console.error(`[migrate-counter-seeds] Failed to add ${col.name}:`, msg);
      }
    }
  }

  await conn.end();
  console.log('[migrate-counter-seeds] Done.');
}

// Allow running directly
if (process.argv[1]?.includes('migrate-counter-seeds')) {
  migrateCounterSeeds().catch(console.error);
}
