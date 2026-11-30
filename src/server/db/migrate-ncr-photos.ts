/**
 * Migration: add photo_urls column to ncr_workflow.
 * Stores a JSON array of photo URLs captured at Step 1.
 * Safe to run multiple times.
 */
import { db } from './index.js';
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

async function tableExists(table: string): Promise<boolean> {
  const rows = extractRows(
    await db.execute(sql.raw(
      `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME   = '${table}'`
    ))
  );
  return rows.length > 0;
}

export async function migrateNcrPhotos() {
  try {
    if (!(await tableExists('ncr_workflow'))) {
      console.log('[migrate-ncr-photos] ncr_workflow table not found — skipping (will run after NCR tables are created)');
      return;
    }
    if (!(await columnExists('ncr_workflow', 'photo_urls'))) {
      await db.execute(sql.raw(
        `ALTER TABLE ncr_workflow ADD COLUMN photo_urls TEXT NULL`
      ));
      console.log('[migrate-ncr-photos] ✅ Added photo_urls to ncr_workflow');
    } else {
      console.log('[migrate-ncr-photos] photo_urls already exists — skipping');
    }
  } catch (err) {
    console.error('[migrate-ncr-photos] Migration failed (non-fatal):', err);
    // Non-fatal — server continues startup
  }
}
