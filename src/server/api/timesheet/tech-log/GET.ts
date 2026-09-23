import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { taskTimesheets } from '../../../db/schema.js';
import { desc } from 'drizzle-orm';

export default async function handler(_req: Request, res: Response) {
  try {
    const rows = await db
      .select({
        id: taskTimesheets.id,
        logId: taskTimesheets.logId,
        name: taskTimesheets.name,
        stampNumber: taskTimesheets.stampNumber,
        aircraftNumber: taskTimesheets.aircraftNumber,
        taskNumber: taskTimesheets.taskNumber,
        workOrder: taskTimesheets.workOrder,
        taskRevLevel: taskTimesheets.taskRevLevel,
        rework: taskTimesheets.rework,
        dateTimeIn: taskTimesheets.dateTimeIn,
        dateTimeOut: taskTimesheets.dateTimeOut,
        totalHours: taskTimesheets.totalHours,
        status: taskTimesheets.status,
      })
      .from(taskTimesheets)
      .orderBy(desc(taskTimesheets.dateTimeIn))
      .limit(500);

    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch tech log', message: String(error) });
  }
}
