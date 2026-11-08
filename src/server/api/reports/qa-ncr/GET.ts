import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { qaNcrReports, aircraft } from '../../../db/schema.js';
import { desc, inArray, and, gte, eq, SQL } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { sn, task, period } = req.query as Record<string, string | undefined>;
    const snList:   string[] = sn   ? sn.split(',').map((v) => v.trim()).filter(Boolean) : [];
    const taskList: string[] = task ? task.split(',').map((v) => v.trim()).filter(Boolean) : [];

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
      // Fall through — return empty rather than 500
      res.json([]);
      return;
    }

    if (tenantSnList.length === 0) {
      res.json([]);
      return;
    }

    const range = getPeriodRange(period);

    // Build conditions array — only push defined, non-empty conditions
    const conditions: SQL[] = [];
    conditions.push(inArray(qaNcrReports.aircraftNumber, tenantSnList) as SQL);
    if (snList.length)   conditions.push(inArray(qaNcrReports.aircraftNumber, snList) as SQL);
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
