/**
 * Active Session Guard
 * ─────────────────────────────────────────────────────────────────────────────
 * Rule: A user (identified by stampNumber) may have AT MOST ONE active clock-in
 * at any time across all three tracking surfaces:
 *   • task_timesheets  (Task Work, Shop NCR, Rec NCR)
 *   • indirect_hours   (Indirect Hours)
 *   • wo_tracker       (WO Tracker)
 *
 * "Active" means status = 'ACTIVE' OR (status = 'IN PROGRESS' AND dateTimeOut IS NULL).
 * IN PROGRESS with a dateTimeOut already set is a paused/closed row — slot is free.
 * COMPLETE rows are always closed — slot is free.
 *
 * Returns null when the user is free to clock in.
 * Returns a ConflictInfo object when blocked — the caller should respond 409.
 */

import { db } from '../db/index.js';
import { sql } from 'drizzle-orm';

export interface ConflictInfo {
  module: 'timesheet' | 'indirect' | 'wo-tracker';
  label: string;          // human-readable description of what they're clocked into
  logId: string;
  status: string;
}

function extractRows(result: unknown): Record<string, unknown>[] {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as Record<string, unknown>[];
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  return (result as { rows?: Record<string, unknown>[] }).rows ?? [];
}

export async function checkActiveSessions(
  tenantId: number,
  stampNumber: string,
): Promise<ConflictInfo | null> {
  const safeStamp = stampNumber.trim().replace(/'/g, "''");

  // ── 1. task_timesheets ────────────────────────────────────────────────────
  // Active = IN PROGRESS with no dateTimeOut (not yet paused/closed)
  const tsResult = await db.execute(sql.raw(
    `SELECT log_id, name, aircraft_number, task_number, ncr_number, status
     FROM task_timesheets
     WHERE tenant_id = ${tenantId}
       AND stamp_number = '${safeStamp}'
       AND status = 'IN PROGRESS'
       AND date_time_out IS NULL
     ORDER BY id DESC
     LIMIT 1`
  )) as unknown;

  const tsRows = extractRows(tsResult);
  if (tsRows.length > 0) {
    const r = tsRows[0];
    const ncrNum = r['ncr_number'] as string | null;
    const task   = r['task_number'] as string | null;
    const acft   = r['aircraft_number'] as string | null;

    let label: string;
    if (ncrNum) {
      label = `NCR ${ncrNum}`;
    } else if (acft && task) {
      label = `Task ${task} on S/N ${acft}`;
    } else {
      label = `Task ${task ?? '—'}`;
    }

    return {
      module: 'timesheet',
      label,
      logId: r['log_id'] as string,
      status: r['status'] as string,
    };
  }

  // ── 2. indirect_hours ─────────────────────────────────────────────────────
  const indResult = await db.execute(sql.raw(
    `SELECT log_id, category, status
     FROM indirect_hours
     WHERE tenant_id = ${tenantId}
       AND stamp_number = '${safeStamp}'
       AND status = 'IN PROGRESS'
       AND date_time_out IS NULL
     ORDER BY id DESC
     LIMIT 1`
  )) as unknown;

  const indRows = extractRows(indResult);
  if (indRows.length > 0) {
    const r = indRows[0];
    return {
      module: 'indirect',
      label: `Indirect — ${r['category'] as string}`,
      logId: r['log_id'] as string,
      status: r['status'] as string,
    };
  }

  // ── 3. wo_tracker ─────────────────────────────────────────────────────────
  const woResult = await db.execute(sql.raw(
    `SELECT log_id, work_order_number, step_number, status
     FROM wo_tracker
     WHERE tenant_id = ${tenantId}
       AND stamp_number = '${safeStamp}'
       AND status = 'IN PROGRESS'
       AND date_time_out IS NULL
     ORDER BY id DESC
     LIMIT 1`
  )) as unknown;

  const woRows = extractRows(woResult);
  if (woRows.length > 0) {
    const r = woRows[0];
    return {
      module: 'wo-tracker',
      label: `WO ${r['work_order_number'] as string} Step ${r['step_number'] as string}`,
      logId: r['log_id'] as string,
      status: r['status'] as string,
    };
  }

  return null;
}

/**
 * Name-based active session guard — used for admin/system/owner roles that
 * have no stampNumber. Checks task_timesheets, indirect_hours, and wo_tracker
 * for any active (IN PROGRESS + dateTimeOut IS NULL) row belonging to this name.
 */
export async function checkActiveSessionsByName(
  tenantId: number,
  name: string,
): Promise<ConflictInfo | null> {
  const safeName = name.trim().toLowerCase().replace(/'/g, "''");

  // ── 1. task_timesheets ────────────────────────────────────────────────────
  const tsResult = await db.execute(sql.raw(
    `SELECT log_id, aircraft_number, task_number, ncr_number, status
     FROM task_timesheets
     WHERE tenant_id = ${tenantId}
       AND LOWER(name) = '${safeName}'
       AND status = 'IN PROGRESS'
       AND date_time_out IS NULL
     ORDER BY id DESC
     LIMIT 1`
  )) as unknown;

  const tsRows = extractRows(tsResult);
  if (tsRows.length > 0) {
    const r = tsRows[0];
    const ncrNum = r['ncr_number'] as string | null;
    const task   = r['task_number'] as string | null;
    const acft   = r['aircraft_number'] as string | null;
    const label  = ncrNum ? `NCR ${ncrNum}` : (acft && task ? `Task ${task} on S/N ${acft}` : `Task ${task ?? '—'}`);
    return { module: 'timesheet', label, logId: r['log_id'] as string, status: r['status'] as string };
  }

  // ── 2. indirect_hours ─────────────────────────────────────────────────────
  const indResult = await db.execute(sql.raw(
    `SELECT log_id, category, status
     FROM indirect_hours
     WHERE tenant_id = ${tenantId}
       AND LOWER(name) = '${safeName}'
       AND status = 'IN PROGRESS'
       AND date_time_out IS NULL
     ORDER BY id DESC
     LIMIT 1`
  )) as unknown;

  const indRows = extractRows(indResult);
  if (indRows.length > 0) {
    const r = indRows[0];
    return { module: 'indirect', label: `Indirect — ${r['category'] as string}`, logId: r['log_id'] as string, status: r['status'] as string };
  }

  // ── 3. wo_tracker ─────────────────────────────────────────────────────────
  const woResult = await db.execute(sql.raw(
    `SELECT log_id, work_order_number, step_number, status
     FROM wo_tracker
     WHERE tenant_id = ${tenantId}
       AND LOWER(name) = '${safeName}'
       AND status = 'IN PROGRESS'
       AND date_time_out IS NULL
     ORDER BY id DESC
     LIMIT 1`
  )) as unknown;

  const woRows = extractRows(woResult);
  if (woRows.length > 0) {
    const r = woRows[0];
    return { module: 'wo-tracker', label: `WO ${r['work_order_number'] as string} Step ${r['step_number'] as string}`, logId: r['log_id'] as string, status: r['status'] as string };
  }

  return null;
}
