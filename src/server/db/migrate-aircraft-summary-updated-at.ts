/**
 * Migration: add updated_at to aircraft_summary
 *
 * aircraft_summary rows are updated in-place (UPSERT) whenever NCR counts,
 * inventory buckets, or productivity values change.  The BQ sync watermark
 * only advances on created_at, so those in-place updates were never picked up.
 *
 * This migration adds:
 *   updated_at  TIMESTAMP  DEFAULT CURRENT_TIMESTAMP  ON UPDATE CURRENT_TIMESTAMP
 *
 * After this runs, the BQ sync query for aircraft_summary is switched to
 * `WHERE updated_at > ?` so every row change reaches Looker Studio within
 * the next 15-minute refresh cycle.
 */

import { db } from './client.js';
import { sql } from 'drizzle-orm';

function extractRows(result: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as Array<Record<string, unknown>>;
  if (Array.isArray(result)) return result as Array<Record<string, unknown>>;
  return ((result as { rows?: unknown[] }).rows ?? []) as Array<Record<string, unknown>>;
}

export async function migrateAircraftSummaryUpdatedAt(): Promise<void> {
  try {
    // Use information_schema pre-check — same pattern as migrate-tenants.ts
    const checkRows = extractRows(await db.execute(sql.raw(
      `SELECT COUNT(*) AS cnt
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME   = 'aircraft_summary'
         AND COLUMN_NAME  = 'updated_at'`
    )));
    const cnt = Number((checkRows[0] as Record<string, unknown> | undefined)?.cnt ?? 0);

    if (cnt > 0) {
      console.log('[migrate-aircraft-summary-updated-at] updated_at already present — skipping');
      return;
    }

    await db.execute(sql.raw(
      `ALTER TABLE aircraft_summary ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`
    ));
    console.log('[migrate-aircraft-summary-updated-at] updated_at column added successfully');
  } catch (err) {
    console.error('[migrate-aircraft-summary-updated-at] failed:', String(err));
  }
}
