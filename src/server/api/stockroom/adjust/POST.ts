/**
 * POST /api/stockroom/adjust
 *
 * Manual inventory adjustment with required notes.
 * Writes an ADJUSTMENT movement; quantity may be positive or negative.
 *
 * Body: { partNumber, adjustment, performedBy, notes }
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
    const { partNumber, adjustment, performedBy, notes } = req.body as {
      partNumber: string;
      adjustment: number;
      performedBy: string;
      notes?: string;
    };

    if (!partNumber || adjustment === undefined || !performedBy) {
      return res.status(400).json({ error: 'partNumber, adjustment, and performedBy are required' });
    }

    const delta = Number(adjustment);
    if (!Number.isInteger(delta) || delta === 0) {
      return res.status(400).json({ error: 'adjustment must be a non-zero integer' });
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

    const newQty = Math.max(0, existing.quantityOnHand + delta);

    await db
      .update(stockroomInventory)
      .set({ quantityOnHand: newQty, updatedAt: new Date() })
      .where(eq(stockroomInventory.id, existing.id));

    const [updated] = await db.select().from(stockroomInventory).where(eq(stockroomInventory.id, existing.id)).limit(1);

    const [movIns] = await db.insert(stockroomMovements).values({
      tenantId: tenant.id,
      partNumber: partNumber.trim(),
      kitNumber: existing.kitNumber ?? null,
      movementType: 'ADJUSTMENT',
      quantity: delta,
      quantityAfter: newQty,
      performedBy: performedBy.trim(),
      notes: notes ? notes.trim() : null,
    });
    const movId = Number((movIns as { insertId: number }).insertId);
    const [movement] = await db.select().from(stockroomMovements).where(eq(stockroomMovements.id, movId)).limit(1);

    return res.status(201).json({ inventory: updated, movement });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to adjust inventory', message: String(err) });
  }
}
