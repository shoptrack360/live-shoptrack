/**
 * POST /api/admin/tasks/rev-history
 * Records a new rev change for a task, effective from a given S/N.
 *
 * Body: { taskNumber, revLevel, effectiveFromSn, changedBy }
 *
 * Also updates tasks.rev_level to the new rev so the task list always shows
 * the latest rev at a glance (tasks.rev_level is now a derived display field).
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/client.js';
import { taskRevHistory, tasks } from '../../../../db/schema.js';
import { and, eq } from 'drizzle-orm';
import { getTenant } from '../../../../middleware/tenant.js';
import { bareSnNumber } from '../../../../lib/resolve-rev.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { taskNumber, revLevel, effectiveFromSn, changedBy } = req.body as {
      taskNumber: string;
      revLevel: string;
      effectiveFromSn: string;
      changedBy?: string;
    };

    if (!taskNumber?.trim()) return res.status(400).json({ error: 'taskNumber required' });
    if (!revLevel?.trim())   return res.status(400).json({ error: 'revLevel required' });
    if (!effectiveFromSn?.trim()) return res.status(400).json({ error: 'effectiveFromSn required' });

    const bare = bareSnNumber(effectiveFromSn);
    if (isNaN(parseFloat(bare))) {
      return res.status(400).json({ error: 'effectiveFromSn must be a numeric S/N (e.g. 1052 or S/N 1052)' });
    }

    // Insert the history row
    const [inserted] = await db.insert(taskRevHistory).values({
      tenantId:        tenant.id,
      taskNumber:      taskNumber.trim(),
      revLevel:        revLevel.trim(),
      effectiveFromSn: bare,
      changedBy:       changedBy?.trim() ?? null,
    }).$returningId();

    // Keep tasks.rev_level in sync with the latest rev for display purposes
    await db
      .update(tasks)
      .set({ revLevel: revLevel.trim() })
      .where(and(eq(tasks.tenantId, tenant.id), eq(tasks.taskNumber, taskNumber.trim())));

    res.status(201).json({ id: inserted.id, taskNumber, revLevel, effectiveFromSn: bare });
  } catch (err) {
    res.status(500).json({ error: 'Failed to record rev change', message: String(err) });
  }
}
