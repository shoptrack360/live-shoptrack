import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { woTracker } from '../../../db/schema.js';
import { isNull, and, eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const active = await db
      .select()
      .from(woTracker)
      .where(and(eq(woTracker.tenantId, tenant.id), isNull(woTracker.dateTimeOut)))
      .orderBy(woTracker.dateTimeIn);
    res.json(active);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch active WO sessions', message: String(error) });
  }
}
