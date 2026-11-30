/**
 * Migration: add rec_ncr_enabled to tenants.
 *
 * Controls whether a REJECTED receiving inspection automatically creates an
 * RNCR record. Default 1 (enabled) — existing tenants are unaffected.
 * Set to 0 for clients whose QMS combines NCR and RNCR into a single process
 * and who therefore do not use the RNCR module.
 *
 * Safe to run multiple times — catches duplicate-column errors silently.
 */
import { getDatabaseCredentials } from './config-gcp.js';
import mysql from 'mysql2/promise';

export async function migrateRecNcrEnabled(): Promise<void> {
  let conn: mysql.Connection | null = null;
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
    try {
      await conn.execute(
        `ALTER TABLE tenants ADD COLUMN rec_ncr_enabled TINYINT(1) NOT NULL DEFAULT 1`
      );
      console.log('[migrate-rec-ncr-enabled] Added column: rec_ncr_enabled');
    } catch (err: unknown) {
      const msg = String(err);
      if (msg.includes('Duplicate column') || msg.includes('already exists')) {
        // Already present — no action needed
      } else {
        console.error('[migrate-rec-ncr-enabled] Failed:', msg);
      }
    }
    console.log('[migrate-rec-ncr-enabled] Done.');
  } catch (err) {
    console.warn('[migrate-rec-ncr-enabled] skipped (non-fatal):', String(err));
  } finally {
    if (conn) { try { await conn.end(); } catch { /* ignore */ } }
  }
}

// Allow running directly
if (process.argv[1]?.includes('migrate-rec-ncr-enabled')) {
  migrateRecNcrEnabled().catch(console.error);
}
