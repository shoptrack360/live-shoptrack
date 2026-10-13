import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets } from '../../../db/schema.js';
import { isNotNull, isNull, and, gte, or, eq, SQL } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';
import { getTenant } from '../../../middleware/tenant.js';

interface WoPivotRow {
  aircraftNumber: string;
  workOrder: string;
  hoursNo: number;
  hoursYes: number;
  grandTotal: number;
}

interface WoPivotResponse {
  rows: WoPivotRow[];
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
      isNotNull(taskTimesheets.workOrder) as SQL,
      eq(taskTimesheets.tenantId, tenant.id) as SQL,
      // Exclude paused rows — partial hours would be double-counted on resume/complete.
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

    const records = await db
      .select({
        aircraftNumber: taskTimesheets.aircraftNumber,
        workOrder:      taskTimesheets.workOrder,
        rework:         taskTimesheets.rework,
        totalHours:     taskTimesheets.totalHours,
      })
      .from(taskTimesheets)
      .where(and(...conditions));

    const map = new Map<string, { hoursNo: number; hoursYes: number }>();
    for (const r of records) {
      const wo = r.workOrder ?? 'N/A';
      const key = `${r.aircraftNumber}||${wo}`;
      const hours = parseFloat(r.totalHours ?? '0') || 0;
      if (!map.has(key)) map.set(key, { hoursNo: 0, hoursYes: 0 });
      const entry = map.get(key)!;
      if (r.rework) { entry.hoursYes += hours; } else { entry.hoursNo += hours; }
    }

    const rows: WoPivotRow[] = Array.from(map.entries())
      .map(([key, v]) => {
        const [aircraftNumber, workOrder] = key.split('||');
        return {
          aircraftNumber,
          workOrder,
          hoursNo:    Math.round(v.hoursNo * 100) / 100,
          hoursYes:   Math.round(v.hoursYes * 100) / 100,
          grandTotal: Math.round((v.hoursNo + v.hoursYes) * 100) / 100,
        };
      })
      .sort((a, b) => a.aircraftNumber.localeCompare(b.aircraftNumber) || a.workOrder.localeCompare(b.workOrder));

    const totals = rows.reduce(
      (acc, r) => ({
        hoursNo:    Math.round((acc.hoursNo    + r.hoursNo)    * 100) / 100,
        hoursYes:   Math.round((acc.hoursYes   + r.hoursYes)   * 100) / 100,
        grandTotal: Math.round((acc.grandTotal + r.grandTotal) * 100) / 100,
      }),
      { hoursNo: 0, hoursYes: 0, grandTotal: 0 }
    );

    const response: WoPivotResponse = { rows, totals, recordCount: records.length };
    res.json(response);
  } catch (error) {
    res.status(500).json({ error: 'Failed to compute WO hours pivot', message: String(error) });
  }
}
