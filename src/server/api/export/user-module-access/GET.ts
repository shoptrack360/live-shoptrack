import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { userModuleAccess, datastreamSyncLog } from '../../../db/schema.js';
import { gte } from 'drizzle-orm';

export default async function handler(req: Request, res: Response): Promise<void> {
  try {
    const since = req.query.since as string | undefined;
    const rows = since
      ? await db.select().from(userModuleAccess).where(gte(userModuleAccess.updatedAt, new Date(since)))
      : await db.select().from(userModuleAccess);

    await db.insert(datastreamSyncLog).values({
      tableName: 'user_module_access',
      eventType: 'export',
      rowCount: rows.length,
      sinceFilter: since ?? null,
      statusCode: 200,
      triggeredBy: 'datastream',
    });

    res.json({ table: 'user_module_access', count: rows.length, rows });
  } catch (err) {
    await db.insert(datastreamSyncLog).values({
      tableName: 'user_module_access',
      eventType: 'error',
      message: err instanceof Error ? err.message : String(err),
      statusCode: 500,
      triggeredBy: 'datastream',
    }).catch(() => {});
    res.status(500).json({ error: 'Export failed', message: String(err) });
  }
}
