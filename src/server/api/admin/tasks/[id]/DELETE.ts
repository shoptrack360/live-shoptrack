import type { Request, Response } from 'express';
import { db } from '../../../../db/client.js';
import { tasks } from '../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { recordHistory } from '../../planning-history.js';

export default async function handler(req: Request, res: Response) {
  try {
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    const rows = await db.select().from(tasks).where(eq(tasks.id, id));
    const ref = rows[0] ? `${rows[0].taskNumber} ${rows[0].revLevel}` : String(id);
    const changedBy = (req.body as { changedBy?: string })?.changedBy ?? null;

    await db.delete(tasks).where(eq(tasks.id, id));

    await recordHistory({
      entityType: 'task',
      entityId:   id,
      entityRef:  ref,
      action:     'deleted',
      oldValue:   ref,
      changedBy,
    });

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete task', message: String(err) });
  }
}
