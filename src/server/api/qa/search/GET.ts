/**
 * GET /api/qa/search
 * Search COMPLETE records by Aircraft S/N + Task # (task_timesheets)
 * or WO # + Step (wo_tracker).
 * Query params: type=TASK|WO_STEP, aircraftSN, taskNumber, workOrderNumber, stepNumber
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { taskTimesheets, woTracker } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { type, aircraftSN, taskNumber, workOrderNumber, stepNumber } = req.query as Record<string, string>;

    if (type === 'TASK') {
      if (!aircraftSN && !taskNumber) {
        return res.status(400).json({ error: 'Provide aircraftSN and/or taskNumber' });
      }
      const conditions = [eq(taskTimesheets.tenantId, tenant.id), eq(taskTimesheets.status, 'COMPLETE')];
      if (aircraftSN) conditions.push(eq(taskTimesheets.aircraftNumber, aircraftSN.trim()));
      if (taskNumber) conditions.push(eq(taskTimesheets.taskNumber, taskNumber.trim()));

      const rows = await db
        .select()
        .from(taskTimesheets)
        .where(and(...conditions))
        .orderBy(taskTimesheets.dateTimeOut);

      return res.json(rows.map((r) => ({
        source: 'TASK' as const,
        id: r.id, logId: r.logId, name: r.name, stampNumber: r.stampNumber,
        aircraftSN: r.aircraftNumber, taskNumber: r.taskNumber,
        workOrderNumber: r.workOrder ?? null, stepNumber: null,
        rework: r.rework, dateTimeIn: r.dateTimeIn, dateTimeOut: r.dateTimeOut,
        totalHours: r.totalHours, qaStatus: r.qaStatus,
      })));
    }

    if (type === 'WO_STEP') {
      if (!workOrderNumber && !stepNumber) {
        return res.status(400).json({ error: 'Provide workOrderNumber and/or stepNumber' });
      }
      const conditions = [eq(woTracker.tenantId, tenant.id), eq(woTracker.status, 'COMPLETE')];
      if (workOrderNumber) conditions.push(eq(woTracker.workOrderNumber, workOrderNumber.trim()));
      if (stepNumber) conditions.push(eq(woTracker.stepNumber, stepNumber.trim()));

      const rows = await db
        .select()
        .from(woTracker)
        .where(and(...conditions))
        .orderBy(woTracker.dateTimeOut);

      return res.json(rows.map((r) => ({
        source: 'WO_STEP' as const,
        id: r.id, logId: r.logId, name: r.name, stampNumber: r.stampNumber,
        aircraftSN: r.aircraftSN ?? null, taskNumber: null,
        workOrderNumber: r.workOrderNumber, stepNumber: r.stepNumber,
        rework: r.rework, dateTimeIn: r.dateTimeIn, dateTimeOut: r.dateTimeOut,
        totalHours: r.totalHours, qaStatus: r.qaStatus,
      })));
    }

    return res.status(400).json({ error: 'type must be TASK or WO_STEP' });
  } catch (err) {
    return res.status(500).json({ error: 'Search failed', message: String(err) });
  }
}
