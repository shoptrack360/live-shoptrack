import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { taskTimesheets } from '../../../db/schema.js';
import { isNull } from 'drizzle-orm';

export default async function handler(_req: Request, res: Response) {
  try {
    const active = await db
      .select()
      .from(taskTimesheets)
      .where(isNull(taskTimesheets.dateTimeOut))
      .orderBy(taskTimesheets.dateTimeIn);

    res.json(active);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch active timesheets', message: String(error) });
  }
}
