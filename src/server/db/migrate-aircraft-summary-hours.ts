/**
 * Migration: add total_actual_hours, total_rework_hours, total_planned_hours
 * to aircraft_summary.
 *
 * These three columns are required by the Looker Studio report for hours-based
 * KPIs (actual vs planned, rework ratio).  All three default to 0 so existing
 * rows are non-null immediately after the ALTER TABLE runs.
 *
 * Safe to run multiple times — information_schema pre-check skips the ALTER
 * if all three columns already exist.
 */

import { db } from './client.js';
import { sql } from 'drizzle-orm';

function extractRows(result: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as Array<Record<string, unknown>>;
  if (Array.isArray(result)) return result as Array<Record<string, unknown>>;
  return ((result as { rows?: unknown[] }).rows ?? []) as Array<Record<string, unknown>>;
}

export async function migrateAircraftSummaryHours(): Promise<void> {
  try {
    // Check which of the three columns are already present
    const checkRows = extractRows(await db.execute(sql.raw(
      `SELECT COLUMN_NAME
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME   = 'aircraft_summary'
         AND COLUMN_NAME  IN ('total_actual_hours', 'total_rework_hours', 'total_planned_hours')`
    )));

    const existing = new Set(checkRows.map((r) => String(r['COLUMN_NAME'] ?? r['column_name'] ?? '')));

    const toAdd: string[] = [];
    if (!existing.has('total_actual_hours'))  toAdd.push('ADD COLUMN total_actual_hours  DECIMAL(10,2) NOT NULL DEFAULT 0');
    if (!existing.has('total_rework_hours'))  toAdd.push('ADD COLUMN total_rework_hours  DECIMAL(10,2) NOT NULL DEFAULT 0');
    if (!existing.has('total_planned_hours')) toAdd.push('ADD COLUMN total_planned_hours DECIMAL(10,2) NOT NULL DEFAULT 0');

    if (toAdd.length === 0) {
      console.log('[migrate-aircraft-summary-hours] all three hour columns already present — skipping');
      return;
    }

    await db.execute(sql.raw(`ALTER TABLE aircraft_summary ${toAdd.join(', ')}`));
    console.log(`[migrate-aircraft-summary-hours] added: ${toAdd.map((s) => s.split(' ')[2]).join(', ')}`);
  } catch (err) {
    console.error('[migrate-aircraft-summary-hours] failed:', String(err));
  }
}
