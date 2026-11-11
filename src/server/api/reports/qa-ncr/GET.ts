import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { qaNcrReports, aircraft } from '../../../db/schema.js';
import { desc, inArray, and, gte, eq, sql, SQL } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { sn, task, line, period } = req.query as Record<string, string | undefined>;
    // wo filter is not applicable — qaNcrReports has no workOrder column
    const snList:   string[] = sn   ? sn.split(',').map((v) => v.trim()).filter(Boolean) : [];
    const taskList: string[] = task ? task.split(',').map((v) => v.trim()).filter(Boolean) : [];
    const lineVal   = line?.trim() ?? '';

    // Scope to this tenant's aircraft numbers (qaNcrReports has no tenantId column)
    let tenantSnList: string[] = [];
    try {
      const tenantAircraft = await db
        .select({ sn: aircraft.serialNumber })
        .from(aircraft)
        .where(and(eq(aircraft.tenantId, tenant.id), eq(aircraft.active, 1 as unknown as boolean)));
      tenantSnList = tenantAircraft.map((r) => r.sn);
    } catch (scopeErr) {
      console.error('[qa-ncr] Failed to scope tenant aircraft:', String(scopeErr));
      res.json([]);
      return;
    }

    if (tenantSnList.length === 0) {
      res.json([]);
      return;
    }

    // When a line filter is active, restrict tenantSnList to aircraft with that model
    if (lineVal) {
      const lineAircraft = await db
        .select({ sn: aircraft.serialNumber })
        .from(aircraft)
        .where(and(
          eq(aircraft.tenantId, tenant.id),
          sql`TRIM(${aircraft.model}) = TRIM(${lineVal})` as unknown as SQL,
        ));
      const lineSns = new Set(lineAircraft.map((r) => r.sn));
      tenantSnList = tenantSnList.filter((s) => lineSns.has(s));
      if (tenantSnList.length === 0) { res.json([]); return; }
    }

    // If explicit sn filter provided, intersect with tenantSnList
    const effectiveSnList = snList.length
      ? snList.filter((s) => tenantSnList.includes(s))
      : tenantSnList;
    if (effectiveSnList.length === 0) { res.json([]); return; }

    const range = getPeriodRange(period);

    // Build conditions array
    const conditions: SQL[] = [];
    // aircraftNumber may store "S/N QF-2001" or bare "QF-2001" — normalise in SQL
    if (effectiveSnList.length) {
      const snPh = sql.join(effectiveSnList.map((s) => sql`${s}`), sql`, `);
      conditions.push(sql`TRIM(REPLACE(REPLACE(aircraft_number, 'S/N ', ''), 'S/N', '')) IN (${snPh})` as unknown as SQL);
    }
    if (taskList.length) conditions.push(inArray(qaNcrReports.taskNumber, taskList) as SQL);
    if (range)           conditions.push(gte(qaNcrReports.createdAt, range.from) as SQL);

    const rows = await db
      .select()
      .from(qaNcrReports)
      .where(conditions.length === 1 ? conditions[0] : and(...conditions))
      .orderBy(desc(qaNcrReports.createdAt))
      .limit(500);

    res.json(rows);
  } catch (error) {
    console.error('[qa-ncr] Unhandled error:', String(error));
    res.status(500).json({ error: 'Failed to fetch QA NCR reports', message: String(error) });
  }
}
