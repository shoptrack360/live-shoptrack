/**
 * GET /api/reports/rec-inspection
 *
 * All-Time Receiving Inspection log — tenant-scoped, period-filterable.
 * Reads from receiving_log (the live Receiving module table).
 *
 * Query params:
 *   period — daily | weekly | cum-monthly | cum-yearly (optional; omit = all time)
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { receivingLog } from '../../../db/schema.js';
import { desc, eq, gte, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { getPeriodRange } from '../../../lib/periodRange.js';
import type { SQL } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { period } = req.query as Record<string, string | undefined>;

    const range = getPeriodRange(period);
    const conditions: SQL[] = [eq(receivingLog.tenantId, tenant.id) as SQL];
    if (range) {
      conditions.push(gte(receivingLog.createdAt, range.from) as SQL);
    }

    const rows = await db
      .select()
      .from(receivingLog)
      .where(and(...conditions))
      .orderBy(desc(receivingLog.createdAt))
      .limit(1000);

    res.json(rows.map(r => ({
      id: r.id,
      logId: r.logId,
      name: r.inspectorName,
      stampNumber: r.inspectorStamp,
      poNumber: r.poNumber,
      kitNumber: r.kitNumber,
      recNcrNumber: r.rncrNumber,
      status: r.result === "APPROVED" ? "Approved - move to Stockroom" : r.result === "REJECTED" ? "Rejected - need NCR" : "Rejected - move to Quarantine",
      dateTime: r.createdAt
    })));
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch receiving inspection log', message: String(err) });
  }
}
