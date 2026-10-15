/**
 * POST /api/stockroom/count
 *
 * Cycle count — sets quantity_on_hand to the actual physical count.
 * Writes a COUNT movement recording the delta.
 *
 * Body: { partNumber, actualCount, performedBy, notes? }
 * Response: { inventory, movement }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { stockroomInventory, stockroomMovements } from '../../../db/schema.js';
import { getTenant } from '../../../middleware/tenant.js';
import { eq, and } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { partNumber, actualCount, performedBy, notes } = req.body as {
      partNumber: string;
      actualCount: number;
      performedBy: string;
      notes?: string;
    };

    if (!partNumber || actualCount === undefined || !performedBy) {
      return res.status(400).json({ error: 'partNumber, actualCount, and performedBy are required' });
    }

    const count = Number(actualCount);
    if (!Number.isInteger(count) || count < 0) {
      return res.status(400).json({ error: 'actualCount must be a non-negative integer' });
    }

    const [existing] = await db
      .select()
      .from(stockroomInventory)
      .where(and(
        eq(stockroomInventory.tenantId, tenant.id),
        eq(stockroomInventory.partNumber, partNumber.trim()),
      ))
      .limit(1);

    if (!existing) {
      return res.status(404).json({ error: `Part "${partNumber}" not found in stockroom` });
    }

    const delta = count - existing.quantityOnHand;

    await db
      .update(stockroomInventory)
      .set({ quantityOnHand: count, updatedAt: new Date() })
      .where(eq(stockroomInventory.id, existing.id));

    const [updated] = await db.select().from(stockroomInventory).where(eq(stockroomInventory.id, existing.id)).limit(1);

    const [movIns] = await db.insert(stockroomMovements).values({
      tenantId: tenant.id,
      partNumber: partNumber.trim(),
      kitNumber: existing.kitNumber ?? null,
      movementType: 'COUNT',
      quantity: delta,
      quantityAfter: count,
      performedBy: performedBy.trim(),
      notes: notes ? notes.trim() : `Cycle count — previous: ${existing.quantityOnHand}, actual: ${count}`,
    });
    const movId = Number((movIns as { insertId: number }).insertId);
    const [movement] = await db.select().from(stockroomMovements).where(eq(stockroomMovements.id, movId)).limit(1);

    return res.status(201).json({ inventory: updated, movement });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to record cycle count', message: String(err) });
  }
}
