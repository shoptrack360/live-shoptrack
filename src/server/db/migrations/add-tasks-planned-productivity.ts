/**
 * Migration: add planned_productivity column to tenants table (global benchmark).
 * Also removes the mistakenly-added planned_productivity from tasks if present.
 * Safe to run multiple times.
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

export async function migrateTasksPlannedProductivity() {
  try {
    // 1. Add planned_productivity to tenants (global benchmark, default 85)
    if (!(await columnExists('tenants', 'planned_productivity'))) {
      await db.execute(sql.raw(
        `ALTER TABLE tenants ADD COLUMN planned_productivity INT NOT NULL DEFAULT 85`
      ));
      console.log('[migrate-pp] ✅ Added planned_productivity to tenants');
    } else {
      console.log('[migrate-pp] tenants.planned_productivity already exists — skipping');
    }

    // 2. Remove the mistakenly-added column from tasks (if it was applied)
    if (await columnExists('tasks', 'planned_productivity')) {
      await db.execute(sql.raw(
        `ALTER TABLE tasks DROP COLUMN planned_productivity`
      ));
      console.log('[migrate-pp] ✅ Removed planned_productivity from tasks (moved to tenants)');
    }
  } catch (err) {
    console.error('[migrate-pp] Migration failed:', err);
    throw err;
  }
}
