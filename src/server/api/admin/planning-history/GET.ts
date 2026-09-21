import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { planningHistory } from '../../../db/schema.js';
import { desc } from 'drizzle-orm';

export default async function handler(_req: Request, res: Response) {
  try {
    const rows = await db
      .select()
      .from(planningHistory)
      .orderBy(desc(planningHistory.changedAt))
      .limit(500);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch planning history', message: String(err) });
  }
}
