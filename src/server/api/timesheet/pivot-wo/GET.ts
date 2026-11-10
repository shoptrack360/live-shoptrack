import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { woTracker, aircraft } from '../../../db/schema.js';
import { isNotNull, isNull, and, gte, or, eq, sql, SQL } from 'drizzle-orm';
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

    // Product line filter — join against aircraft registry (authoritative source).
    // Strips the "S/N " prefix stored in wo_tracker.aircraft_sn before comparing
    // to aircraft.serial_number. Covers all historical rows.
    const lineParam = typeof req.query.line === 'string' && req.query.line.trim()
      ? req.query.line.trim() : null;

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

    if (lineParam) {
      const snSubquery = db
        .select({ sn: aircraft.serialNumber })
        .from(aircraft)
        .where(and(
          eq(aircraft.tenantId, tenant.id),
          eq(aircraft.productLine, lineParam),
        ));
      conditions.push(
        sql`TRIM(REPLACE(${woTracker.aircraftSN}, 'S/N ', '')) IN (${snSubquery})` as SQL,
      );
    }

    const records = await db
      .select({
        aircraftSN:      woTracker.aircraftSN,
        workOrderNumber: woTracker.workOrderNumber,
        rework:          woTracker.rework,
        totalHours:      woTracker.totalHours,
      })
      .from(woTracker)
      .where(and(...conditions));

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
