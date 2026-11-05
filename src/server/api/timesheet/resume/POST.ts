/**
 * POST /api/timesheet/resume
 *
 * Resumes a PAUSED (IN PROGRESS, dateTimeOut set) timesheet row.
 * Unlike /clock-in, this endpoint intentionally skips the active-session guard
 * so a user can resume a paused task even while another session is active.
 *
 * Body: { pausedRowId: number }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets, auditLog } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

function generateLogId(): string {
  const now = new Date();
  const ts = now.toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  const rand = Math.floor(Math.random() * 9000) + 1000;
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

    // Audit log
    try {
      await db.insert(auditLog).values({
        tenantId:  tenant.id,
        action:    'TIMESHEET_RESUME',
        entityType: 'task_timesheet',
        entityId:  String(insertId),
        performedBy: paused.name,
        details:   JSON.stringify({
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
