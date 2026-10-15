/**
 * POST /api/stockroom/issue
 *
 * Pull a part from the stockroom to the shop.
 * Decrements quantity_on_hand; writes an ISSUE movement.
 * WO#, Task#, and A/C S/N are optional — recorded when provided.
 *
 * Body: { partNumber, quantity, performedBy, referenceWo?, referenceTask?, referenceAcSn?, notes? }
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
    const {
      partNumber,
      quantity,
      performedBy,
      referenceWo,
      referenceTask,
      referenceAcSn,
      notes,
    } = req.body as {
      partNumber: string;
      quantity: number;
      performedBy: string;
      referenceWo?: string;
      referenceTask?: string;
      referenceAcSn?: string;
      notes?: string;
    };

    if (!partNumber || !quantity || !performedBy) {
      return res.status(400).json({ error: 'partNumber, quantity, and performedBy are required' });
    }

    const qty = Number(quantity);
    if (!Number.isInteger(qty) || qty < 1) {
      return res.status(400).json({ error: 'quantity must be a positive integer' });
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
    if (existing.quantityOnHand < qty) {
      return res.status(409).json({
        error: `Insufficient stock — on hand: ${existing.quantityOnHand}, requested: ${qty}`,
      });
    }

    const newQty = existing.quantityOnHand - qty;

    await db
      .update(stockroomInventory)
      .set({ quantityOnHand: newQty, updatedAt: new Date() })
      .where(eq(stockroomInventory.id, existing.id));

    const [updated] = await db.select().from(stockroomInventory).where(eq(stockroomInventory.id, existing.id)).limit(1);

    const [movIns] = await db.insert(stockroomMovements).values({
      tenantId: tenant.id,
      partNumber: partNumber.trim(),
      kitNumber: existing.kitNumber ?? null,
      movementType: 'ISSUE',
      quantity: qty,
      quantityAfter: newQty,
      referenceWo: referenceWo ? referenceWo.trim() : null,
      referenceTask: referenceTask ? referenceTask.trim() : null,
      referenceAcSn: referenceAcSn ? referenceAcSn.trim() : null,
      performedBy: performedBy.trim(),
      notes: notes ? notes.trim() : null,
    });
    const movId = Number((movIns as { insertId: number }).insertId);
    const [movement] = await db.select().from(stockroomMovements).where(eq(stockroomMovements.id, movId)).limit(1);

    return res.status(201).json({ inventory: updated, movement });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to issue from stockroom', message: String(err) });
  }
}
