/**
 * DELETE /api/planning/product-structure/:id
 * Removes a product_structures assignment (does NOT delete task_planning rows).
 */
import type { Request, Response } from 'express';
import { db } from '../../db/index.js';
import { productStructures } from '../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    const existing = await db.select({ id: productStructures.id, aircraftNumber: productStructures.aircraftNumber })
      .from(productStructures)
      .where(and(eq(productStructures.id, id), eq(productStructures.tenantId, tenant.id)))
      .limit(1);

    if (existing.length === 0) return res.status(404).json({ error: 'Not found' });

    await db.delete(productStructures)
      .where(and(eq(productStructures.id, id), eq(productStructures.tenantId, tenant.id)));

    res.json({ ok: true, deleted: existing[0].aircraftNumber });
  } catch (err) {
    res.status(500).json({ error: 'Delete failed', message: String(err) });
  }
}
