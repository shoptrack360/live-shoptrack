/**
 * GET /api/planning/ps-records
 * Query: ?productLine=TF-200 (optional filter)
 * Returns ps_records for this tenant, newest first.
 */
import type { Request, Response } from 'express';
import { db } from '../../db/index.js';
import { psRecords } from '../../db/schema.js';
import { eq, and, desc } from 'drizzle-orm';
import { getTenant } from '../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const productLine = String(req.query.productLine || '').trim();

    const conditions = [eq(psRecords.tenantId, tenant.id)];
    if (productLine) conditions.push(eq(psRecords.productLine, productLine));

    const rows = await db.select()
      .from(psRecords)
      .where(and(...conditions))
      .orderBy(desc(psRecords.createdAt))
      .limit(200);

    res.json(rows.map(r => ({
      id: r.id,
      eventType: r.eventType,
      productLine: r.productLine,
      aircraftNumber: r.aircraftNumber,
      taskNumber: r.taskNumber,
      fromRev: r.fromRev,
      toRev: r.toRev,
      effectiveSn: r.effectiveSn,
      taskCount: r.taskCount,
      performedBy: r.performedBy,
      notes: r.notes,
      createdAt: r.createdAt,
    })));
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch PS records', message: String(err) });
  }
}
