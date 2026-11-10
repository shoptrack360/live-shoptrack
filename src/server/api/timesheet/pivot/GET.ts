import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets } from '../../../db/schema.js';
import { isNotNull, isNull, and, gte, or, eq, sql, SQL } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';
import { getTenant } from '../../../middleware/tenant.js';

interface PivotRow {
  aircraftNumber: string;
  taskNumber: string;
  hoursNo: number;
  hoursYes: number;
  grandTotal: number;
}

interface PivotResponse {
  rows: PivotRow[];
  totals: { hoursNo: number; hoursYes: number; grandTotal: number };
  recordCount: number;
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { period } = req.query as Record<string, string | undefined>;
    const range = getPeriodRange(period);

    const conditions: SQL[] = [
      isNotNull(taskTimesheets.totalHours) as SQL,
      eq(taskTimesheets.tenantId, tenant.id) as SQL,
      // Exclude paused rows (IN PROGRESS + dateTimeOut set) — their partial hours
      // would be double-counted once the task resumes and completes as a new row.
      // Only count: actively running (dateTimeOut IS NULL) or fully COMPLETE.
      or(
        isNull(taskTimesheets.dateTimeOut),
        eq(taskTimesheets.status, 'COMPLETE'),
      ) as SQL,
    ];
    if (range) {
      if (period === 'daily') {
        conditions.push(or(
          gte(taskTimesheets.dateTimeIn, range.from),
          eq(taskTimesheets.status, 'IN PROGRESS'),
        ) as SQL);
      } else {
        conditions.push(gte(taskTimesheets.dateTimeIn, range.from) as SQL);
      }
    }

    // Product line filter — join against aircraft registry (authoritative source).
    // Strips the "S/N " prefix stored in task_timesheets.aircraft_number before
    // comparing to aircraft.serial_number. Covers all historical rows.
    const lineParam = typeof req.query.line === 'string' && req.query.line.trim()
      ? req.query.line.trim() : null;
    if (lineParam) {
      const tenantIdVal = tenant.id;
      const linePrefix = `${lineParam}-%`;
      conditions.push(
        sql`TRIM(REPLACE(${taskTimesheets.aircraftNumber}, 'S/N ', '')) IN (SELECT serial_number FROM aircraft WHERE tenant_id = ${tenantIdVal} AND product_line = ${lineParam})` as SQL,
      );
      conditions.push(
        sql`${taskTimesheets.taskNumber} LIKE ${linePrefix}` as SQL,
      );
    }

    const records = await db
      .select({
        aircraftNumber: taskTimesheets.aircraftNumber,
        taskNumber:     taskTimesheets.taskNumber,
        rework:         taskTimesheets.rework,
        totalHours:     taskTimesheets.totalHours,
      })
      .from(taskTimesheets)
      .where(and(...conditions));

    const map = new Map<string, { hoursNo: number; hoursYes: number }>();
    for (const r of records) {
      const key = `${r.aircraftNumber}||${r.taskNumber}`;
      const hours = parseFloat(r.totalHours ?? '0') || 0;
      if (!map.has(key)) map.set(key, { hoursNo: 0, hoursYes: 0 });
      const entry = map.get(key)!;
      if (r.rework) { entry.hoursYes += hours; } else { entry.hoursNo += hours; }
    }

    const rows: PivotRow[] = Array.from(map.entries())
      .map(([key, v]) => {
        const [aircraftNumber, taskNumber] = key.split('||');
        return {
          aircraftNumber,
          taskNumber,
          hoursNo:    Math.round(v.hoursNo * 100) / 100,
          hoursYes:   Math.round(v.hoursYes * 100) / 100,
          grandTotal: Math.round((v.hoursNo + v.hoursYes) * 100) / 100,
        };
      })
      .sort((a, b) => a.aircraftNumber.localeCompare(b.aircraftNumber) || a.taskNumber.localeCompare(b.taskNumber));

    const totals = rows.reduce(
      (acc, r) => ({
        hoursNo:    Math.round((acc.hoursNo    + r.hoursNo)    * 100) / 100,
        hoursYes:   Math.round((acc.hoursYes   + r.hoursYes)   * 100) / 100,
        grandTotal: Math.round((acc.grandTotal + r.grandTotal) * 100) / 100,
      }),
      { hoursNo: 0, hoursYes: 0, grandTotal: 0 }
    );

    const response: PivotResponse = { rows, totals, recordCount: records.length };
    res.json(response);
  } catch (error) {
    res.status(500).json({ error: 'Failed to compute hours pivot', message: String(error) });
  }
}
