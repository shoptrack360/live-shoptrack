import type { Request, Response } from 'express';
import { db } from '../../../../db/client.js';
import { tasks } from '../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { recordDiff } from '../../planning-history.js';

export default async function handler(req: Request, res: Response) {
  try {
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    const before = await db.select().from(tasks).where(eq(tasks.id, id));
    if (!before.length) return res.status(404).json({ error: 'Not found' });
    const prev = before[0];

    const { taskNumber, revLevel, description, plannedProductivity, active, changedBy } = req.body as {
      taskNumber?: string;
      revLevel?: string;
      description?: string;
      plannedProductivity?: number;
      active?: boolean;
      changedBy?: string;
    };

    await db.update(tasks).set({
      ...(taskNumber           !== undefined && { taskNumber: taskNumber.trim() }),
      ...(revLevel             !== undefined && { revLevel: revLevel.trim() }),
      ...(description          !== undefined && { description: description.trim() || null }),
      ...(plannedProductivity  !== undefined && { plannedProductivity: Math.min(100, Math.max(0, Math.round(plannedProductivity))) }),
      ...(active               !== undefined && { active }),
    }).where(eq(tasks.id, id));

    const rows = await db.select().from(tasks).where(eq(tasks.id, id));
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    const updated = rows[0];

    await recordDiff(
      'task',
      id,
      `${updated.taskNumber} ${updated.revLevel}`,
      { taskNumber: prev.taskNumber, revLevel: prev.revLevel, description: prev.description, plannedProductivity: prev.plannedProductivity, active: prev.active },
      { taskNumber: updated.taskNumber, revLevel: updated.revLevel, description: updated.description, plannedProductivity: updated.plannedProductivity, active: updated.active },
      ['taskNumber', 'revLevel', 'description', 'plannedProductivity', 'active'],
      changedBy ?? null,
    );

    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update task', message: String(err) });
  }
}
