import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { tasks } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    if (!tenant) return res.status(401).json({ error: 'Unauthorized' });
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid ID' });
    const [row] = await db.select({ id: tasks.id, taskNumber: tasks.taskNumber }).from(tasks).where(and(eq(tasks.id, id), eq(tasks.tenantId, tenant.id))).limit(1);
    if (!row) return res.status(404).json({ error: 'Task not found' });
    await db.delete(tasks).where(and(eq(tasks.id, id), eq(tasks.tenantId, tenant.id)));
    res.json({ ok: true, deleted: row.taskNumber });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete task', message: String(err) });
  }
}
