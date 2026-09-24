import type { Request, Response } from 'express';
import { db } from '../../db/client.js';
import { woTracker } from '../../db/schema.js';
import { desc, eq } from 'drizzle-orm';
import { getTenant } from '../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const rows = await db
      .select()
      .from(woTracker)
      .where(eq(woTracker.tenantId, tenant.id))
      .orderBy(desc(woTracker.createdAt))
      .limit(200);
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch WO tracker records', message: String(error) });
  }
}
