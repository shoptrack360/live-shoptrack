import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { receivingInspection } from '../../../db/schema.js';
import { desc, inArray } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const { sn, po } = req.query as Record<string, string | undefined>;
    const snList: string[] = sn ? sn.split(',').map((v) => v.trim()).filter((v): v is string => v.length > 0) : [];
    const poList: string[] = po ? po.split(',').map((v) => v.trim()).filter((v): v is string => v.length > 0) : [];

    let query = db
      .select()
      .from(receivingInspection)
      .orderBy(desc(receivingInspection.dateTime))
      .limit(500)
      .$dynamic();

    if (snList.length) {
      query = query.where(inArray(receivingInspection.poNumber, snList));
    } else if (poList.length) {
      query = query.where(inArray(receivingInspection.poNumber, poList));
    }

    const rows = await query;
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch receiving inspection', message: String(error) });
  }
}
