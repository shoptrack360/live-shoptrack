/**
 * Migration: add photo_url column to qa_inspections.
 * Safe to run multiple times.
 */
import { db } from './client.js';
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

export async function migrateQaPhoto() {
  try {
    if (!(await columnExists('qa_inspections', 'photo_url'))) {
      await db.execute(sql.raw(
        `ALTER TABLE qa_inspections ADD COLUMN photo_url VARCHAR(512) NULL`
      ));
      console.log('[migrate-qa-photo] ✅ Added photo_url to qa_inspections');
    } else {
      console.log('[migrate-qa-photo] photo_url already exists — skipping');
    }
  } catch (err) {
    console.error('[migrate-qa-photo] Migration failed:', err);
    throw err;
  }
}
