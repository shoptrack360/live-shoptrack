import type { Request, Response } from 'express';
import { db } from '../../../../db/client.js';
import { tasks } from '../../../../db/schema.js';
import { eq } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });
    const { taskNumber, revLevel, description, active } = req.body as {
      taskNumber?: string;
      revLevel?: string;
      description?: string;
      active?: boolean;
    };
    await db.update(tasks).set({
      ...(taskNumber !== undefined && { taskNumber: taskNumber.trim() }),
      ...(revLevel !== undefined && { revLevel: revLevel.trim() }),
      ...(description !== undefined && { description: description.trim() || null }),
      ...(active !== undefined && { active }),
    }).where(eq(tasks.id, id));
    const rows = await db.select().from(tasks).where(eq(tasks.id, id));
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update task', message: String(err) });
  }
}
