import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskPlanning } from '../../../db/schema.js';
import { eq, asc, ne } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

/**
 * GET /api/admin/task-planning/task-numbers
 * Returns a deduplicated, sorted list of task numbers from task_planning.
 * Template rows (blank aircraftNumber) are included — they are the canonical
 * product-structure source and always have the full task list.
 */
export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    if (!tenant) return res.status(401).json({ error: 'Unauthorized' });

    const rows = await db
      .select({ taskNumber: taskPlanning.taskNumber })
      .from(taskPlanning)
      .where(eq(taskPlanning.tenantId, tenant.id))
      .orderBy(asc(taskPlanning.taskNumber));

    // Deduplicate — task_planning has one row per (aircraftNumber, taskNumber)
    const seen = new Set<string>();
    const taskNumbers: string[] = [];
    for (const r of rows) {
      const tn = r.taskNumber?.trim();
      if (tn && !seen.has(tn)) {
        seen.add(tn);
        taskNumbers.push(tn);
      }
    }

    res.json({ taskNumbers });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch task numbers', message: String(err) });
  }
}
