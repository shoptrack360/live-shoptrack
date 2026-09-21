import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { tasks } from '../../../db/schema.js';
import { recordHistory } from '../planning-history.js';

export default async function handler(req: Request, res: Response) {
  try {
    const { taskNumber, revLevel, description } = req.body as {
      taskNumber: string;
      revLevel?: string;
      description?: string;
    };
    if (!taskNumber?.trim()) {
      return res.status(400).json({ error: 'Task number is required' });
    }
    const [row] = await db.insert(tasks).values({
      taskNumber:  taskNumber.trim(),
      revLevel:    revLevel?.trim() || 'Rev A',
      description: description?.trim() || null,
      active:      true,
    }).$returningId();

    const { eq } = await import('drizzle-orm');
    const inserted = await db.select().from(tasks).where(eq(tasks.id, row.id));
    const record = inserted[0];

    // Audit: new task added to registry
    await recordHistory({
      entityType: 'task',
      entityId:   record.id,
      entityRef:  `${record.taskNumber} ${record.revLevel}`,
      action:     'added',
      newValue:   [record.taskNumber, record.revLevel, record.description].filter(Boolean).join(' | '),
    });

    res.status(201).json(record);
  } catch (err) {
    res.status(500).json({ error: 'Failed to add task', message: String(err) });
  }
}
