/**
 * GET /api/admin/task-planning-debug
 * Diagnostic: returns distinct aircraftNumber values from task_planning
 * and aircraft_summary so we can compare normalization.
 * Safe read-only endpoint — remove after diagnosis.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskPlanning, aircraftSummary, taskTimesheets } from '../../../db/schema.js';
import { eq, sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    const [planningRows, summaryRows, timesheetRows] = await Promise.all([
      db.selectDistinct({ aircraftNumber: taskPlanning.aircraftNumber, status: taskPlanning.status })
        .from(taskPlanning)
        .where(eq(taskPlanning.tenantId, tenant.id))
        .limit(20),
      db.selectDistinct({ aircraftNumber: aircraftSummary.aircraftNumber })
        .from(aircraftSummary)
        .where(eq(aircraftSummary.tenantId, tenant.id))
        .limit(20),
      db.select({
          aircraftNumber: taskTimesheets.aircraftNumber,
          taskNumber: taskTimesheets.taskNumber,
          status: taskTimesheets.status,
          count: sql<number>`COUNT(*)`,
        })
        .from(taskTimesheets)
        .where(eq(taskTimesheets.tenantId, tenant.id))
        .groupBy(taskTimesheets.aircraftNumber, taskTimesheets.taskNumber, taskTimesheets.status)
        .limit(30),
    ]);

    return res.json({
      taskPlanningAircraftNumbers: planningRows,
      aircraftSummaryAircraftNumbers: summaryRows,
      timesheetSample: timesheetRows,
    });
  } catch (err) {
    return res.status(500).json({ error: String(err) });
  }
}
