import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const { id, status } = req.body;

    if (!id) {
      return res.status(400).json({ error: 'Missing required field: id' });
    }

    // status must be 'IN PROGRESS' (pause) or 'COMPLETE'
    const finalStatus = status === 'IN PROGRESS' ? 'IN PROGRESS' : 'COMPLETE';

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
        totalHours,
        status: finalStatus,
        // Explicitly flag for QA on completion — makes intent clear and handles
        // any edge case where qaStatus drifted from its DB default.
        ...(finalStatus === 'COMPLETE' ? { qaStatus: 'PENDING_QA' } : {}),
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
