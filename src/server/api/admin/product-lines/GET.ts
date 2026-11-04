/**
 * GET /api/admin/product-lines
 * Returns all active product lines for the tenant, ordered by sort_order.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { tenantProductLines } from '../../../db/schema.js';
import { eq, asc } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    if (!tenant) return res.status(401).json({ error: 'Unauthorized' });

    const rows = await db
      .select()
      .from(tenantProductLines)
      .where(eq(tenantProductLines.tenantId, tenant.id))
      .orderBy(asc(tenantProductLines.sortOrder), asc(tenantProductLines.name));

    res.json(rows.map(r => ({
      id:                   r.id,
      name:                 r.name,
      sortOrder:            r.sortOrder,
      active:               r.active === (1 as unknown as boolean),
      targetAircraftInFlow: r.targetAircraftInFlow ?? 10,
      createdAt:            r.createdAt,
    })));
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch product lines', message: String(err) });
  }
}
