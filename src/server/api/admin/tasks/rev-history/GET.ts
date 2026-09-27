/**
 * GET /api/admin/tasks/rev-history?taskNumber=T-5003
 * Returns all rev history rows for a task, newest first.
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/client.js';
import { taskRevHistory } from '../../../../db/schema.js';
import { and, eq, desc } from 'drizzle-orm';
import { getTenant } from '../../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { taskNumber } = req.query as { taskNumber?: string };
    if (!taskNumber) return res.status(400).json({ error: 'taskNumber required' });

    const rows = await db
      .select()
      .from(taskRevHistory)
      .where(and(eq(taskRevHistory.tenantId, tenant.id), eq(taskRevHistory.taskNumber, taskNumber)))
      .orderBy(desc(taskRevHistory.createdAt));

    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch rev history', message: String(err) });
  }
}
