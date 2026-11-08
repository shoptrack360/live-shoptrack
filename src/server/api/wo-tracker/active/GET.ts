import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { woTracker } from '../../../db/schema.js';
import { isNull, and, eq, or } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    // Active = clocked-in (no dateTimeOut) OR paused (status IN PROGRESS with a dateTimeOut).
    // Paused rows have dateTimeOut written at pause time but are still "active" from the
    // user's perspective — they need to resume or complete them.
    const active = await db
      .select()
      .from(woTracker)
      .where(
        and(
          eq(woTracker.tenantId, tenant.id),
          or(
            isNull(woTracker.dateTimeOut),
            eq(woTracker.status, 'IN PROGRESS'),
          ),
        )
      )
      .orderBy(woTracker.dateTimeIn);
    res.json(active);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch active WO sessions', message: String(error) });
  }
}
