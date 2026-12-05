/**
 * Migration: add ncr_counter_seed, rncr_counter_seed, wo_counter_seed to tenants.
 * Safe to run multiple times — uses try/catch per column.
 */
import { getDatabaseCredentials } from './config-gcp.js';
import mysql from 'mysql2/promise';

export async function migrateCounterSeeds(): Promise<void> {
  let conn: Awaited<ReturnType<typeof mysql.createConnection>> | null = null;
  try {
    const creds = getDatabaseCredentials();
    conn = await mysql.createConnection({
      host: creds.host,
      port: creds.port,
      user: creds.user,
      password: creds.password,
      database: creds.database,
      ssl: { rejectUnauthorized: false },
    });
    conn.on('error', (err: Error) => {
      console.warn('[migrate] migrateCounterSeeds connection error (non-fatal):', err.message);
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
    console.log('[migrate-counter-seeds] Done.');
  } catch (err) {
    console.warn('[migrate] migrateCounterSeeds skipped (non-fatal):', String(err));
  } finally {
    if (conn) conn.end().catch(() => undefined);
  }
}

// Allow running directly
if (process.argv[1]?.includes('migrate-counter-seeds')) {
  migrateCounterSeeds().catch(console.error);
}
