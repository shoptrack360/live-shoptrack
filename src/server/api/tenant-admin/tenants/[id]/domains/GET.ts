/**
 * GET /api/tenant-admin/tenants/:id/domains
 * List all custom domains for a tenant. Super-admin only.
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
    const tenantId = parseInt(req.params.id as string, 10);
    if (isNaN(tenantId)) return res.status(400).json({ error: 'INVALID_ID' });

    const rows = extractRows(await db.execute(sql.raw(
      `SELECT id, domain, verified, created_at FROM tenant_domains WHERE tenant_id = ${tenantId} ORDER BY created_at ASC`
    )));
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'DOMAINS_ERROR', message: String(err) });
  }
}
