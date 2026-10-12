import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets } from '../../../db/schema.js';
import { isNull, and, eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const active = await db
      .select()
      .from(taskTimesheets)
      .where(
        and(
          eq(taskTimesheets.tenantId, tenant.id),
          eq(taskTimesheets.status, 'IN PROGRESS'),
          isNull(taskTimesheets.dateTimeOut),
        )
      )
      .orderBy(taskTimesheets.dateTimeIn);

    res.json(active);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch active timesheets', message: String(error) });
  }
}
