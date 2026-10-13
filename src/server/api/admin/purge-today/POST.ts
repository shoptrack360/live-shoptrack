/**
 * POST /api/admin/purge-today
 *
 * Deletes all task_timesheets, indirect_hours, and wo_tracker rows
 * created TODAY (server local date) for a given tenant.
 *
 * Body: { dryRun?: boolean }
 *   dryRun=true  → returns counts only, deletes nothing
 *   dryRun=false → deletes and returns counts
 *
 * Requires admin portal token.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets, indirectHours, woTracker } from '../../../db/schema.js';
import { and, eq, gte, lt } from 'drizzle-orm';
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
    const dryRun = req.body?.dryRun !== false; // default to dryRun=true for safety

    // Build today's date range in UTC (server time)
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const startOfTomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);

    // Count rows in each table created today
    const taskRows = await db
      .select({ id: taskTimesheets.id, stampNumber: taskTimesheets.stampNumber, name: taskTimesheets.name, createdAt: taskTimesheets.createdAt })
      .from(taskTimesheets)
      .where(
        and(
          eq(taskTimesheets.tenantId, tenant.id),
          gte(taskTimesheets.createdAt, startOfDay),
          lt(taskTimesheets.createdAt, startOfTomorrow),
        )
      );

    const indirectRows = await db
      .select({ id: indirectHours.id, stampNumber: indirectHours.stampNumber, name: indirectHours.name, createdAt: indirectHours.createdAt })
      .from(indirectHours)
      .where(
        and(
          eq(indirectHours.tenantId, tenant.id),
          gte(indirectHours.createdAt, startOfDay),
          lt(indirectHours.createdAt, startOfTomorrow),
        )
      );

    const woRows = await db
      .select({ id: woTracker.id, stampNumber: woTracker.stampNumber, createdAt: woTracker.createdAt })
      .from(woTracker)
      .where(
        and(
          eq(woTracker.tenantId, tenant.id),
          gte(woTracker.createdAt, startOfDay),
          lt(woTracker.createdAt, startOfTomorrow),
        )
      );

    if (dryRun) {
      return res.json({
        dryRun: true,
        date: startOfDay.toISOString().split('T')[0],
        preview: {
          taskTimesheets: taskRows.length,
          indirectHours: indirectRows.length,
          woTracker: woRows.length,
          total: taskRows.length + indirectRows.length + woRows.length,
        },
        rows: {
          taskTimesheets: taskRows,
          indirectHours: indirectRows,
          woTracker: woRows,
        },
      });
    }

    // Execute deletes
    for (const row of taskRows) {
      await db.delete(taskTimesheets).where(eq(taskTimesheets.id, row.id));
    }
    for (const row of indirectRows) {
      await db.delete(indirectHours).where(eq(indirectHours.id, row.id));
    }
    for (const row of woRows) {
      await db.delete(woTracker).where(eq(woTracker.id, row.id));
    }

    return res.json({
      dryRun: false,
      date: startOfDay.toISOString().split('T')[0],
      deleted: {
        taskTimesheets: taskRows.length,
        indirectHours: indirectRows.length,
        woTracker: woRows.length,
        total: taskRows.length + indirectRows.length + woRows.length,
      },
    });
  } catch (err) {
    return res.status(500).json({ error: 'PURGE_FAILED', message: String(err) });
  }
}
