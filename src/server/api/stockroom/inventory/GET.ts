/**
 * GET /api/stockroom/inventory
 *
 * Returns all inventory rows for the tenant.
 * Each row carries either partNumber or kitNumber (never both).
 * Adds a computed `reorderFlag` boolean (quantityOnHand < reorderThreshold).
 * Sorted: kits first (alphabetically), then parts (alphabetically).
 *
 * Response: { inventory: InventoryRow[] }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { stockroomInventory } from '../../../db/schema.js';
import { getTenant } from '../../../middleware/tenant.js';
import { eq } from 'drizzle-orm';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    const rows = await db
      .select()
      .from(stockroomInventory)
      .where(eq(stockroomInventory.tenantId, tenant.id));

    // Sort: kits first (by kitNumber), then parts (by partNumber)
    rows.sort((a, b) => {
      const aKey = a.kitNumber ? `0_${a.kitNumber}` : `1_${a.partNumber ?? ''}`;
      const bKey = b.kitNumber ? `0_${b.kitNumber}` : `1_${b.partNumber ?? ''}`;
      return aKey.localeCompare(bKey);
    });

    const inventory = rows.map(r => ({
      ...r,
      reorderFlag: r.quantityOnHand < r.reorderThreshold,
    }));

    return res.json({ inventory });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch inventory', message: String(err) });
  }
}
