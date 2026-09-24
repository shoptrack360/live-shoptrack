/**
 * GET /api/tenant-admin/tenants/:id/audit-log
 * Returns paginated audit log for a specific tenant. Super-admin only.
 */
import type { Request, Response } from 'express';
import { db } from '../../../../../db/client.js';
import { sql } from 'drizzle-orm';

function extractRows(result: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as Array<Record<string, unknown>>;
  if (Array.isArray(result)) return result as Array<Record<string, unknown>>;
  return ((result as { rows?: unknown[] }).rows ?? []) as Array<Record<string, unknown>>;
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenantId = parseInt(String(req.params.id), 10);
    if (isNaN(tenantId)) return res.status(400).json({ error: 'INVALID_ID' });

    const page  = Math.max(1, parseInt(String(req.query.page  ?? '1'),  10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? '50'), 10) || 50));
    const offset = (page - 1) * limit;

    const countRows = extractRows(await db.execute(sql.raw(
      `SELECT COUNT(*) AS total FROM audit_log WHERE tenant_id = ${tenantId}`
    )));
    const total = Number(countRows[0]?.total ?? 0);

    const rows = extractRows(await db.execute(sql.raw(
      `SELECT id, username, action, entity_type, entity_id, old_value, new_value, ip_address, created_at
       FROM audit_log WHERE tenant_id = ${tenantId}
       ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`
    )));

    res.json({ total, page, limit, rows });
  } catch (err) {
    res.status(500).json({ error: 'AUDIT_LOG_ERROR', message: String(err) });
  }
}
