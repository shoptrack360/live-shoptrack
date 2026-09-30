import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { inventoryTracker } from '../../../db/schema.js';
import { asc } from 'drizzle-orm';

export default async function handler(_req: Request, res: Response) {
  try {
    const rows = await db.select().from(inventoryTracker).orderBy(asc(inventoryTracker.aircraftNumber));
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch inventory', message: String(err) });
  }
}
