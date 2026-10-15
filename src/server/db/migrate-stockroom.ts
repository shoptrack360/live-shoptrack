/**
 * Migration: creates stockroom_inventory and stockroom_movements tables,
 * and adds stocked_at column to receiving_log.
 * Safe to re-run — uses IF NOT EXISTS / ADD COLUMN IF NOT EXISTS.
 */
import { getDatabaseCredentials } from './config.js';
import mysql from 'mysql2/promise';

export async function migrateStockroom(): Promise<void> {
  const creds = getDatabaseCredentials();
  const conn = await mysql.createConnection({
    host: creds.host,
    port: creds.port,
    user: creds.user,
    password: creds.password,
    database: creds.database,
    ssl: { rejectUnauthorized: false },
  });

  // ── stockroom_inventory ────────────────────────────────────────────────────
  await conn.execute(`
    CREATE TABLE IF NOT EXISTS stockroom_inventory (
      id                INT          AUTO_INCREMENT PRIMARY KEY,
      tenant_id         INT          NOT NULL DEFAULT 1,
      part_number       VARCHAR(64)  NOT NULL,
      kit_number        VARCHAR(64)  NULL,
      part_description  VARCHAR(255) NULL,
      quantity_on_hand  INT          NOT NULL DEFAULT 0,
      reorder_threshold INT          NOT NULL DEFAULT 3,
      location          VARCHAR(128) NULL,
      updated_at        TIMESTAMP    DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      created_at        TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_stockroom_inventory_tenant (tenant_id),
      UNIQUE KEY uq_stockroom_inventory_part (tenant_id, part_number)
    )
  `);
  console.log('✅ stockroom_inventory table ready.');

  // ── stockroom_movements ────────────────────────────────────────────────────
  await conn.execute(`
    CREATE TABLE IF NOT EXISTS stockroom_movements (
      id               INT          AUTO_INCREMENT PRIMARY KEY,
      tenant_id        INT          NOT NULL DEFAULT 1,
      part_number      VARCHAR(64)  NOT NULL,
      kit_number       VARCHAR(64)  NULL,
      movement_type    VARCHAR(16)  NOT NULL,
      quantity         INT          NOT NULL,
      quantity_after   INT          NOT NULL,
      reference_po     VARCHAR(64)  NULL,
      reference_ri_id  VARCHAR(64)  NULL,
      reference_wo     VARCHAR(64)  NULL,
      reference_task   VARCHAR(64)  NULL,
      reference_ac_sn  VARCHAR(64)  NULL,
      performed_by     VARCHAR(128) NOT NULL,
      notes            VARCHAR(512) NULL,
      created_at       TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_stockroom_movements_tenant  (tenant_id),
      INDEX idx_stockroom_movements_part    (tenant_id, part_number),
      INDEX idx_stockroom_movements_created (created_at)
    )
  `);
  console.log('✅ stockroom_movements table ready.');

  // ── stocked_at on receiving_log ────────────────────────────────────────────
  // MySQL doesn't support IF NOT EXISTS on ADD COLUMN, so we check first.
  const [cols] = await conn.execute<mysql.RowDataPacket[]>(`
    SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME   = 'receiving_log'
      AND COLUMN_NAME  = 'stocked_at'
  `);
  if ((cols as mysql.RowDataPacket[]).length === 0) {
    await conn.execute(`ALTER TABLE receiving_log ADD COLUMN stocked_at TIMESTAMP NULL`);
    console.log('✅ receiving_log.stocked_at column added.');
  } else {
    console.log('✅ receiving_log.stocked_at already exists.');
  }

  // ── tenant_id on receiving_log (backfill if missing) ──────────────────────
  const [tenantCols] = await conn.execute<mysql.RowDataPacket[]>(`
    SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME   = 'receiving_log'
      AND COLUMN_NAME  = 'tenant_id'
  `);
  if ((tenantCols as mysql.RowDataPacket[]).length === 0) {
    await conn.execute(`ALTER TABLE receiving_log ADD COLUMN tenant_id INT NOT NULL DEFAULT 1 AFTER id`);
    console.log('✅ receiving_log.tenant_id column added.');
  }

  await conn.end();
}
