import type { Request, Response } from 'express';
import { db } from '../../db/client.js';
import { taskTimesheets } from '../../db/schema.js';
import { desc } from 'drizzle-orm';

export default async function handler(_req: Request, res: Response) {
  try {
    const rows = await db
      .select()
      .from(taskTimesheets)
      .orderBy(desc(taskTimesheets.createdAt))
      .limit(200);
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch timesheets', message: String(error) });
  }
}
