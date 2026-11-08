import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets, auditLog, taskPlanning } from '../../../db/schema.js';
import { and, eq, isNotNull, isNull, ne } from 'drizzle-orm';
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

    // A paused row (IN PROGRESS + dateTimeOut set) can be finalized as COMPLETE.
    // Trying to re-pause an already-paused row is a no-op — reject it.
    const isPaused = existing.status === 'IN PROGRESS' && !!existing.dateTimeOut;
    if (existing.dateTimeOut && !isPaused) {
      return res.status(400).json({ error: 'Already clocked out' });
    }
    if (isPaused && finalStatus === 'IN PROGRESS') {
      return res.status(400).json({ error: 'Already paused' });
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

    // For a paused row being completed: keep the existing dateTimeOut and totalHours
    // (they were already set correctly at pause time, including priorSeconds accumulation).
    const dateTimeOut = isPaused ? new Date(existing.dateTimeOut!) : new Date();
    const inTime = new Date(existing.dateTimeIn).getTime();
    const currentSegmentMs = dateTimeOut.getTime() - inTime;
    const priorMs = (existing.priorSeconds ?? 0) * 1000;
    const totalMs = currentSegmentMs + priorMs;
    const totalHours = isPaused
      ? (existing.totalHours ?? (totalMs / (1000 * 60 * 60)).toFixed(2))
      : (totalMs / (1000 * 60 * 60)).toFixed(2);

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

    // ── Sync task_planning.status on COMPLETE ─────────────────────────────────
    // task_planning is the source read by metrics/summary for task completion counts.
    // The clock-out handler is the only place that marks a task COMPLETE, so we
    // update task_planning.status here to keep the dashboard counts accurate.
    // Only applies to standard tasks (aircraftNumber + taskNumber) — NCR modes
    // don't have a corresponding task_planning row.
    if (finalStatus === 'COMPLETE' && existing.aircraftNumber && existing.taskNumber) {
      const isNcrMode = existing.ncrNumber !== null && existing.ncrNumber !== '';
      if (!isNcrMode) {
        try {
          await db
            .update(taskPlanning)
            .set({ status: 'Completed' })
            .where(
              and(
                eq(taskPlanning.tenantId, tenant.id),
                eq(taskPlanning.aircraftNumber, existing.aircraftNumber),
                eq(taskPlanning.taskNumber, existing.taskNumber),
              )
            );
        } catch (syncErr) {
          // Non-fatal — don't fail the clock-out if the planning sync fails
          console.error('[clock-out] task_planning status sync failed:', String(syncErr));
        }
      }
    }

    // ── Multi-tech auto-close: clock out all other open entries for this task ─
    // Rule: when the first tech completes a task, every other tech still clocked
    // in on the same task is automatically clocked out at the same timestamp.
    // Match key depends on mode:
    //   shop-ncr / rec-ncr → ncrNumber + tenantId
    //   standard task      → aircraftNumber + taskNumber + tenantId
    // Pause (IN PROGRESS) does NOT trigger auto-close — only COMPLETE does.
    let autoClosedCount = 0;
    if (finalStatus === 'COMPLETE') {
      try {
        // Determine match key from the row we just closed
        const isNcrMode = existing.ncrNumber !== null && existing.ncrNumber !== '';

        // Find all other open (no dateTimeOut) rows for the same task
        const otherOpen = await db
          .select()
          .from(taskTimesheets)
          .where(
            and(
              eq(taskTimesheets.tenantId, tenant.id),
              isNull(taskTimesheets.dateTimeOut),
              ne(taskTimesheets.id, Number(id)),
              isNcrMode
                ? eq(taskTimesheets.ncrNumber, existing.ncrNumber!)
                : and(
                    eq(taskTimesheets.aircraftNumber, existing.aircraftNumber),
                    eq(taskTimesheets.taskNumber, existing.taskNumber),
                  ),
            )
          );

        for (const other of otherOpen) {
          const otherInTime = new Date(other.dateTimeIn).getTime();
          const otherSegmentMs = dateTimeOut.getTime() - otherInTime;
          const otherPriorMs = (other.priorSeconds ?? 0) * 1000;
          const otherTotalMs = otherSegmentMs + otherPriorMs;
          const otherTotalHours = (otherTotalMs / (1000 * 60 * 60)).toFixed(2);

          await db
            .update(taskTimesheets)
            .set({
              dateTimeOut,          // same timestamp as the triggering clock-out
              totalHours: otherTotalHours,
              status: 'COMPLETE',
              qaStatus: 'PENDING_QA',
            })
            .where(eq(taskTimesheets.id, other.id));

          // Audit each auto-close
          try {
            await db.insert(auditLog).values({
              tenantId:   tenant.id,
              username:   other.name,
              action:     'CLOCK_OUT_AUTO',
              entityType: 'task_timesheets',
              entityId:   other.logId,
              newValue:   JSON.stringify({
                aircraftNumber:   other.aircraftNumber,
                taskNumber:       other.taskNumber,
                totalHours:       otherTotalHours,
                status:           'COMPLETE',
                autoClosedBy:     existing.name,
                autoClosedReason: 'first-tech-complete',
              }),
              ipAddress:  req.ip ?? null,
              userAgent:  req.headers['user-agent']?.slice(0, 512) ?? null,
            });
          } catch { /* non-fatal */ }

          autoClosedCount++;
        }
      } catch (autoErr) {
        // Non-fatal — log but don't fail the primary clock-out response
        console.error('[clock-out] Auto-close failed:', String(autoErr));
      }
    }

    return res.json({ ...updated, autoClosedCount });
  } catch (error) {
    return res.status(500).json({ error: 'Clock-out failed', message: String(error) });
  }
}
