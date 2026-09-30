import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { ncrLog } from '../../../db/schema.js';
import { desc, inArray, and, gte, eq, SQL } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { sn, task, period } = req.query as Record<string, string | undefined>;
    const snList:   string[] = sn   ? sn.split(',').map((v) => v.trim()).filter(Boolean) : [];
    const taskList: string[] = task ? task.split(',').map((v) => v.trim()).filter(Boolean) : [];

    const range = getPeriodRange(period);

    const conditions: SQL[] = [eq(ncrLog.tenantId, tenant.id) as SQL];
    if (snList.length)   conditions.push(inArray(ncrLog.aircraftNumber, snList));
    if (taskList.length) conditions.push(inArray(ncrLog.ncrNumber, taskList));
    if (range) {
      conditions.push(gte(ncrLog.createdAt, range.from) as SQL);
    }

    const rows = await db
      .select()
      .from(ncrLog)
      .where(and(...conditions))
      .orderBy(desc(ncrLog.createdAt))
      .limit(500);

    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch NCR log', message: String(error) });
  }
}
