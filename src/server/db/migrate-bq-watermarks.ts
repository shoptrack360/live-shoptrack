/**
 * Migration: bq_watermarks table
 *
 * Persists BigQuery sync watermarks to MySQL so they survive server restarts.
 * Without this, every restart triggers a 30-day backfill from all tables.
 *
 * Safe to re-run — uses CREATE TABLE IF NOT EXISTS.
 */
import { getDatabaseCredentials } from './config-gcp.js';
import mysql from 'mysql2/promise';

export async function migrateBqWatermarks(): Promise<void> {
  // Fully non-fatal: every error path is absorbed so this migration
  // can never crash the Node process regardless of how MySQL2 surfaces it.
  let conn: Awaited<ReturnType<typeof mysql.createConnection>> | null = null;
  try {
    const creds = getDatabaseCredentials();
    conn = await mysql.createConnection({
      host: creds.host, port: creds.port, user: creds.user,
      password: creds.password, database: creds.database,
      ssl: { rejectUnauthorized: false },
      connectTimeout: 10000,
    });
    // Absorb MySQL2 connection-level EventEmitter errors (e.g. ER_NET_READ_INTERRUPTED)
    // that bypass the promise chain and would otherwise become unhandled rejections.
    conn.on('error', (err: Error) => {
      console.warn('[migrate] bq_watermarks connection error (non-fatal):', err.message);
    });
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS bq_watermarks (
        table_id   VARCHAR(64)  NOT NULL PRIMARY KEY,
        watermark  DATETIME(3)  NOT NULL,
        updated_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    console.log('[migrate] bq_watermarks table ready');
  } catch (err) {
    console.warn('[migrate] bq_watermarks skipped (non-fatal):', String(err));
  } finally {
    if (conn) {
      // conn.end() can itself throw on a broken connection — absorb it
      conn.end().catch((e: unknown) => {
        console.warn('[migrate] bq_watermarks conn.end() error (non-fatal):', String(e));
      });
    }
  }
}
