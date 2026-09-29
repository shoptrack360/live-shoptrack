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

export async function migrateAircraftSummaryUpdatedAt(): Promise<void> {
  try {
    // Check if the column already exists before attempting to add it
    const [rows] = await (db.$client as import('mysql2/promise').Pool).execute(
      `SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'aircraft_summary' AND COLUMN_NAME = 'updated_at'`
    ) as [Array<{ cnt: number }>, unknown];

    if (rows[0]?.cnt > 0) {
      console.log('[migrate-aircraft-summary-updated-at] updated_at already present — skipping');
      return;
    }

    await (db.$client as import('mysql2/promise').Pool).execute(
      `ALTER TABLE aircraft_summary ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`
    );
    console.log('[migrate-aircraft-summary-updated-at] updated_at column added');
  } catch (err) {
    console.error('[migrate-aircraft-summary-updated-at] failed:', String(err));
  }
}
