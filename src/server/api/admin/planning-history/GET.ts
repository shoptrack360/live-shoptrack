import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { planningHistory } from '../../../db/schema.js';
import { desc, eq, and, like } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    if (!tenant) return res.status(401).json({ error: 'Unauthorized' });

    // Optional ?search= filters newValue (employee name, training ID, task number)
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const where = search
      ? and(
          eq(planningHistory.tenantId, tenant.id),
          like(planningHistory.newValue, `%${search}%`),
        )
      : eq(planningHistory.tenantId, tenant.id);

    const rows = await db
      .select()
      .from(planningHistory)
      .where(where)
      .orderBy(desc(planningHistory.changedAt))
      .limit(2000);

    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch planning history', message: String(err) });
  }
}
