import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets } from '../../../db/schema.js';
import { desc, gte, or, eq, and, SQL } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { period, line } = req.query as Record<string, string | undefined>;
    const range = getPeriodRange(period);

    const conditions: SQL[] = [eq(taskTimesheets.tenantId, tenant.id) as SQL];

    // Product line filter — strict match on the productLine column written at clock-in.
    // Rows with NULL productLine (clocked before the field existed) are excluded when
    // a line is selected; they have no known program affiliation.
    if (line) {
      conditions.push(eq(taskTimesheets.productLine, line) as SQL);
    }

    if (range) {
      if (period === 'daily') {
        // Today's entries OR any session still IN PROGRESS (open), regardless of age
        conditions.push(
          or(
            gte(taskTimesheets.dateTimeIn, range.from),
            eq(taskTimesheets.status, 'IN PROGRESS'),
          ) as SQL,
        );
      } else {
        conditions.push(gte(taskTimesheets.dateTimeIn, range.from) as SQL);
      }
    }

    const query = db
      .select({
        id:             taskTimesheets.id,
        logId:          taskTimesheets.logId,
        name:           taskTimesheets.name,
        stampNumber:    taskTimesheets.stampNumber,
        aircraftNumber: taskTimesheets.aircraftNumber,
        taskNumber:     taskTimesheets.taskNumber,
        workOrder:      taskTimesheets.workOrder,
        taskRevLevel:   taskTimesheets.taskRevLevel,
        rework:         taskTimesheets.rework,
        dateTimeIn:     taskTimesheets.dateTimeIn,
        dateTimeOut:    taskTimesheets.dateTimeOut,
        totalHours:     taskTimesheets.totalHours,
        status:         taskTimesheets.status,
      })
      .from(taskTimesheets)
      .where(conditions.length ? (conditions.length === 1 ? conditions[0] : and(...conditions)) : undefined)
      .orderBy(desc(taskTimesheets.dateTimeIn))
      .limit(500);

    const rows = await query;
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch tech log', message: String(error) });
  }
}
