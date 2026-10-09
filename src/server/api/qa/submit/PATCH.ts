/**
 * PATCH /api/qa/submit
 *
 * Manually flags a completed task or WO step record as PENDING_QA.
 * Used by supervisors to push a record into the QA queue without
 * going through the normal clock-out flow.
 *
 * Body: { source: 'TASK' | 'WO_STEP', id: number }
 *
 * Guards:
 *  - Record must exist and belong to the current tenant
 *  - Record must have status = 'COMPLETE' (only completed work goes to QA)
 *  - Record must not already be PENDING_QA or APPROVED
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets, woTracker } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { source, id } = req.body as { source?: string; id?: number };

    if (!source || !id) {
      return res.status(400).json({ error: 'source and id are required' });
    }
    if (source !== 'TASK' && source !== 'WO_STEP') {
      return res.status(400).json({ error: 'source must be TASK or WO_STEP' });
    }

    if (source === 'TASK') {
      const [row] = await db
        .select()
        .from(taskTimesheets)
        .where(and(eq(taskTimesheets.id, Number(id)), eq(taskTimesheets.tenantId, tenant.id)))
        .limit(1);

      if (!row) return res.status(404).json({ error: 'Record not found' });
      if (row.status !== 'COMPLETE') {
        return res.status(400).json({ error: 'Only completed records can be submitted for QA' });
      }
      if (row.qaStatus === 'PENDING_QA' || row.qaStatus === 'APPROVED') {
        return res.status(400).json({ error: `Record is already ${row.qaStatus}` });
      }

      await db
        .update(taskTimesheets)
        .set({ qaStatus: 'PENDING_QA' })
        .where(eq(taskTimesheets.id, Number(id)));

      return res.json({ ok: true });
    }

    // WO_STEP
    const [row] = await db
      .select()
      .from(woTracker)
      .where(and(eq(woTracker.id, Number(id)), eq(woTracker.tenantId, tenant.id)))
      .limit(1);

    if (!row) return res.status(404).json({ error: 'Record not found' });
    if (row.status !== 'COMPLETE') {
      return res.status(400).json({ error: 'Only completed records can be submitted for QA' });
    }
    if (row.qaStatus === 'PENDING_QA' || row.qaStatus === 'APPROVED') {
      return res.status(400).json({ error: `Record is already ${row.qaStatus}` });
    }

    await db
      .update(woTracker)
      .set({ qaStatus: 'PENDING_QA' })
      .where(eq(woTracker.id, Number(id)));

    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: 'Submit for QA failed', message: String(err) });
  }
}
