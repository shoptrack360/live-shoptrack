import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { taskTimesheets } from '../../../db/schema.js';
import { isNotNull, isNotNull as isNN } from 'drizzle-orm';
import { and } from 'drizzle-orm';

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

export default async function handler(_req: Request, res: Response) {
  try {
    const records = await db
      .select({
        aircraftNumber: taskTimesheets.aircraftNumber,
        workOrder:      taskTimesheets.workOrder,
        rework:         taskTimesheets.rework,
        totalHours:     taskTimesheets.totalHours,
      })
      .from(taskTimesheets)
      .where(and(isNotNull(taskTimesheets.totalHours), isNN(taskTimesheets.workOrder)));

    const map = new Map<string, { hoursNo: number; hoursYes: number }>();

    for (const r of records) {
      const wo = r.workOrder ?? 'N/A';
      const key = `${r.aircraftNumber}||${wo}`;
      const hours = parseFloat(r.totalHours ?? '0') || 0;
      if (!map.has(key)) map.set(key, { hoursNo: 0, hoursYes: 0 });
      const entry = map.get(key)!;
      if (r.rework) {
        entry.hoursYes += hours;
      } else {
        entry.hoursNo += hours;
      }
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
      .sort((a, b) =>
        a.aircraftNumber.localeCompare(b.aircraftNumber) ||
        a.workOrder.localeCompare(b.workOrder)
      );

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
