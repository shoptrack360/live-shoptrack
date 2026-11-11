import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { tasks } from '../../../db/schema.js';
import { recordHistory } from '../planning-history.js';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { taskNumber, revLevel, description, changedBy } = req.body as {
      taskNumber: string;
      revLevel?: string;
      description?: string;
      changedBy?: string;
    };
    if (!taskNumber?.trim()) {
      return res.status(400).json({ error: 'Task number is required' });
    }
    const [row] = await db.insert(tasks).values({
      tenantId:    tenant.id,
      taskNumber:  taskNumber.trim(),
      revLevel:    revLevel?.trim() || 'Rev A',
      description: description?.trim() || null,
      active:      1 as unknown as boolean,
    }).$returningId();

    const { eq } = await import('drizzle-orm');
    const inserted = await db.select().from(tasks).where(eq(tasks.id, row.id));
    const record = inserted[0];

    await recordHistory({
      entityType: 'task',
      entityId:   record.id,
      entityRef:  `${record.taskNumber} ${record.revLevel}`,
      action:     'added',
      newValue:   [record.taskNumber, record.revLevel, record.description].filter(Boolean).join(' | '),
      changedBy:  changedBy ?? null,
    });

    res.status(201).json(record);
  } catch (err) {
    res.status(500).json({ error: 'Failed to add task', message: String(err) });
  }
}
