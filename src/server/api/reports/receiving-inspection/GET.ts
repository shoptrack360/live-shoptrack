import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { receivingInspection } from '../../../db/schema.js';
import { desc, inArray, and, gte, SQL } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';

export default async function handler(req: Request, res: Response) {
  try {
    const { sn, po, period } = req.query as Record<string, string | undefined>;
    const snList: string[] = sn ? sn.split(',').map((v) => v.trim()).filter(Boolean) : [];
    const poList: string[] = po ? po.split(',').map((v) => v.trim()).filter(Boolean) : [];

    const range = getPeriodRange(period);

    const conditions: SQL[] = [];
    if (snList.length) conditions.push(inArray(receivingInspection.poNumber, snList));
    else if (poList.length) conditions.push(inArray(receivingInspection.poNumber, poList));
    if (range) conditions.push(gte(receivingInspection.dateTime, range.from) as SQL);

    let query = db
      .select()
      .from(receivingInspection)
      .orderBy(desc(receivingInspection.dateTime))
      .limit(500)
      .$dynamic();

    if (conditions.length) {
      query = query.where(conditions.length === 1 ? conditions[0] : and(...conditions));
    }

    const rows = await query;
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch receiving inspection', message: String(error) });
  }
}
