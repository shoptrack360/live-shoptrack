/**
 * migrate-ncr-origin.ts
 *
 * Adds ncr_origin VARCHAR(32) DEFAULT 'aircraft_work' to ncr_workflow.
 * Makes task_number nullable (was NOT NULL).
 * Safe to run multiple times — uses IF NOT EXISTS / MODIFY COLUMN.
 *
 * Called from src/server/entry.ts at startup.
 */
import { db } from '../db/index.js';
import { sql } from 'drizzle-orm';

export async function migrateNcrOrigin(): Promise<void> {
  try {
    // Add ncr_origin column if it doesn't exist
    await db.execute(sql.raw(`
      ALTER TABLE ncr_workflow
      ADD COLUMN IF NOT EXISTS ncr_origin VARCHAR(32) NOT NULL DEFAULT 'aircraft_work'
    `));
  } catch {
    // Column may already exist — ignore
  }

  try {
    // Make task_number nullable (existing rows keep their values)
    await db.execute(sql.raw(`
      ALTER TABLE ncr_workflow
      MODIFY COLUMN task_number VARCHAR(64) NULL
    `));
  } catch {
    // Already nullable — ignore
  }

  console.log('[migrate-ncr-origin] done');
}
