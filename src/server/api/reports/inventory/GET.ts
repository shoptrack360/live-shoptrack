import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { inventoryTracker } from '../../../db/schema.js';
import { desc, inArray, and, gte, SQL } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';

export default async function handler(req: Request, res: Response) {
  try {
    const { sn, po, period } = req.query as Record<string, string | undefined>;
    const snList: string[] = sn ? sn.split(',').map((v) => v.trim()).filter(Boolean) : [];
    const poList: string[] = po ? po.split(',').map((v) => v.trim()).filter(Boolean) : [];

    const range = getPeriodRange(period);

    const conditions: SQL[] = [];
    if (snList.length) conditions.push(inArray(inventoryTracker.aircraftNumber, snList));
    if (poList.length) conditions.push(inArray(inventoryTracker.poNumber, poList));
    if (range)         conditions.push(gte(inventoryTracker.createdAt, range.from) as SQL);

    const rows = await db
      .select()
      .from(inventoryTracker)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(inventoryTracker.createdAt))
      .limit(500);

    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch inventory', message: String(error) });
  }
}
