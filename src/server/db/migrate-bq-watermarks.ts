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
  const creds = getDatabaseCredentials();
  const conn = await mysql.createConnection({
    host: creds.host, port: creds.port, user: creds.user,
    password: creds.password, database: creds.database,
    ssl: { rejectUnauthorized: false },
    connectTimeout: 10000,
  });
  try {
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS bq_watermarks (
        table_id   VARCHAR(64)  NOT NULL PRIMARY KEY,
        watermark  DATETIME(3)  NOT NULL,
        updated_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    console.log('[migrate] bq_watermarks table ready');
  } finally {
    await conn.end();
  }
}
