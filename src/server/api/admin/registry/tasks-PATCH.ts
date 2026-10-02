import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { tasks } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { logAudit } from '../../../lib/audit.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    if (!tenant) return res.status(401).json({ error: 'Unauthorized' });

    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid task ID' });

    const { revLevel } = req.body as { revLevel?: string };
    if (!revLevel || typeof revLevel !== 'string' || !revLevel.trim()) {
      return res.status(400).json({ error: 'revLevel is required' });
    }

    const trimmed = revLevel.trim();

    // Confirm the task belongs to this tenant
    const [existing] = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, id), eq(tasks.tenantId, tenant.id)));

    if (!existing) return res.status(404).json({ error: 'Task not found' });

    await db
      .update(tasks)
      .set({ revLevel: trimmed })
      .where(and(eq(tasks.id, id), eq(tasks.tenantId, tenant.id)));

    await logAudit(req, res, {
      action: 'TASK_REV_UPDATE',
      entityType: 'task',
      entityId: String(id),
      oldValue: { taskNumber: existing.taskNumber, revLevel: existing.revLevel },
      newValue: { taskNumber: existing.taskNumber, revLevel: trimmed },
    });

    res.json({ ok: true, id, taskNumber: existing.taskNumber, revLevel: trimmed });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update task', message: String(err) });
  }
}
