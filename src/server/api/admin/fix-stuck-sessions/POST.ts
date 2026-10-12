/**
 * POST /api/admin/fix-stuck-sessions
 *
 * One-shot utility: finds any IN PROGRESS rows with date_time_out IS NULL
 * for a given stamp number (or all stamps if none supplied) and closes them
 * by setting date_time_out = NOW() and total_hours = 0.
 *
 * Requires admin portal token.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets, indirectHours, woTracker } from '../../../db/schema.js';
import { and, eq, isNull } from 'drizzle-orm';
import { validatePortalToken } from '../../../lib/portal-sessions.js';
import { getTenant } from '../../../middleware/tenant.js';

const ADMIN_ROLES = ['admin', 'system', 'owner'];

export default async function handler(req: Request, res: Response) {
  try {
    // Auth check
    const authHeader = req.headers['authorization'] ?? '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const session = token ? validatePortalToken(token) : null;
    if (!session || !ADMIN_ROLES.includes(session.role)) {
      return res.status(401).json({ error: 'UNAUTHORIZED' });
    }

    const tenant = getTenant(res);
    const { stampNumber } = req.body as { stampNumber?: string };

    const now = new Date();

    // Build where clauses
    const baseWhere = (table: typeof taskTimesheets) => {
      const conditions = [
        eq(table.tenantId, tenant.id),
        eq(table.status, 'IN PROGRESS'),
        isNull(table.dateTimeOut),
      ];
      if (stampNumber?.trim()) {
        conditions.push(eq(table.stampNumber, stampNumber.trim()));
      }
      return and(...conditions);
    };

    // Fix task_timesheets
    const taskRows = await db
      .select({ id: taskTimesheets.id, stampNumber: taskTimesheets.stampNumber })
      .from(taskTimesheets)
      .where(baseWhere(taskTimesheets));

    for (const row of taskRows) {
      await db
        .update(taskTimesheets)
        .set({ dateTimeOut: now, totalHours: '0.00', status: 'IN PROGRESS' })
        .where(eq(taskTimesheets.id, row.id));
    }

    // Fix indirect_hours
    const indirectRows = await db
      .select({ id: indirectHours.id, stampNumber: indirectHours.stampNumber })
      .from(indirectHours)
      .where(
        and(
          eq(indirectHours.tenantId, tenant.id),
          eq(indirectHours.status, 'IN PROGRESS'),
          isNull(indirectHours.dateTimeOut),
          ...(stampNumber?.trim() ? [eq(indirectHours.stampNumber, stampNumber.trim())] : []),
        )
      );

    for (const row of indirectRows) {
      await db
        .update(indirectHours)
        .set({ dateTimeOut: now, totalHours: '0.00' })
        .where(eq(indirectHours.id, row.id));
    }

    // Fix wo_tracker
    const woRows = await db
      .select({ id: woTracker.id, stampNumber: woTracker.stampNumber })
      .from(woTracker)
      .where(
        and(
          eq(woTracker.tenantId, tenant.id),
          eq(woTracker.status, 'IN PROGRESS'),
          isNull(woTracker.dateTimeOut),
          ...(stampNumber?.trim() ? [eq(woTracker.stampNumber, stampNumber.trim())] : []),
        )
      );

    for (const row of woRows) {
      await db
        .update(woTracker)
        .set({ dateTimeOut: now, totalHours: '0.00' })
        .where(eq(woTracker.id, row.id));
    }

    res.json({
      ok: true,
      closed: {
        taskTimesheets: taskRows.length,
        indirectHours: indirectRows.length,
        woTracker: woRows.length,
      },
      stampNumber: stampNumber?.trim() || '(all)',
    });
  } catch (err) {
    res.status(500).json({ error: 'FIX_FAILED', message: String(err) });
  }
}
