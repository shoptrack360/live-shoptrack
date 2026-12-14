/**
 * PATCH /api/admin/timesheet-rework-correct
 *
 * Flip the rework flag on a single task_timesheets row.
 * Admin/system/owner only.
 *
 * Body: { id: number, rework: boolean, reason: string }
 *
 * Writes an audit_log entry: entity_type='task_timesheets', action='rework_correction'.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets, auditLog } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { validatePortalTokenAsync } from '../../../lib/portal-sessions.js';

const ADMIN_ROLES = ['admin', 'system', 'owner'];

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    const session = await validatePortalTokenAsync(req.headers['x-portal-token']);
    if (!session || !ADMIN_ROLES.includes(session.role)) {
      return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Admin access required' });
    }

    const { id, rework, reason } = req.body as {
      id?: number;
      rework?: boolean;
      reason?: string;
    };

    if (typeof id !== 'number' || typeof rework !== 'boolean') {
      return res.status(400).json({ error: 'id (number) and rework (boolean) are required' });
    }
    if (!reason?.trim()) {
      return res.status(400).json({ error: 'reason is required' });
    }

    // Fetch the existing row — must belong to this tenant
    const [existing] = await db
      .select({
        id:             taskTimesheets.id,
        logId:          taskTimesheets.logId,
        name:           taskTimesheets.name,
        taskNumber:     taskTimesheets.taskNumber,
        aircraftNumber: taskTimesheets.aircraftNumber,
        rework:         taskTimesheets.rework,
        tenantId:       taskTimesheets.tenantId,
      })
      .from(taskTimesheets)
      .where(and(eq(taskTimesheets.id, id), eq(taskTimesheets.tenantId, tenant.id)))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Row not found or does not belong to this tenant' });
    }

    const oldValue = existing.rework ? 'true' : 'false';
    const newValue = rework ? 'true' : 'false';

    if (oldValue === newValue) {
      return res.status(200).json({ ok: true, changed: false, message: 'No change — value already matches' });
    }

    // Apply the correction
    await db
      .update(taskTimesheets)
      .set({ rework })
      .where(and(eq(taskTimesheets.id, id), eq(taskTimesheets.tenantId, tenant.id)));

    // Write audit log entry
    await db.insert(auditLog).values({
      tenantId:   tenant.id,
      username:   session.username,
      action:     'rework_correction',
      entityType: 'task_timesheets',
      entityId:   existing.logId,
      oldValue:   JSON.stringify({
        rework: oldValue,
        name: existing.name,
        taskNumber: existing.taskNumber,
        aircraftNumber: existing.aircraftNumber,
      }),
      newValue: JSON.stringify({
        rework: newValue,
        reason: reason.trim(),
        correctedBy: session.username,
      }),
      ipAddress: (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim()
                 ?? req.socket.remoteAddress
                 ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });

    res.json({
      ok: true,
      changed: true,
      id,
      logId: existing.logId,
      rework,
      correctedBy: session.username,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to apply rework correction', message: String(err) });
  }
}
