import type { Request, Response } from 'express';
import { db } from '../../db/client.js';
import { taskTimesheets } from '../../db/schema.js';
import { desc, eq } from 'drizzle-orm';
import { getTenant } from '../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const rows = await db
      .select()
      .from(taskTimesheets)
      .where(eq(taskTimesheets.tenantId, tenant.id))
      .orderBy(desc(taskTimesheets.createdAt))
      .limit(200);
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch timesheets', message: String(error) });
  }
}
