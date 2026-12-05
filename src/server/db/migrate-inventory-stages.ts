/**
 * Migration: multi-stage inventory flow.
 * Safe to re-run — every ALTER uses IF NOT EXISTS / CREATE TABLE IF NOT EXISTS.
 */
import { getDatabaseCredentials } from './config-gcp.js';
import mysql from 'mysql2/promise';

export async function migrateInventoryStages(): Promise<void> {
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
      console.warn('[migrate] migrateInventoryStages connection error (non-fatal):', err.message);
    });
    const [itCols] = await conn.execute<mysql.RowDataPacket[]>(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'inventory_tracker'
         AND COLUMN_NAME IN ('qty_stock_room','qty_shop','qty_staging','qty_quarantine')`,
      [creds.database],
    );
    const existingItCols = new Set((itCols as mysql.RowDataPacket[]).map((r) => r.COLUMN_NAME as string));
    if (!existingItCols.has('qty_stock_room')) {
      await conn.execute(`ALTER TABLE inventory_tracker ADD COLUMN qty_stock_room INT NOT NULL DEFAULT 0`);
      console.log('✅ inventory_tracker.qty_stock_room added');
    }
    if (!existingItCols.has('qty_shop')) {
      await conn.execute(`ALTER TABLE inventory_tracker ADD COLUMN qty_shop INT NOT NULL DEFAULT 0`);
      console.log('✅ inventory_tracker.qty_shop added');
    }
    if (!existingItCols.has('qty_staging')) {
      await conn.execute(`ALTER TABLE inventory_tracker ADD COLUMN qty_staging INT NOT NULL DEFAULT 0`);
      console.log('✅ inventory_tracker.qty_staging added');
    }
    if (!existingItCols.has('qty_quarantine')) {
      await conn.execute(`ALTER TABLE inventory_tracker ADD COLUMN qty_quarantine INT NOT NULL DEFAULT 0`);
      console.log('✅ inventory_tracker.qty_quarantine added');
    }
    const [riCols] = await conn.execute<mysql.RowDataPacket[]>(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'receiving_inspection'
         AND COLUMN_NAME = 'quantity'`,
      [creds.database],
    );
    if ((riCols as mysql.RowDataPacket[]).length === 0) {
      await conn.execute(`ALTER TABLE receiving_inspection ADD COLUMN quantity INT NOT NULL DEFAULT 1`);
      console.log('✅ receiving_inspection.quantity added');
    }
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS stockroom_movement (
        id            INT AUTO_INCREMENT PRIMARY KEY,
        tenant_id     INT          NOT NULL DEFAULT 1,
        inventory_id  INT          NOT NULL,
        action        VARCHAR(32)  NOT NULL,
        quantity      INT          NOT NULL DEFAULT 0,
        moved_by      VARCHAR(128) NOT NULL,
        date_time     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
        created_at    TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_stockroom_movement_tenant (tenant_id),
        INDEX idx_stockroom_movement_inventory (inventory_id)
      )
    `);
    console.log('✅ stockroom_movement table ready');
  } catch (err) {
    console.warn('[migrate] migrateInventoryStages skipped (non-fatal):', String(err));
  } finally {
    if (conn) conn.end().catch(() => undefined);
  }
}
