import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { tasks } from '../../../db/schema.js';
import { eq, asc } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    if (!tenant) return res.status(401).json({ error: 'Unauthorized' });
    const rows = await db.select().from(tasks).where(eq(tasks.tenantId, tenant.id)).orderBy(asc(tasks.taskNumber));
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch tasks', message: String(err) });
  }
}
