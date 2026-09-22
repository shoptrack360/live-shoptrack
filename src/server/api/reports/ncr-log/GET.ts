import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { ncrLog } from '../../../db/schema.js';
import { desc, inArray } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const { sn } = req.query as Record<string, string | undefined>;
    const snList: string[] = sn ? sn.split(',').map((v) => v.trim()).filter((v): v is string => v.length > 0) : [];

    let query = db
      .select()
      .from(ncrLog)
      .orderBy(desc(ncrLog.createdAt))
      .limit(500)
      .$dynamic();

    if (snList.length) {
      query = query.where(inArray(ncrLog.aircraftNumber, snList));
    }

    const rows = await query;
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch NCR log', message: String(error) });
  }
}
