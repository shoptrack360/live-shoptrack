import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { woTracker } from '../../../db/schema.js';
import { and, eq, isNotNull, ne } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { id, status } = req.body;

    if (!id) {
      return res.status(400).json({ error: 'Missing required field: id' });
    }

    // status must be 'IN PROGRESS' (pause) or 'COMPLETE'
    const finalStatus = status === 'IN PROGRESS' ? 'IN PROGRESS' : 'COMPLETE';

    const [existing] = await db
      .select()
      .from(woTracker)
      .where(eq(woTracker.id, Number(id)))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: 'WO tracker record not found' });
    }

    // A paused row (IN PROGRESS + dateTimeOut set) can be finalized as COMPLETE.
    // Trying to re-pause an already-paused row is a no-op — reject it.
    const isPaused = existing.status === 'IN PROGRESS' && !!existing.dateTimeOut;
    if (existing.dateTimeOut && !isPaused) {
      return res.status(400).json({ error: 'Already stopped' });
    }
    if (isPaused && finalStatus === 'IN PROGRESS') {
      return res.status(400).json({ error: 'Already paused' });
    }

    // ── Pause guard: only one paused WO step allowed per stamp at a time ─────
    if (finalStatus === 'IN PROGRESS') {
      const alreadyPaused = await db
        .select({ id: woTracker.id })
        .from(woTracker)
        .where(
          and(
            eq(woTracker.tenantId, tenant.id),
            eq(woTracker.stampNumber, existing.stampNumber),
            eq(woTracker.status, 'IN PROGRESS'),
            isNotNull(woTracker.dateTimeOut),   // already paused
            ne(woTracker.id, Number(id)),        // not this row
          )
        )
        .limit(1);

      if (alreadyPaused.length > 0) {
        return res.status(409).json({
          error: 'You already have a paused WO step. Resume or complete it before pausing another.',
          code: 'ALREADY_PAUSED',
        });
      }
    }

    // For a paused row being completed: keep the existing dateTimeOut and totalHours
    // (they were already set correctly at pause time). Just flip the status.
    const dateTimeOut = isPaused ? new Date(existing.dateTimeOut!) : new Date();
    const inTime = new Date(existing.dateTimeIn).getTime();
    const totalMs = dateTimeOut.getTime() - inTime;
    const totalHours = isPaused
      ? (existing.totalHours ?? (totalMs / (1000 * 60 * 60)).toFixed(2))
      : (totalMs / (1000 * 60 * 60)).toFixed(2);

    await db
      .update(woTracker)
      .set({
        dateTimeOut,
        totalHours,
        status: finalStatus,
        // Explicitly flag for QA on completion — makes intent clear and handles
        // any edge case where qaStatus drifted from its DB default.
        ...(finalStatus === 'COMPLETE' ? { qaStatus: 'PENDING_QA' } : {}),
      })
      .where(eq(woTracker.id, Number(id)));

    const [updated] = await db
      .select()
      .from(woTracker)
      .where(eq(woTracker.id, Number(id)))
      .limit(1);

    return res.json(updated);
  } catch (error) {
    return res.status(500).json({ error: 'Stop failed', message: String(error) });
  }
}
