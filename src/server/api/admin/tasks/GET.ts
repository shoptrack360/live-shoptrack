import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { tasks } from '../../../db/schema.js';
import { asc } from 'drizzle-orm';

export default async function handler(_req: Request, res: Response) {
  try {
    const rows = await db.select().from(tasks).orderBy(asc(tasks.taskNumber), asc(tasks.revLevel));
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch tasks', message: String(err) });
  }
}
