import type { Request, Response } from 'express';
import { db } from '../../../../db/client.js';
import { tasks } from '../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { recordDiff } from '../../planning-history.js';

export default async function handler(req: Request, res: Response) {
  try {
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    // Fetch before-state for diff
    const before = await db.select().from(tasks).where(eq(tasks.id, id));
    if (!before.length) return res.status(404).json({ error: 'Not found' });
    const prev = before[0];

    const { taskNumber, revLevel, description, active } = req.body as {
      taskNumber?: string;
      revLevel?: string;
      description?: string;
      active?: boolean;
    };

    await db.update(tasks).set({
      ...(taskNumber   !== undefined && { taskNumber: taskNumber.trim() }),
      ...(revLevel     !== undefined && { revLevel: revLevel.trim() }),
      ...(description  !== undefined && { description: description.trim() || null }),
      ...(active       !== undefined && { active }),
    }).where(eq(tasks.id, id));

    const rows = await db.select().from(tasks).where(eq(tasks.id, id));
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    const updated = rows[0];

    // Write one history row per changed field
    await recordDiff(
      'task',
      id,
      `${updated.taskNumber} ${updated.revLevel}`,
      { taskNumber: prev.taskNumber, revLevel: prev.revLevel, description: prev.description, active: prev.active },
      { taskNumber: updated.taskNumber, revLevel: updated.revLevel, description: updated.description, active: updated.active },
      ['taskNumber', 'revLevel', 'description', 'active'],
    );

    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update task', message: String(err) });
  }
}
