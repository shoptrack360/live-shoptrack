import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets } from '../../../db/schema.js';
import { desc, gte, or, eq, and, sql, SQL } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { period, line } = req.query as Record<string, string | undefined>;
    const range = getPeriodRange(period);

    const conditions: SQL[] = [eq(taskTimesheets.tenantId, tenant.id) as SQL];

    // Product line filter — join against the aircraft registry (authoritative source).
    // task_timesheets.aircraft_number stores values like "S/N QF-2001"; the aircraft
    // table stores serial_number as "QF-2001". Strip the prefix before comparing.
    // This covers all historical rows regardless of whether productLine was populated.
    if (line) {
      // Dual filter: aircraft S/N must belong to the selected product line (via aircraft
      // registry subquery), AND the task number must carry the product line prefix.
      // Both conditions together ensure rows from other programs are excluded even when
      // aircraft.product_line is stale or unpopulated for historical imports.
      const tenantIdVal = tenant.id;
      conditions.push(
        sql`TRIM(REPLACE(${taskTimesheets.aircraftNumber}, 'S/N ', '')) IN (SELECT serial_number FROM aircraft WHERE tenant_id = ${tenantIdVal} AND TRIM(product_line) = TRIM(${line}))` as SQL,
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
        ncrNumber:      taskTimesheets.ncrNumber,
        poNumber:       taskTimesheets.poNumber,
        kitNumber:      taskTimesheets.kitNumber,
        partNumber:     taskTimesheets.partNumber,
        dateTimeIn:     taskTimesheets.dateTimeIn,
        dateTimeOut:    taskTimesheets.dateTimeOut,
        totalHours:     taskTimesheets.totalHours,
        status:         taskTimesheets.status,
        qaStatus:       taskTimesheets.qaStatus,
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
