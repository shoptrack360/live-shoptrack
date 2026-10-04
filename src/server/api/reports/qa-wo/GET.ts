import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { qaInspections } from '../../../db/schema.js';
import { asc, inArray, and, gte, eq, SQL } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { wo, period } = req.query as Record<string, string | undefined>;
    const woList: string[] = wo ? wo.split(',').map((v) => v.trim()).filter(Boolean) : [];

    const range = getPeriodRange(period);

    const conditions: SQL[] = [
      eq(qaInspections.tenantId, tenant.id) as SQL,
      eq(qaInspections.inspectionType, 'WO_STEP') as SQL,
    ];
    if (woList.length) conditions.push(inArray(qaInspections.workOrderNumber, woList) as SQL);
    if (range)         conditions.push(gte(qaInspections.createdAt, range.from) as SQL);

    const rows = await db
      .select()
      .from(qaInspections)
      .where(and(...conditions))
      .orderBy(asc(qaInspections.workOrderNumber), asc(qaInspections.stepNumber))
      .limit(500);

    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch QA WO report', message: String(error) });
  }
}
