/**
 * GET /api/tenant-admin/tenants
 * Returns all tenants with user count. Super-admin only (enforced by frontend session).
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { sql } from 'drizzle-orm';

function extractRows(result: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as Array<Record<string, unknown>>;
  if (Array.isArray(result)) return result as Array<Record<string, unknown>>;
  return ((result as { rows?: unknown[] }).rows ?? []) as Array<Record<string, unknown>>;
}

export default async function handler(_req: Request, res: Response) {
  try {
    const rows = extractRows(await db.execute(sql.raw(`
      SELECT
        t.id, t.slug, t.name, t.plan, t.active, t.created_at,
        t.itar_controlled, t.contact_email,
        t.qa_email, t.admin_email, t.shop_email,
        COUNT(u.id) AS user_count
      FROM tenants t
      LEFT JOIN users u ON u.tenant_id = t.id AND u.active = 1
      GROUP BY t.id
      ORDER BY t.id ASC
    `)));
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'TENANTS_ERROR', message: String(err) });
  }
}
