import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { woTracker } from '../../../db/schema.js';
import { isNull } from 'drizzle-orm';

export default async function handler(_req: Request, res: Response) {
  try {
    const active = await db
      .select()
      .from(woTracker)
      .where(isNull(woTracker.dateTimeOut))
      .orderBy(woTracker.dateTimeIn);
    res.json(active);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch active WO sessions', message: String(error) });
  }
}
