import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets } from '../../../db/schema.js';
import { isNotNull, isNull, and, gte, or, eq, SQL } from 'drizzle-orm';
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

    // NOTE: product line filtering is intentionally NOT done server-side here.
    // task_timesheets.productLine was NULL for rows clocked in before the field
    // was populated, so a server-side eq() filter would drop all legacy data.
    // Instead, the client receives all rows and filters by S/N against the
    // aircraft registry allowlist (allowedSns), which is always authoritative.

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
