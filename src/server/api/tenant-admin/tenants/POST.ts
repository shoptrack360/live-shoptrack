/**
 * POST /api/tenant-admin/tenants
 * Create a new tenant + seed an owner user with admin role.
 * Body: { name, slug, plan, ownerUsername, ownerBadge, ownerPasscode }
 */
import type { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { db } from '../../../db/client.js';
import { sql } from 'drizzle-orm';
import { logAudit } from '../../../lib/audit.js';

function extractRows(result: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as Array<Record<string, unknown>>;
  if (Array.isArray(result)) return result as Array<Record<string, unknown>>;
  return ((result as { rows?: unknown[] }).rows ?? []) as Array<Record<string, unknown>>;
}

export default async function handler(req: Request, res: Response) {
  try {
    const { name, slug, plan, ownerUsername, ownerBadge, ownerPasscode } = req.body as {
      name: string; slug: string; plan?: string;
      ownerUsername: string; ownerBadge: string; ownerPasscode: string;
    };

    if (!name?.trim() || !slug?.trim() || !ownerUsername?.trim() || !ownerBadge?.trim() || !ownerPasscode?.trim()) {
      return res.status(400).json({ error: 'FIELDS_REQUIRED', message: 'name, slug, ownerUsername, ownerBadge, ownerPasscode are required' });
    }

    const cleanSlug = slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
    const resolvedPlan = plan?.trim() || 'starter';

    // Check slug uniqueness
    const existing = extractRows(await db.execute(sql.raw(
      `SELECT id FROM tenants WHERE slug = '${cleanSlug.replace(/'/g, "''")}' LIMIT 1`
    )));
    if (existing.length) {
      return res.status(409).json({ error: 'SLUG_TAKEN', message: `Slug "${cleanSlug}" is already in use` });
    }

    // Insert tenant
    await db.execute(sql.raw(
      `INSERT INTO tenants (slug, name, plan, active) VALUES ('${cleanSlug}', '${name.trim().replace(/'/g, "''")}', '${resolvedPlan}', 1)`
    ));
    const tenantRows = extractRows(await db.execute(sql.raw(
      `SELECT id FROM tenants WHERE slug = '${cleanSlug}' LIMIT 1`
    )));
    const tenantId = Number(tenantRows[0]?.id);

    // Seed owner user
    const hash = await bcrypt.hash(ownerPasscode.trim(), 12);
    await db.execute(sql.raw(
      `INSERT INTO users (tenant_id, username, badge_number, passcode_hash, role, active)
       VALUES (${tenantId}, '${ownerUsername.trim().replace(/'/g, "''")}', '${ownerBadge.trim().replace(/'/g, "''")}', '${hash}', 'admin', 1)`
    ));

    logAudit(req, res, {
      action: 'TENANT_CREATE',
      entityType: 'tenant',
      entityId: String(tenantId),
      newValue: { slug: cleanSlug, name: name.trim(), plan: resolvedPlan, ownerUsername: ownerUsername.trim() },
    });

    res.status(201).json({ ok: true, tenantId, slug: cleanSlug });
  } catch (err) {
    res.status(500).json({ error: 'TENANT_CREATE_ERROR', message: String(err) });
  }
}
