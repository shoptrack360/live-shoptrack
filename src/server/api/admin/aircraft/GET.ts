import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { aircraft } from '../../../db/schema.js';
import { asc } from 'drizzle-orm';

export default async function handler(_req: Request, res: Response) {
  try {
    const rows = await db.select().from(aircraft).orderBy(asc(aircraft.serialNumber));
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch aircraft', message: String(err) });
  }
}
