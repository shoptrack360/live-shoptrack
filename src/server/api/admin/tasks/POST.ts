import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { tasks } from '../../../db/schema.js';
import { recordHistory } from '../planning-history.js';

export default async function handler(req: Request, res: Response) {
  try {
    const { taskNumber, revLevel, description, plannedProductivity, changedBy } = req.body as {
      taskNumber: string;
      revLevel?: string;
      description?: string;
      plannedProductivity?: number;
      changedBy?: string;
    };
    if (!taskNumber?.trim()) {
      return res.status(400).json({ error: 'Task number is required' });
    }
    const pp = typeof plannedProductivity === 'number' ? Math.min(100, Math.max(0, Math.round(plannedProductivity))) : 85;
    const [row] = await db.insert(tasks).values({
      taskNumber:          taskNumber.trim(),
      revLevel:            revLevel?.trim() || 'Rev A',
      description:         description?.trim() || null,
      plannedProductivity: pp,
      active:              true,
    }).$returningId();

    const { eq } = await import('drizzle-orm');
    const inserted = await db.select().from(tasks).where(eq(tasks.id, row.id));
    const record = inserted[0];

    await recordHistory({
      entityType: 'task',
      entityId:   record.id,
      entityRef:  `${record.taskNumber} ${record.revLevel}`,
      action:     'added',
      newValue:   [record.taskNumber, record.revLevel, record.description, record.plannedProductivity != null ? `PP:${record.plannedProductivity}%` : null].filter(Boolean).join(' | '),
      changedBy:  changedBy ?? null,
    });

    res.status(201).json(record);
  } catch (err) {
    res.status(500).json({ error: 'Failed to add task', message: String(err) });
  }
}
