/**
 * GET /api/reports/rec-inspection
 *
 * All-Time Receiving Inspection log — tenant-scoped, period-filterable.
 * Returns rows from receiving_inspection ordered by date_time DESC.
 *
 * Query params:
 *   period — daily | weekly | monthly | yearly (optional)
 *   sn     — filter by aircraft number (optional, matched via inventory join)
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { receivingInspection } from '../../../db/schema.js';
import { desc, eq, gte, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { getPeriodRange } from '../../../lib/periodRange.js';
import type { SQL } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { period } = req.query as Record<string, string | undefined>;

    const range = getPeriodRange(period);
    const conditions: SQL[] = [eq(receivingInspection.tenantId, tenant.id) as SQL];
    if (range) {
      conditions.push(gte(receivingInspection.dateTime, range.from) as SQL);
    }

    const rows = await db
      .select()
      .from(receivingInspection)
      .where(and(...conditions))
      .orderBy(desc(receivingInspection.dateTime))
      .limit(1000);

    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch receiving inspection log', message: String(err) });
  }
}
