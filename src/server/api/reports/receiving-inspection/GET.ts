import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { receivingInspection } from '../../../db/schema.js';
import { desc, inArray, and, gte, eq, SQL } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { sn, po, period } = req.query as Record<string, string | undefined>;
    const snList: string[] = sn ? sn.split(',').map((v) => v.trim()).filter(Boolean) : [];
    const poList: string[] = po ? po.split(',').map((v) => v.trim()).filter(Boolean) : [];

    const range = getPeriodRange(period);

    const conditions: SQL[] = [eq(receivingInspection.tenantId, tenant.id) as SQL];
    if (snList.length) conditions.push(inArray(receivingInspection.poNumber, snList));
    else if (poList.length) conditions.push(inArray(receivingInspection.poNumber, poList));
    if (range) conditions.push(gte(receivingInspection.dateTime, range.from) as SQL);

    const rows = await db
      .select()
      .from(receivingInspection)
      .where(and(...conditions))
      .orderBy(desc(receivingInspection.dateTime))
      .limit(500);

    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch receiving inspection', message: String(error) });
  }
}
