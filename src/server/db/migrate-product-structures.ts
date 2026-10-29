/**
 * Migration: product_structures + ps_records tables
 * Run once — idempotent (CREATE TABLE IF NOT EXISTS).
 */
import { db } from './index.js';
import { sql } from 'drizzle-orm';

export async function migrateProductStructures() {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS product_structures (
      id              INT AUTO_INCREMENT PRIMARY KEY,
      tenant_id       INT NOT NULL DEFAULT 1,
      product_line    VARCHAR(50) NOT NULL,
      aircraft_number VARCHAR(64) NOT NULL,
      model           VARCHAR(64),
      baselined_at    TIMESTAMP NULL,
      baselined_by    VARCHAR(64),
      task_count      INT NOT NULL DEFAULT 0,
      status          VARCHAR(32) NOT NULL DEFAULT 'pending',
      created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY idx_ps_unique (tenant_id, product_line, aircraft_number),
      KEY idx_ps_tenant (tenant_id)
    )
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS ps_records (
      id              INT AUTO_INCREMENT PRIMARY KEY,
      tenant_id       INT NOT NULL DEFAULT 1,
      event_type      VARCHAR(32) NOT NULL,
      product_line    VARCHAR(50),
      aircraft_number VARCHAR(64),
      task_number     VARCHAR(64),
      from_rev        VARCHAR(32),
      to_rev          VARCHAR(32),
      effective_sn    VARCHAR(64),
      task_count      INT,
      snapshot_json   TEXT,
      performed_by    VARCHAR(64),
      notes           VARCHAR(255),
      created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      KEY idx_ps_records_tenant (tenant_id)
    )
  `);

  console.log('[migrate-product-structures] Tables ready.');
}
