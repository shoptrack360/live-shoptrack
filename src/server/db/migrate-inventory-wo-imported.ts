/**
 * migrate-inventory-wo-imported.ts
 *
 * Adds two columns to inventory_tracker:
 *   wo_number    VARCHAR(64) NULL  — WO number from MRP/import
 *   qty_imported INT NOT NULL DEFAULT 0 — permanent count of units received from MRP
 *
 * Uses information_schema pre-check (same pattern as migrate-inventory-stages.ts)
 * so it is fully safe to re-run on a DB that already has the columns.
 */
import { getDatabaseCredentials } from './config-gcp.js';
import mysql from 'mysql2/promise';

export async function migrateInventoryWoImported(): Promise<void> {
  const creds = getDatabaseCredentials();
  const conn = await mysql.createConnection({
    host: creds.host,
    port: creds.port,
    user: creds.user,
    password: creds.password,
    database: creds.database,
    ssl: { rejectUnauthorized: false },
      connectTimeout: 10000,
  });

  const [rows] = await conn.execute<mysql.RowDataPacket[]>(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'inventory_tracker'
       AND COLUMN_NAME IN ('wo_number', 'qty_imported')`,
    [creds.database],
  );
  const existing = new Set((rows as mysql.RowDataPacket[]).map((r) => r.COLUMN_NAME as string));

  if (!existing.has('wo_number')) {
    await conn.execute(`ALTER TABLE inventory_tracker ADD COLUMN wo_number VARCHAR(64) NULL`);
    console.log('[migrate] inventory_tracker: wo_number added');
  } else {
    console.log('[migrate] inventory_tracker: wo_number already present, skipping');
  }

  if (!existing.has('qty_imported')) {
    await conn.execute(`ALTER TABLE inventory_tracker ADD COLUMN qty_imported INT NOT NULL DEFAULT 0`);
    console.log('[migrate] inventory_tracker: qty_imported added');
  } else {
    console.log('[migrate] inventory_tracker: qty_imported already present, skipping');
  }

  await conn.end();
}
