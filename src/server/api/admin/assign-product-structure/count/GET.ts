/**
 * GET /api/admin/assign-product-structure/count
 *
 * Returns the count of valid product structure template rows
 * (aircraftNumber = '' AND taskNumber non-blank) for this tenant.
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/client.js';
import { taskPlanning } from '../../../../db/schema.js';
import { and, eq, ne, count } from 'drizzle-orm';
import { getTenant } from '../../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    const [row] = await db
      .select({ total: count() })
      .from(taskPlanning)
      .where(
        and(
          eq(taskPlanning.tenantId,       tenant.id),
          eq(taskPlanning.aircraftNumber, ''),
          ne(taskPlanning.taskNumber,     ''),
        )
      );

    res.json({ templateCount: row?.total ?? 0 });
  } catch (err) {
    res.status(500).json({ error: 'Count failed', message: String(err) });
  }
}
