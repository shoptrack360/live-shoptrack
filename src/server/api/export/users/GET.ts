/**
 * GET /api/export/users
 * Exports users table — passcode_hash is EXCLUDED for security.
 * Only id, username, badge_number, stamp_number, role, active, created_at
 * are sent to BigQuery.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { users, datastreamSyncLog } from '../../../db/schema.js';
import { gte, eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response): Promise<void> {
  try {
    const tenant = getTenant(res);
    const since = req.query.since as string | undefined;
    const allRows = since
      ? await db.select().from(users).where(and(eq(users.tenantId, tenant.id), gte(users.createdAt, new Date(since))))
      : await db.select().from(users).where(eq(users.tenantId, tenant.id));

    // Strip passcode_hash before sending to BigQuery
    const rows = allRows.map(({ passcodeHash: _omit, ...safe }) => safe);

    await db.insert(datastreamSyncLog).values({
      tableName: 'users',
      eventType: 'export',
      rowCount: rows.length,
      sinceFilter: since ?? null,
      statusCode: 200,
      triggeredBy: 'datastream',
    });

    res.json({ table: 'users', count: rows.length, rows });
  } catch (err) {
    await db.insert(datastreamSyncLog).values({
      tableName: 'users',
      eventType: 'error',
      message: err instanceof Error ? err.message : String(err),
      statusCode: 500,
      triggeredBy: 'datastream',
    }).catch(() => {});
    res.status(500).json({ error: 'Export failed', message: String(err) });
  }
}
