/**
 * GET /api/export/task-timesheets
 * Datastream bootstrap export — returns all task_timesheets rows.
 * Optional ?since=ISO8601 filter for incremental pulls.
 * Secured by DATASTREAM_BEARER_TOKEN middleware.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets, datastreamSyncLog } from '../../../db/schema.js';
import { gte, eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  try {
    const tenant = getTenant(res);
    const since = req.query.since as string | undefined;
    const rows = since
      ? await db.select().from(taskTimesheets).where(and(eq(taskTimesheets.tenantId, tenant.id), gte(taskTimesheets.createdAt, new Date(since))))
      : await db.select().from(taskTimesheets).where(eq(taskTimesheets.tenantId, tenant.id));

    // Log the export
    await db.insert(datastreamSyncLog).values({
      tableName: 'task_timesheets',
      eventType: 'export',
      rowCount: rows.length,
      sinceFilter: since ?? null,
      statusCode: 200,
      triggeredBy: 'datastream',
    });

    res.json({ table: 'task_timesheets', count: rows.length, rows });
  } catch (err) {
    await db.insert(datastreamSyncLog).values({
      tableName: 'task_timesheets',
      eventType: 'error',
      message: err instanceof Error ? err.message : String(err),
      statusCode: 500,
      triggeredBy: 'datastream',
    }).catch(() => {});
    res.status(500).json({ error: 'Export failed', message: String(err) });
  }
}
