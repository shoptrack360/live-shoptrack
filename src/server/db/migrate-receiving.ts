/**
 * Migration: creates receiving_log table.
 * Safe to re-run — uses IF NOT EXISTS.
 */
import { getDatabaseCredentials } from './config-gcp.js';
import mysql from 'mysql2/promise';

export async function migrateReceiving(): Promise<void> {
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
      console.warn('[migrate] migrateReceiving connection error (non-fatal):', err.message);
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

    try {
      await conn.execute('ALTER TABLE receiving_log MODIFY COLUMN result VARCHAR(16) NOT NULL, MODIFY COLUMN part_number VARCHAR(64) NULL');
      console.log('✅ receiving_log columns result (VARCHAR(16)) and part_number (NULL) successfully altered!');
    } catch (alterErr) {
      console.log('ℹ️ receiving_log alter skipped or already applied:', String(alterErr));
    }
  } catch (err) {
    console.warn('[migrate] migrateReceiving skipped (non-fatal):', String(err));
  } finally {
    if (conn) conn.end().catch(() => undefined);
  }
}
