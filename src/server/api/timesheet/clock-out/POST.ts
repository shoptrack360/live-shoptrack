import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { taskTimesheets } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const { id } = req.body;

    if (!id) {
      return res.status(400).json({ error: 'Missing required field: id' });
    }

    const [existing] = await db
      .select()
      .from(taskTimesheets)
      .where(eq(taskTimesheets.id, Number(id)))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'Timesheet record not found' });
    }

    if (existing.dateTimeOut) {
      return res.status(400).json({ error: 'Already clocked out' });
    }

    const dateTimeOut = new Date();
    const inTime = new Date(existing.dateTimeIn).getTime();
    const totalMs = dateTimeOut.getTime() - inTime;
    const totalHours = (totalMs / (1000 * 60 * 60)).toFixed(2);

    await db
      .update(taskTimesheets)
      .set({
        dateTimeOut,
        totalHours: totalHours,
        status: 'COMPLETE',
      })
      .where(eq(taskTimesheets.id, Number(id)));

    const [updated] = await db
      .select()
      .from(taskTimesheets)
      .where(eq(taskTimesheets.id, Number(id)))
      .limit(1);

    return res.json(updated);
  } catch (error) {
    return res.status(500).json({ error: 'Clock-out failed', message: String(error) });
  }
}
