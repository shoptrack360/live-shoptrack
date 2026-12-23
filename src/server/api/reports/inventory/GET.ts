/**
 * GET /api/reports/inventory
 * Returns current stockroom_inventory snapshot for the tenant.
 * Used by both the panel InventoryReport component and the standalone /reports/inventory page.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { stockroomInventory } from '../../../db/schema.js';
import { eq, desc } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    const rows = await db
      .select()
      .from(stockroomInventory)
      .where(eq(stockroomInventory.tenantId, tenant.id))
      .orderBy(desc(stockroomInventory.id))
      .limit(1000);

    const inventory = rows.map((r) => ({
      ...r,
      reorderFlag: r.quantityOnHand < r.reorderThreshold,
    }));

    res.json({ inventory });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch inventory', message: String(error) });
  }
}
