/**
 * Migration: add NCR hours tracking columns.
 *
 * task_timesheets:
 *   ncr_number  VARCHAR(32)  NULL  — NCR-26-0001 or RNCR-0001 when mode is shop-ncr / rec-ncr
 *   po_number   VARCHAR(64)  NULL  — populated for Rec NCR rows
 *   kit_number  VARCHAR(64)  NULL  — populated for Rec NCR rows
 *   part_number VARCHAR(64)  NULL  — populated for Rec NCR rows
 *
 * wo_tracker:
 *   ncr_number  VARCHAR(32)  NULL  — reserved for future WO-level NCR linkage
 *
 * Safe to run multiple times (column-exists guard).
 */
import { db } from '../client.js';
import { sql } from 'drizzle-orm';

function extractRows(result: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as Array<Record<string, unknown>>;
  if (Array.isArray(result)) return result as Array<Record<string, unknown>>;
  return ((result as { rows?: unknown[] }).rows ?? []) as Array<Record<string, unknown>>;
}

async function columnExists(table: string, column: string): Promise<boolean> {
  const rows = extractRows(
    await db.execute(sql.raw(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME   = '${table}'
         AND COLUMN_NAME  = '${column}'`
    ))
  );
  return rows.length > 0;
}

export async function migrateNcrHoursColumns() {
  try {
    // ── task_timesheets ───────────────────────────────────────────────────────
    if (!(await columnExists('task_timesheets', 'ncr_number'))) {
      await db.execute(sql.raw(
        `ALTER TABLE task_timesheets ADD COLUMN ncr_number VARCHAR(32) NULL`
      ));
      console.log('[migrate-ncr-hours] ✅ Added ncr_number to task_timesheets');
    } else {
      console.log('[migrate-ncr-hours] task_timesheets.ncr_number already exists — skipping');
    }

    if (!(await columnExists('task_timesheets', 'po_number'))) {
      await db.execute(sql.raw(
        `ALTER TABLE task_timesheets ADD COLUMN po_number VARCHAR(64) NULL`
      ));
      console.log('[migrate-ncr-hours] ✅ Added po_number to task_timesheets');
    } else {
      console.log('[migrate-ncr-hours] task_timesheets.po_number already exists — skipping');
    }

    if (!(await columnExists('task_timesheets', 'kit_number'))) {
      await db.execute(sql.raw(
        `ALTER TABLE task_timesheets ADD COLUMN kit_number VARCHAR(64) NULL`
      ));
      console.log('[migrate-ncr-hours] ✅ Added kit_number to task_timesheets');
    } else {
      console.log('[migrate-ncr-hours] task_timesheets.kit_number already exists — skipping');
    }

    if (!(await columnExists('task_timesheets', 'part_number'))) {
      await db.execute(sql.raw(
        `ALTER TABLE task_timesheets ADD COLUMN part_number VARCHAR(64) NULL`
      ));
      console.log('[migrate-ncr-hours] ✅ Added part_number to task_timesheets');
    } else {
      console.log('[migrate-ncr-hours] task_timesheets.part_number already exists — skipping');
    }

    // ── wo_tracker ────────────────────────────────────────────────────────────
    if (!(await columnExists('wo_tracker', 'ncr_number'))) {
      await db.execute(sql.raw(
        `ALTER TABLE wo_tracker ADD COLUMN ncr_number VARCHAR(32) NULL`
      ));
      console.log('[migrate-ncr-hours] ✅ Added ncr_number to wo_tracker');
    } else {
      console.log('[migrate-ncr-hours] wo_tracker.ncr_number already exists — skipping');
    }

  } catch (err) {
    console.error('[migrate-ncr-hours] Migration failed:', err);
    throw err;
  }
}
