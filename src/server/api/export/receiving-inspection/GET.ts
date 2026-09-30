import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { receivingInspection, datastreamSyncLog } from '../../../db/schema.js';
import { gte, eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  try {
    const tenant = getTenant(res);
    const since = req.query.since as string | undefined;

    const rows = since
      ? await db.select().from(receivingInspection).where(and(eq(receivingInspection.tenantId, tenant.id), gte(receivingInspection.createdAt, new Date(since))))
      : await db.select().from(receivingInspection).where(eq(receivingInspection.tenantId, tenant.id));

    await db.insert(datastreamSyncLog).values({
      tableName: 'receiving_inspection',
      eventType: 'export',
      rowCount: rows.length,
      sinceFilter: since ?? null,
      statusCode: 200,
      triggeredBy: 'datastream',
    });

    res.json({ table: 'receiving_inspection', count: rows.length, rows });
  } catch (err) {
    await db.insert(datastreamSyncLog).values({
      tableName: 'receiving_inspection',
      eventType: 'error',
      message: err instanceof Error ? err.message : String(err),
      statusCode: 500,
      triggeredBy: 'datastream',
    }).catch(() => {});
    res.status(500).json({ error: 'Export failed', message: String(err) });
  }
}
