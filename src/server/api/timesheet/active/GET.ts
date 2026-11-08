import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets } from '../../../db/schema.js';
import { isNull, and, eq, or } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    // Active = clocked-in (no dateTimeOut) OR paused (IN PROGRESS with a dateTimeOut).
    // Paused rows have dateTimeOut written at pause time but are still "active" —
    // the tech needs to resume or complete them before starting anything new.
    const active = await db
      .select()
      .from(taskTimesheets)
      .where(
        and(
          eq(taskTimesheets.tenantId, tenant.id),
          or(
            isNull(taskTimesheets.dateTimeOut),
            eq(taskTimesheets.status, 'IN PROGRESS'),
          ),
        )
      )
      .orderBy(taskTimesheets.dateTimeIn);

    res.json(active);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch active timesheets', message: String(error) });
  }
}
