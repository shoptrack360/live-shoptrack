import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { qaNcrReports, aircraftSummary } from '../../../db/schema.js';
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
    const tenantAircraft = await db
      .select({ sn: aircraftSummary.sn })
      .from(aircraftSummary)
      .where(eq(aircraftSummary.tenantId, tenant.id));
    const tenantSnList = tenantAircraft.map((r) => r.sn);

    if (tenantSnList.length === 0) {
      res.json([]);
      return;
    }

    const range = getPeriodRange(period);

    const conditions: SQL[] = [inArray(qaNcrReports.aircraftNumber, tenantSnList) as SQL];
    if (snList.length)   conditions.push(inArray(qaNcrReports.aircraftNumber, snList));
    if (taskList.length) conditions.push(inArray(qaNcrReports.taskNumber, taskList));
    if (range)           conditions.push(gte(qaNcrReports.createdAt, range.from) as SQL);

    const rows = await db
      .select()
      .from(qaNcrReports)
      .where(and(...conditions))
      .orderBy(desc(qaNcrReports.createdAt))
      .limit(500);

    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch QA NCR reports', message: String(error) });
  }
}
