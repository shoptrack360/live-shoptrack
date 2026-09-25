/**
 * DELETE /api/tenant-admin/tenants/:id/domains/:domainId
 * Remove a custom domain from a tenant. Super-admin only.
 */
import type { Request, Response } from 'express';
import { db } from '../../../../../../db/client.js';
import { sql } from 'drizzle-orm';
import { logAudit } from '../../../../../../lib/audit.js';
import { invalidateTenantCache } from '../../../../../../middleware/tenant.js';

function extractRows(result: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as Array<Record<string, unknown>>;
  if (Array.isArray(result)) return result as Array<Record<string, unknown>>;
  return ((result as { rows?: unknown[] }).rows ?? []) as Array<Record<string, unknown>>;
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenantId  = parseInt(req.params.id as string, 10);
    const domainId  = parseInt(req.params.domainId as string, 10);
    if (isNaN(tenantId) || isNaN(domainId)) return res.status(400).json({ error: 'INVALID_ID' });

    // Fetch domain string before deleting (for cache invalidation + audit)
    const rows = extractRows(await db.execute(sql.raw(
      `SELECT domain FROM tenant_domains WHERE id = ${domainId} AND tenant_id = ${tenantId} LIMIT 1`
    )));
    if (!rows.length) return res.status(404).json({ error: 'NOT_FOUND' });

    const domainStr = String(rows[0].domain);

    await db.execute(sql.raw(
      `DELETE FROM tenant_domains WHERE id = ${domainId} AND tenant_id = ${tenantId}`
    ));

    invalidateTenantCache(`domain:${domainStr}`);

    logAudit(req, res, {
      action: 'TENANT_DOMAIN_REMOVE',
      entityType: 'tenant_domain',
      entityId: String(tenantId),
      oldValue: { domain: domainStr },
    });

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'DOMAIN_DELETE_ERROR', message: String(err) });
  }
}
