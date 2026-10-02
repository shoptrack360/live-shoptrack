/**
 * Migration: add promise_delivery_date to aircraft table
 *
 * The delivery date is a client-supplied contracted delivery date per aircraft S/N.
 * It is stored on the aircraft registry row so it flows through to BQ via Datastream
 * and can be used in Looker Studio delivery schedule charts.
 *
 * Format: MM-DD-YYYY (varchar 16) — nullable, no default.
 */

import { db } from './client.js';
import { sql } from 'drizzle-orm';

function extractRows(result: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as Array<Record<string, unknown>>;
  if (Array.isArray(result)) return result as Array<Record<string, unknown>>;
  return ((result as { rows?: unknown[] }).rows ?? []) as Array<Record<string, unknown>>;
}

export async function migrateAircraftDeliveryDate(): Promise<void> {
  try {
    const checkRows = extractRows(await db.execute(sql.raw(
      `SELECT COUNT(*) AS cnt
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME   = 'aircraft'
         AND COLUMN_NAME  = 'promise_delivery_date'`
    )));
    const cnt = Number((checkRows[0] as Record<string, unknown> | undefined)?.cnt ?? 0);

    if (cnt > 0) {
      console.log('[migrate-aircraft-delivery-date] promise_delivery_date already present — skipping');
      return;
    }

    await db.execute(sql.raw(
      `ALTER TABLE aircraft ADD COLUMN promise_delivery_date VARCHAR(16) NULL DEFAULT NULL`
    ));
    console.log('[migrate-aircraft-delivery-date] promise_delivery_date column added successfully');
  } catch (err) {
    console.error('[migrate-aircraft-delivery-date] failed:', String(err));
  }
}
