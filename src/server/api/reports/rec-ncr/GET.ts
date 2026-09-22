import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { recNcrLog } from '../../../db/schema.js';
import { desc, inArray } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const { po } = req.query as Record<string, string | undefined>;
    const poList: string[] = po ? po.split(',').map((v) => v.trim()).filter((v): v is string => v.length > 0) : [];

    let query = db
      .select()
      .from(recNcrLog)
      .orderBy(desc(recNcrLog.createdAt))
      .limit(500)
      .$dynamic();

    if (poList.length) {
      query = query.where(inArray(recNcrLog.poNumber, poList));
    }

    const rows = await query;
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch Rec NCR log', message: String(error) });
  }
}
