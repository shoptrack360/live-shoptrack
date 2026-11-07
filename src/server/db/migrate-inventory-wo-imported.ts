/**
 * migrate-inventory-wo-imported.ts
 *
 * Adds two columns to inventory_tracker:
 *   wo_number    VARCHAR(64) NULL  — WO number from MRP/import
 *   qty_imported INT NOT NULL DEFAULT 0 — permanent count of units received from MRP
 *
 * Uses separate ALTER statements per column with duplicate-column error swallowed,
 * since MySQL < 8.0.3 does not support ADD COLUMN IF NOT EXISTS.
 */
import { db } from './index.js';
import { sql } from 'drizzle-orm';

async function addColumnSafe(ddl: string, label: string): Promise<void> {
  try {
    await db.execute(sql.raw(ddl));
    console.log('[migrate] inventory_tracker: ' + label + ' column added');
  } catch (err) {
    const msg = String(err);
    if (msg.includes('Duplicate column') || msg.includes('1060')) {
      console.log('[migrate] inventory_tracker: ' + label + ' already present, skipping');
    } else {
      throw err;
    }
  }
}

export async function migrateInventoryWoImported(): Promise<void> {
  await addColumnSafe(
    'ALTER TABLE inventory_tracker ADD COLUMN wo_number VARCHAR(64) NULL',
    'wo_number'
  );
  await addColumnSafe(
    'ALTER TABLE inventory_tracker ADD COLUMN qty_imported INT NOT NULL DEFAULT 0',
    'qty_imported'
  );
}
