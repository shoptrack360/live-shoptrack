import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { taskPlanning } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    if (!tenant) return res.status(401).json({ error: 'Unauthorized' });
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid ID' });
    const [row] = await db.select({ id: taskPlanning.id, aircraftNumber: taskPlanning.aircraftNumber, taskNumber: taskPlanning.taskNumber }).from(taskPlanning).where(and(eq(taskPlanning.id, id), eq(taskPlanning.tenantId, tenant.id))).limit(1);
    if (!row) return res.status(404).json({ error: 'Task planning row not found' });
    await db.delete(taskPlanning).where(and(eq(taskPlanning.id, id), eq(taskPlanning.tenantId, tenant.id)));
    res.json({ ok: true, deleted: `${row.aircraftNumber} / ${row.taskNumber}` });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete task planning row', message: String(err) });
  }
}
