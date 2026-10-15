/**
 * GET /api/stockroom/inventory
 *
 * Returns all inventory rows for the tenant, sorted by part number.
 * Adds a computed `reorderFlag` boolean (quantityOnHand < reorderThreshold).
 *
 * Response: { inventory: InventoryRow[] }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { stockroomInventory } from '../../../db/schema.js';
import { getTenant } from '../../../middleware/tenant.js';
import { eq, asc } from 'drizzle-orm';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    const rows = await db
      .select()
      .from(stockroomInventory)
      .where(eq(stockroomInventory.tenantId, tenant.id))
      .orderBy(asc(stockroomInventory.partNumber));

    const inventory = rows.map(r => ({
      ...r,
      reorderFlag: r.quantityOnHand < r.reorderThreshold,
    }));

    return res.json({ inventory });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch inventory', message: String(err) });
  }
}
