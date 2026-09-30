/**
 * Adds inv_shop and inv_staging columns to aircraft_summary if missing.
 * Safe to run multiple times (information_schema pre-check).
 */
import { db } from './client.js';
import { sql } from 'drizzle-orm';

export async function migrateInventorySummaryCols(): Promise<void> {
  try {
    const [rows] = await db.execute(sql.raw(`
      SELECT COLUMN_NAME FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME   = 'aircraft_summary'
        AND COLUMN_NAME IN ('inv_shop','inv_staging')
    `)) as unknown as [Array<{ COLUMN_NAME: string }>];

    const existing = new Set(rows.map((r) => r.COLUMN_NAME));

    if (!existing.has('inv_shop')) {
      await db.execute(sql.raw(
        `ALTER TABLE aircraft_summary ADD COLUMN inv_shop INT NOT NULL DEFAULT 0`
      ));
      console.log('[migrate] aircraft_summary: added inv_shop');
    }
    if (!existing.has('inv_staging')) {
      await db.execute(sql.raw(
        `ALTER TABLE aircraft_summary ADD COLUMN inv_staging INT NOT NULL DEFAULT 0`
      ));
      console.log('[migrate] aircraft_summary: added inv_staging');
    }
  } catch (err) {
    console.error('[migrate] migrateInventorySummaryCols failed:', err);
  }
}
