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

export async function migrateAircraftSummaryUpdatedAt(): Promise<void> {
  try {
    // Add updated_at if it doesn't exist yet
    await db.execute(sql`
      ALTER TABLE aircraft_summary
      ADD COLUMN IF NOT EXISTS updated_at
        TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    `);
    console.log('[migrate-aircraft-summary-updated-at] updated_at column ready');
  } catch (err) {
    console.error('[migrate-aircraft-summary-updated-at] failed:', String(err));
  }
}
