import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { qaNcrReports, datastreamSyncLog } from '../../../db/schema.js';
import { gte, eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  try {
    const tenant = getTenant(res);
    const since = req.query.since as string | undefined;
    const rows = since
      ? await db.select().from(qaNcrReports).where(and(eq(qaNcrReports.tenantId, tenant.id), gte(qaNcrReports.createdAt, new Date(since))))
      : await db.select().from(qaNcrReports).where(eq(qaNcrReports.tenantId, tenant.id));

    await db.insert(datastreamSyncLog).values({
      tableName: 'qa_ncr_reports',
      eventType: 'export',
      rowCount: rows.length,
      sinceFilter: since ?? null,
      statusCode: 200,
      triggeredBy: 'datastream',
    });

    res.json({ table: 'qa_ncr_reports', count: rows.length, rows });
  } catch (err) {
    await db.insert(datastreamSyncLog).values({
      tableName: 'qa_ncr_reports',
      eventType: 'error',
      message: err instanceof Error ? err.message : String(err),
      statusCode: 500,
      triggeredBy: 'datastream',
    }).catch(() => {});
    res.status(500).json({ error: 'Export failed', message: String(err) });
  }
}
