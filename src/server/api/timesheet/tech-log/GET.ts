import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets } from '../../../db/schema.js';
import { desc, gte, or, eq, and, isNull, SQL } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { period, line } = req.query as Record<string, string | undefined>;
    const range = getPeriodRange(period);

    const conditions: SQL[] = [eq(taskTimesheets.tenantId, tenant.id) as SQL];

    // Product line filter — include rows that match the line OR have NULL productLine
    // (NULL = legacy rows clocked in before productLine was written to the timesheet).
    // The client-side allowedSns set (built from the aircraft registry) is the
    // authoritative filter; the server only pre-narrows to avoid returning every
    // tenant row when a line is selected.
    if (line) {
      conditions.push(
        or(
          eq(taskTimesheets.productLine, line),
          isNull(taskTimesheets.productLine),
        ) as SQL,
      );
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
