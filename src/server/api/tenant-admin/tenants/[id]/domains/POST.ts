/**
 * POST /api/tenant-admin/tenants/:id/domains
 * Add a custom domain to a tenant. Super-admin only.
 * Body: { domain: string }
 */
import type { Request, Response } from 'express';
import { db } from '../../../../../db/client.js';
import { sql } from 'drizzle-orm';
import { logAudit } from '../../../../../lib/audit.js';
import { invalidateTenantCache } from '../../../../../middleware/tenant.js';

function extractRows(result: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as Array<Record<string, unknown>>;
  if (Array.isArray(result)) return result as Array<Record<string, unknown>>;
  return ((result as { rows?: unknown[] }).rows ?? []) as Array<Record<string, unknown>>;
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenantId = parseInt(req.params.id as string, 10);
    if (isNaN(tenantId)) return res.status(400).json({ error: 'INVALID_ID' });

    const { domain } = req.body as { domain?: string };
    if (!domain?.trim()) return res.status(400).json({ error: 'DOMAIN_REQUIRED', message: 'domain is required' });

    // Normalize: lowercase, strip protocol/path
    const clean = domain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');

    // Check uniqueness
    const existing = extractRows(await db.execute(sql.raw(
      `SELECT id FROM tenant_domains WHERE domain = '${clean.replace(/'/g, "''")}' LIMIT 1`
    )));
    if (existing.length) {
      return res.status(409).json({ error: 'DOMAIN_TAKEN', message: `Domain "${clean}" is already assigned` });
    }

    await db.execute(sql.raw(
      `INSERT INTO tenant_domains (tenant_id, domain, verified) VALUES (${tenantId}, '${clean.replace(/'/g, "''")}', 0)`
    ));

    // Invalidate cache so the middleware picks up the new domain immediately
    invalidateTenantCache(`domain:${clean}`);

    logAudit(req, res, {
      action: 'TENANT_DOMAIN_ADD',
      entityType: 'tenant_domain',
      entityId: String(tenantId),
      newValue: { domain: clean },
    });

    res.status(201).json({ ok: true, domain: clean });
  } catch (err) {
    res.status(500).json({ error: 'DOMAIN_ADD_ERROR', message: String(err) });
  }
}
