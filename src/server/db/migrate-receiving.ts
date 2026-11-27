/**
 * Migration: creates receiving_log table.
 * Safe to re-run — uses IF NOT EXISTS.
 */
import { getDatabaseCredentials } from './config-gcp.js';
import mysql from 'mysql2/promise';

export async function migrateReceiving(): Promise<void> {
  const creds = getDatabaseCredentials();
  const conn = await mysql.createConnection({
    host: creds.host,
    port: creds.port,
    user: creds.user,
    password: creds.password,
    database: creds.database,
    ssl: { rejectUnauthorized: false },
  });

  await conn.execute(`
    CREATE TABLE IF NOT EXISTS receiving_log (
      id               INT AUTO_INCREMENT PRIMARY KEY,
      log_id           VARCHAR(64)  NOT NULL UNIQUE,
      inspector_name   VARCHAR(128) NOT NULL,
      inspector_stamp  VARCHAR(32)  NOT NULL,
      po_number        VARCHAR(64)  NOT NULL,
      kit_number       VARCHAR(64)  NULL,
      part_number      VARCHAR(64)  NOT NULL,
      part_description VARCHAR(255) NULL,
      quantity         INT          NOT NULL DEFAULT 1,
      lot_number       VARCHAR(64)  NULL,
      serial_number    VARCHAR(64)  NULL,
      condition_notes  TEXT         NULL,
      result           VARCHAR(8)   NOT NULL,
      rncr_number      VARCHAR(32)  NULL,
      created_at       TIMESTAMP    DEFAULT CURRENT_TIMESTAMP
    )
  `);
  console.log('✅ receiving_log table ready.');

  await conn.end();
}
