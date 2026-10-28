import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets, auditLog } from '../../../db/schema.js';
import { and, eq, isNotNull, ne } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { validatePortalTokenAsync } from '../../../lib/portal-sessions.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { id, status } = req.body;

    if (!id) {
      return res.status(400).json({ error: 'Missing required field: id' });
    }

    // status must be 'IN PROGRESS' (pause) or 'COMPLETE'
    const finalStatus = status === 'IN PROGRESS' ? 'IN PROGRESS' : 'COMPLETE';

    const [existing] = await db
      .select()
      .from(taskTimesheets)
      .where(eq(taskTimesheets.id, Number(id)))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Timesheet record not found' });
    }

    if (existing.dateTimeOut) {
      return res.status(400).json({ error: 'Already clocked out' });
    }

    // ── Pause guard: only one paused row allowed per tech at a time ───────────
    if (finalStatus === 'IN PROGRESS') {
      const rawHeader = req.headers['x-portal-token'];
      const portalToken = Array.isArray(rawHeader) ? rawHeader[0] : (rawHeader ?? '');
      const session = await validatePortalTokenAsync(portalToken);
      const isAdminRole = session ? ['admin', 'system', 'owner'].includes(session.role.toLowerCase()) : false;

      // Determine the identifier to check by — stamp for techs, name for admins
      const checkByStamp = existing.stampNumber && !isAdminRole;

      const alreadyPaused = await db
        .select({ id: taskTimesheets.id })
        .from(taskTimesheets)
        .where(
          and(
            eq(taskTimesheets.tenantId, tenant.id),
            checkByStamp
              ? eq(taskTimesheets.stampNumber, existing.stampNumber)
              : eq(taskTimesheets.name, existing.name),
            eq(taskTimesheets.status, 'IN PROGRESS'),
            isNotNull(taskTimesheets.dateTimeOut),   // already paused
            ne(taskTimesheets.id, Number(id)),        // not this row
          )
        )
        .limit(1);

      if (alreadyPaused.length > 0) {
        return res.status(409).json({
          error: 'You already have a paused task. Resume or complete it before pausing another.',
          code: 'ALREADY_PAUSED',
        });
      }
    }

    const dateTimeOut = new Date();
    const inTime = new Date(existing.dateTimeIn).getTime();
    const currentSegmentMs = dateTimeOut.getTime() - inTime;
    const priorMs = (existing.priorSeconds ?? 0) * 1000;
    const totalMs = currentSegmentMs + priorMs;
    const totalHours = (totalMs / (1000 * 60 * 60)).toFixed(2);

    await db
      .update(taskTimesheets)
      .set({
        dateTimeOut,
        totalHours,
        status: finalStatus,
        // Explicitly flag for QA on completion — makes intent clear and handles
        // any edge case where qaStatus drifted from its DB default.
        ...(finalStatus === 'COMPLETE' ? { qaStatus: 'PENDING_QA' } : {}),
      })
      .where(eq(taskTimesheets.id, Number(id)));

    const [updated] = await db
      .select()
      .from(taskTimesheets)
      .where(eq(taskTimesheets.id, Number(id)))
      .limit(1);

    // ── Audit log — clock-out / pause event ───────────────────────────────────
    try {
      await db.insert(auditLog).values({
        tenantId:   tenant.id,
        username:   existing.name,
        action:     finalStatus === 'COMPLETE' ? 'CLOCK_OUT' : 'CLOCK_PAUSE',
        entityType: 'task_timesheets',
        entityId:   existing.logId,
        newValue:   JSON.stringify({
          aircraftNumber: existing.aircraftNumber,
          taskNumber:     existing.taskNumber,
          totalHours,
          status:         finalStatus,
        }),
        ipAddress:  req.ip ?? null,
        userAgent:  req.headers['user-agent']?.slice(0, 512) ?? null,
      });
    } catch { /* non-fatal */ }

    return res.json(updated);
  } catch (error) {
    return res.status(500).json({ error: 'Clock-out failed', message: String(error) });
  }
}
