/**
 * GET /api/wo-template/next-number
 *
 * Returns the next available ST-XXX number, picking up from the HIGHEST
 * existing ST-XXX in work_orders for this tenant.
 * Counter format: ST-010, ST-011, ST-012 … (zero-padded to 3 digits minimum)
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { workOrders } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // Pull all ST-XXX order_numbers for this tenant and find the highest numeric value
    const rows = await db
      .select({ orderNumber: workOrders.orderNumber })
      .from(workOrders)
      .where(eq(workOrders.tenantId, tenant.id));

    let max = 0;
    for (const row of rows) {
      const match = row.orderNumber?.match(/^ST-(\d+)$/);
      if (match) {
        const n = parseInt(match[1], 10);
        if (n > max) max = n;
      }
    }

    const next = max + 1;
    // Pad to at least 3 digits (ST-010, ST-100, ST-1000 …)
    const padded = String(next).padStart(3, '0');
    res.json({ nextNumber: `ST-${padded}` });
  } catch (err) {
    res.status(500).json({ error: 'Failed to get next WO number', message: String(err) });
  }
}
