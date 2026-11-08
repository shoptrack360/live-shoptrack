/**
 * GET /api/portal/product-lines
 *
 * Returns active product lines for the tenant, ordered by sort_order.
 * Uses portal session auth (same pattern as /api/portal/kpis).
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { tenantProductLines } from '../../../db/schema.js';
import { eq, asc, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    if (!tenant) return res.status(401).json({ error: 'Unauthorized' });

    const rows = await db
      .select({ id: tenantProductLines.id, name: tenantProductLines.name, sortOrder: tenantProductLines.sortOrder })
      .from(tenantProductLines)
      .where(and(
        eq(tenantProductLines.tenantId, tenant.id),
        eq(tenantProductLines.active, 1 as unknown as boolean),
      ))
      .orderBy(asc(tenantProductLines.sortOrder), asc(tenantProductLines.name));

    res.json(rows.map(r => ({ id: r.id, name: r.name })));
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch product lines', message: String(err) });
  }
}
