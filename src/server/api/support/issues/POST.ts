/**
 * POST /api/support/issues
 * Creates a new support issue.
 * Body: { description, tenantName? }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { validatePortalTokenAsync } from '../../../lib/portal-sessions.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { description, tenantName } = req.body as { description?: string; tenantName?: string };

    if (!description?.trim()) {
      return res.status(400).json({ error: 'Description is required' });
    }

    const token = req.headers['x-portal-token'];
    const session = await validatePortalTokenAsync(token);
    const reportedBy = session?.username ?? 'unknown';
    const tName = tenantName?.trim() ?? '';

    await db.execute(
      sql`INSERT INTO support_issues (tenant_id, reported_by, tenant_name, description, status)
          VALUES (${tenant.id}, ${reportedBy}, ${tName}, ${description.trim()}, 'open')`
    );

    res.status(201).json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create support issue', message: String(err) });
  }
}
