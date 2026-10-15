/**
 * POST /api/stockroom/adjust
 *
 * Manual inventory adjustment with required notes.
 * Identity rule: exactly ONE of partNumber or kitNumber must be provided.
 * Writes an ADJUSTMENT movement; quantity may be positive or negative.
 *
 * Body: { partNumber?, kitNumber?, adjustment, performedBy, notes? }
 * Response: { inventory, movement }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { stockroomInventory, stockroomMovements } from '../../../db/schema.js';
import { getTenant } from '../../../middleware/tenant.js';
import { eq } from 'drizzle-orm';
import { lookupInventory, itemLabel } from '../_lookup.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { partNumber, kitNumber, adjustment, performedBy, notes } = req.body as {
      partNumber?: string;
      kitNumber?: string;
      adjustment: number;
      performedBy: string;
      notes?: string;
    };

    const pn = partNumber?.trim() || null;
    const kn = kitNumber?.trim() || null;

    if (!pn && !kn) {
      return res.status(400).json({ error: 'partNumber or kitNumber is required' });
    }
    if (pn && kn) {
      return res.status(400).json({ error: 'Provide partNumber OR kitNumber — not both' });
    }
    if (adjustment === undefined || !performedBy) {
      return res.status(400).json({ error: 'adjustment and performedBy are required' });
    }

    const delta = Number(adjustment);
    if (!Number.isInteger(delta) || delta === 0) {
      return res.status(400).json({ error: 'adjustment must be a non-zero integer' });
    }

    const existing = await lookupInventory(tenant.id, pn, kn);

    if (!existing) {
      return res.status(404).json({ error: `${itemLabel(pn, kn)} not found in stockroom` });
    }

    const newQty = Math.max(0, existing.quantityOnHand + delta);

    await db
      .update(stockroomInventory)
      .set({ quantityOnHand: newQty, updatedAt: new Date() })
      .where(eq(stockroomInventory.id, existing.id));

    const [updated] = await db.select().from(stockroomInventory).where(eq(stockroomInventory.id, existing.id)).limit(1);

    const [movIns] = await db.insert(stockroomMovements).values({
      tenantId: tenant.id,
      partNumber: pn,
      kitNumber: kn,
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
