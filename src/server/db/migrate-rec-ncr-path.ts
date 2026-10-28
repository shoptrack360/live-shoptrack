/**
 * migrate-rec-ncr-path.ts
 *
 * Adds rec_path VARCHAR(8) DEFAULT 'kit' to rec_ncr_forms.
 * Makes kit_number and part_number nullable (one will always be null
 * depending on which path was chosen at creation time).
 *
 * Existing rows: kit_number was always populated, so they stay valid
 * as kit-path records. part_number was also always populated on existing
 * rows — we leave those values in place; the rec_path column tells the
 * UI which one to display.
 *
 * Safe to run multiple times — uses IF NOT EXISTS / MODIFY COLUMN.
 */
import { db } from '../db/index.js';
import { sql } from 'drizzle-orm';

export async function migrateRecNcrPath(): Promise<void> {
  // 1. Add rec_path column
  try {
    await db.execute(sql.raw(`
      ALTER TABLE rec_ncr_forms
      ADD COLUMN IF NOT EXISTS rec_path VARCHAR(8) NOT NULL DEFAULT 'kit'
    `));
  } catch {
    // Already exists — ignore
  }

  // 2. Make kit_number nullable
  try {
    await db.execute(sql.raw(`
      ALTER TABLE rec_ncr_forms
      MODIFY COLUMN kit_number VARCHAR(64) NULL
    `));
  } catch {
    // Already nullable — ignore
  }

  // 3. Make part_number nullable
  try {
    await db.execute(sql.raw(`
      ALTER TABLE rec_ncr_forms
      MODIFY COLUMN part_number VARCHAR(64) NULL
    `));
  } catch {
    // Already nullable — ignore
  }

  console.log('[migrate-rec-ncr-path] done');
}
