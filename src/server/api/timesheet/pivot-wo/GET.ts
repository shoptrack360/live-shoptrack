import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { woTracker, aircraft } from '../../../db/schema.js';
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
    const { period, line } = req.query as Record<string, string | undefined>;
    const range = getPeriodRange(period);
    const lineFilter = line?.trim().toUpperCase() || null;

    const conditions: SQL[] = [
      isNotNull(woTracker.totalHours) as SQL,
      eq(woTracker.tenantId, tenant.id) as SQL,
      // Only count completed rows — exclude paused (IN PROGRESS + dateTimeOut set)
      or(
        isNull(woTracker.dateTimeOut),
        eq(woTracker.status, 'COMPLETE'),
      ) as SQL,
    ];

    if (range) {
      if (period === 'daily') {
        conditions.push(or(
          gte(woTracker.dateTimeIn, range.from),
          eq(woTracker.status, 'IN PROGRESS'),
        ) as SQL);
      } else {
        conditions.push(gte(woTracker.dateTimeIn, range.from) as SQL);
      }
    }

    // Optional product line filter — join aircraft registry on aircraftSN = serial_number.
    // When a line is selected, only rows whose aircraft belongs to that product line are returned.
    if (lineFilter) {
      conditions.push(eq(aircraft.productLine, lineFilter) as SQL);
    }

    const baseQuery = db
      .select({
        aircraftSN:      woTracker.aircraftSN,
        workOrderNumber: woTracker.workOrderNumber,
        rework:          woTracker.rework,
        totalHours:      woTracker.totalHours,
      })
      .from(woTracker);

    const records = lineFilter
      ? await baseQuery
          .innerJoin(aircraft, and(
            eq(aircraft.serialNumber, woTracker.aircraftSN),
            eq(aircraft.tenantId, tenant.id),
          ) as SQL)
          .where(and(...conditions))
      : await baseQuery.where(and(...conditions));

    const map = new Map<string, { hoursNo: number; hoursYes: number }>();
    for (const r of records) {
      const sn = r.aircraftSN ?? '—';
      const wo = r.workOrderNumber ?? 'N/A';
      const key = `${sn}||${wo}`;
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
