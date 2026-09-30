import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { qaTaskApprovals, datastreamSyncLog } from '../../../db/schema.js';
import { gte, eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  try {
    const tenant = getTenant(res);
    const since = req.query.since as string | undefined;

    const rows = since
      ? await db.select().from(qaTaskApprovals).where(and(eq(qaTaskApprovals.tenantId, tenant.id), gte(qaTaskApprovals.createdAt, new Date(since))))
      : await db.select().from(qaTaskApprovals).where(eq(qaTaskApprovals.tenantId, tenant.id));

    await db.insert(datastreamSyncLog).values({
      tableName: 'qa_task_approvals',
      eventType: 'export',
      rowCount: rows.length,
      sinceFilter: since ?? null,
      statusCode: 200,
      triggeredBy: 'datastream',
    });

    res.json({ table: 'qa_task_approvals', count: rows.length, rows });
  } catch (err) {
    await db.insert(datastreamSyncLog).values({
      tableName: 'qa_task_approvals',
      eventType: 'error',
      message: err instanceof Error ? err.message : String(err),
      statusCode: 500,
      triggeredBy: 'datastream',
    }).catch(() => {});
    res.status(500).json({ error: 'Export failed', message: String(err) });
  }
}
