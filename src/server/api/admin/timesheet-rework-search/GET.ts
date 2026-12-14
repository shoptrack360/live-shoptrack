/**
 * GET /api/admin/timesheet-rework-search
 *
 * Search task_timesheets rows for the rework correction tool.
 * Admin/system/owner only.
 *
 * Query params (all optional — at least one recommended):
 *   name        — partial match on technician name
 *   taskNumber  — partial match on task number
 *   aircraftSN  — partial match on aircraft S/N
 *   dateFrom    — ISO date string (inclusive)
 *   dateTo      — ISO date string (inclusive)
 *   rework      — 'true' | 'false' | '' (all)
 *
 * Returns up to 200 rows, newest first.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets } from '../../../db/schema.js';
import { eq, and, gte, lte, like, SQL, desc } from 'drizzle-orm';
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

    const { name, taskNumber, aircraftSN, dateFrom, dateTo, rework } =
      req.query as Record<string, string | undefined>;

    const conditions: SQL[] = [eq(taskTimesheets.tenantId, tenant.id) as SQL];

    if (name?.trim())        conditions.push(like(taskTimesheets.name,          `%${name.trim()}%`) as SQL);
    if (taskNumber?.trim())  conditions.push(like(taskTimesheets.taskNumber,    `%${taskNumber.trim()}%`) as SQL);
    if (aircraftSN?.trim())  conditions.push(like(taskTimesheets.aircraftNumber,`%${aircraftSN.trim()}%`) as SQL);
    if (dateFrom)            conditions.push(gte(taskTimesheets.dateTimeIn, new Date(dateFrom)) as SQL);
    if (dateTo) {
      const end = new Date(dateTo);
      end.setHours(23, 59, 59, 999);
      conditions.push(lte(taskTimesheets.dateTimeIn, end) as SQL);
    }
    if (rework === 'true')   conditions.push(eq(taskTimesheets.rework, true) as SQL);
    if (rework === 'false')  conditions.push(eq(taskTimesheets.rework, false) as SQL);

    const rows = await db
      .select({
        id:             taskTimesheets.id,
        logId:          taskTimesheets.logId,
        name:           taskTimesheets.name,
        stampNumber:    taskTimesheets.stampNumber,
        aircraftNumber: taskTimesheets.aircraftNumber,
        taskNumber:     taskTimesheets.taskNumber,
        workOrder:      taskTimesheets.workOrder,
        rework:         taskTimesheets.rework,
        dateTimeIn:     taskTimesheets.dateTimeIn,
        dateTimeOut:    taskTimesheets.dateTimeOut,
        totalHours:     taskTimesheets.totalHours,
        status:         taskTimesheets.status,
      })
      .from(taskTimesheets)
      .where(and(...conditions))
      .orderBy(desc(taskTimesheets.dateTimeIn))
      .limit(200);

    res.json({ rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to search timesheet rows', message: String(err) });
  }
}
