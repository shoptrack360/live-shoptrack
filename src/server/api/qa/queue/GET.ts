/**
 * GET /api/qa/queue
 * Returns all COMPLETE records from task_timesheets and wo_tracker
 * that have qa_status = 'PENDING_QA', ready for QA inspection.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { taskTimesheets, woTracker } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const tasks = await db
      .select()
      .from(taskTimesheets)
      .where(and(eq(taskTimesheets.tenantId, tenant.id), eq(taskTimesheets.status, 'COMPLETE'), eq(taskTimesheets.qaStatus, 'PENDING_QA')))
      .orderBy(taskTimesheets.dateTimeOut);

    const wos = await db
      .select()
      .from(woTracker)
      .where(and(eq(woTracker.tenantId, tenant.id), eq(woTracker.status, 'COMPLETE'), eq(woTracker.qaStatus, 'PENDING_QA')))
      .orderBy(woTracker.dateTimeOut);

    const taskItems = tasks.map((r) => ({
      source: 'TASK' as const,
      id: r.id,
      logId: r.logId,
      name: r.name,
      stampNumber: r.stampNumber,
      aircraftSN: r.aircraftNumber,
      taskNumber: r.taskNumber,
      workOrderNumber: r.workOrder ?? null,
      stepNumber: null,
      rework: r.rework,
      dateTimeIn: r.dateTimeIn,
      dateTimeOut: r.dateTimeOut,
      totalHours: r.totalHours,
      qaStatus: r.qaStatus,
    }));

    const woItems = wos.map((r) => ({
      source: 'WO_STEP' as const,
      id: r.id,
      logId: r.logId,
      name: r.name,
      stampNumber: r.stampNumber,
      aircraftSN: r.aircraftSN ?? null,
      taskNumber: null,
      workOrderNumber: r.workOrderNumber,
      stepNumber: r.stepNumber,
      rework: r.rework,
      dateTimeIn: r.dateTimeIn,
      dateTimeOut: r.dateTimeOut,
      totalHours: r.totalHours,
      qaStatus: r.qaStatus,
    }));

    return res.json([...taskItems, ...woItems]);
  } catch (err) {
    return res.status(500).json({ error: 'Queue fetch failed', message: String(err) });
  }
}
