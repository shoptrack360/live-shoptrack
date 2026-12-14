/**
 * POST /api/timesheet/resume
 *
 * Resumes a PAUSED (IN PROGRESS, dateTimeOut set) timesheet row by inserting a
 * new active row that carries forward the accumulated prior_seconds.
 *
 * The active-session guard runs before the insert: if the user already has
 * another active (non-paused) session, the resume is blocked with 409.
 * This prevents two simultaneous active cards for the same user.
 *
 * Body: { pausedRowId: number }
 */
import { randomInt } from 'crypto';
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets, auditLog } from '../../../db/schema.js';
import { eq, and, sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { checkActiveSessions, checkActiveSessionsByName } from '../../../lib/active-session-guard.js';

function generateLogId(): string {
  const now = new Date();
  const ts = now.toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  const rand = randomInt(1000, 10000);
  return `LOG-${ts}-${rand}`;
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const pausedRowId = Number(req.body.pausedRowId);

    if (!pausedRowId || isNaN(pausedRowId)) {
      return res.status(400).json({ error: 'Missing required field: pausedRowId' });
    }

    // Fetch the paused row — must belong to this tenant and be IN PROGRESS with a dateTimeOut
    const [paused] = await db
      .select()
      .from(taskTimesheets)
      .where(
        and(
          eq(taskTimesheets.id, pausedRowId),
          eq(taskTimesheets.tenantId, tenant.id),
          eq(taskTimesheets.status, 'IN PROGRESS'),
        )
      )
      .limit(1);

    if (!paused) {
      return res.status(404).json({ error: 'Paused session not found or already active.' });
    }

    if (!paused.dateTimeOut) {
      return res.status(409).json({ error: 'This session is already active (not paused).' });
    }

    // ── Active-session guard ──────────────────────────────────────────────────
    // Resume inserts a new active row — block it if the user already has another
    // active (non-paused) session running. This prevents two simultaneous cards.
    const stampNumber = paused.stampNumber?.trim() ?? '';
    if (stampNumber) {
      // Exclude the paused row itself from the conflict check — it has a
      // dateTimeOut set so the guard won't see it, but be explicit for clarity.
      const conflict = await checkActiveSessions(tenant.id, stampNumber);
      if (conflict) {
        return res.status(409).json({
          error: `You are currently clocked in to ${conflict.label}. Please clock out before resuming this task.`,
          code: 'ALREADY_CLOCKED_IN',
          conflict,
        });
      }
    } else {
      // Admin/system/owner: guard by name
      const conflict = await checkActiveSessionsByName(tenant.id, paused.name);
      if (conflict) {
        return res.status(409).json({
          error: `You are currently clocked in to ${conflict.label}. Please clock out before resuming this task.`,
          code: 'ALREADY_CLOCKED_IN',
          conflict,
        });
      }
    }

    // Accumulate elapsed seconds from the paused segment
    const segMs = new Date(paused.dateTimeOut).getTime() - new Date(paused.dateTimeIn).getTime();
    const segSeconds = Math.max(0, Math.floor(segMs / 1000));
    const accumulatedPriorSeconds = (paused.priorSeconds ?? 0) + segSeconds;

    const logId = generateLogId();
    const dateTimeIn = new Date();

    const result = await db.insert(taskTimesheets).values({
      tenantId:       tenant.id,
      logId,
      name:           paused.name,
      stampNumber:    paused.stampNumber,
      aircraftNumber: paused.aircraftNumber,
      taskNumber:     paused.taskNumber,
      taskRevLevel:   paused.taskRevLevel ?? null,
      workOrder:      paused.workOrder ?? null,
      rework:         paused.rework,
      ncrNumber:      paused.ncrNumber ?? null,
      poNumber:       paused.poNumber ?? null,
      kitNumber:      paused.kitNumber ?? null,
      partNumber:     paused.partNumber ?? null,
      dateTimeIn,
      priorSeconds:   accumulatedPriorSeconds,
      status:         'IN PROGRESS',
    });

    const insertId = Number(result[0].insertId);
    const [row] = await db
      .select()
      .from(taskTimesheets)
      .where(eq(taskTimesheets.id, insertId))
      .limit(1);

    // Retire the old paused row so it no longer appears in the paused panel.
    // Mark it COMPLETE with the same dateTimeOut it already has — the elapsed
    // time was already accumulated into priorSeconds on the new active row.
    await db.execute(sql.raw(
      `UPDATE task_timesheets SET status = 'COMPLETE' WHERE id = ${pausedRowId} AND tenant_id = ${tenant.id}`
    ));

    // Audit log
    try {
      await db.insert(auditLog).values({
        tenantId:  tenant.id,
        username:  paused.name,
        action:    'TIMESHEET_RESUME',
        entityType: 'task_timesheet',
        entityId:  String(insertId),
        newValue:  JSON.stringify({
          logId,
          aircraftNumber: paused.aircraftNumber,
          taskNumber:     paused.taskNumber,
          resumedFromId:  pausedRowId,
          priorSeconds:   accumulatedPriorSeconds,
        }),
      });
    } catch { /* non-fatal */ }

    return res.status(201).json(row);
  } catch (err) {
    return res.status(500).json({ error: 'Resume failed', message: String(err) });
  }
}
