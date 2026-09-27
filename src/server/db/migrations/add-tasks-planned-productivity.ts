/**
 * Migration: add planned_productivity column to tasks table
 * Safe to run multiple times (checks column existence first).
 */
import { db } from '../client.js';
import { sql } from 'drizzle-orm';

function extractRows(result: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as Array<Record<string, unknown>>;
  if (Array.isArray(result)) return result as Array<Record<string, unknown>>;
  return ((result as { rows?: unknown[] }).rows ?? []) as Array<Record<string, unknown>>;
}

export async function migrateTasksPlannedProductivity() {
  try {
    const rows = extractRows(
      await db.execute(sql.raw(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME   = 'tasks'
           AND COLUMN_NAME  = 'planned_productivity'`
      ))
    );

    if (rows.length > 0) {
      console.log('[migrate-tasks-pp] planned_productivity already exists — skipping');
      return;
    }

    await db.execute(sql.raw(
      `ALTER TABLE tasks ADD COLUMN planned_productivity INT DEFAULT 85`
    ));
    console.log('[migrate-tasks-pp] ✅ Added planned_productivity column to tasks');
  } catch (err) {
    console.error('[migrate-tasks-pp] Migration failed:', err);
    throw err;
  }
}
