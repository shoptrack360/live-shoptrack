/**
 * POST /api/stockroom/receive
 *
 * Confirms an APPROVED receiving record has been physically moved to the stockroom.
 * Identity rule: exactly ONE of partNumber or kitNumber must be provided — never both.
 *
 * - Upserts stockroom_inventory (adds quantity to existing row or creates new)
 * - Writes a RECEIVE movement row
 * - Stamps stocked_at on the receiving_log record
 * - If a matching inventory_tracker row exists (by kit/part number), increments
 *   its qty_stock_room and recalculates status, then calls syncInventorySummary
 *   so aircraft_summary dashboard buckets stay current.
 *
 * Body: { riId?, partNumber?, kitNumber?, partDescription?, quantity, poNumber?, performedBy }
 * Response: { inventory, movement }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { stockroomInventory, stockroomMovements, receivingLog, inventoryTracker } from '../../../db/schema.js';
import { getTenant } from '../../../middleware/tenant.js';
import { eq, and } from 'drizzle-orm';
import { lookupInventory } from '../_lookup.js';
import { syncInventorySummary } from '../../../lib/sync-inventory-summary.js';

// ── Auto-status rule (mirrors POST /api/inventory/inspect) ────────────────────
function calcInvStatus(qtyStockRoom: number, qtyShop: number, qtyStaging: number): string {
  if (qtyStockRoom > 0) return 'In Stock';
  if (qtyShop > 0 || qtyStaging > 0) return 'Temporarily Unavailable';
  return 'Re-purchase Needed';
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const {
      riId,
      partNumber,
      kitNumber,
      partDescription,
      quantity,
      poNumber,
      performedBy,
    } = req.body as {
      riId?: number;
      partNumber?: string;
      kitNumber?: string;
      partDescription?: string;
      quantity: number;
      poNumber?: string;
      performedBy: string;
    };

    const pn = partNumber?.trim() || null;
    const kn = kitNumber?.trim() || null;

    if (!pn && !kn) {
      return res.status(400).json({ error: 'partNumber or kitNumber is required (not both)' });
    }
    if (pn && kn) {
      return res.status(400).json({ error: 'Provide partNumber OR kitNumber — not both' });
    }
    if (!quantity || !performedBy) {
      return res.status(400).json({ error: 'quantity and performedBy are required' });
    }

    const qty = Number(quantity);
    if (!Number.isInteger(qty) || qty < 1) {
      return res.status(400).json({ error: 'quantity must be a positive integer' });
    }

    // ── 1. Upsert stockroom_inventory ─────────────────────────────────────────
    const existing = await lookupInventory(tenant.id, pn, kn);

    let newQty: number;
    let inventoryRow: typeof existing;

    if (existing) {
      newQty = existing.quantityOnHand + qty;
      await db
        .update(stockroomInventory)
        .set({
          quantityOnHand: newQty,
          partDescription: partDescription ? partDescription.trim() : existing.partDescription,
          updatedAt: new Date(),
        })
        .where(eq(stockroomInventory.id, existing.id));
      const [updated] = await db.select().from(stockroomInventory).where(eq(stockroomInventory.id, existing.id)).limit(1);
      inventoryRow = updated;
    } else {
      newQty = qty;
      const [ins] = await db.insert(stockroomInventory).values({
        tenantId: tenant.id,
        partNumber: pn,
        kitNumber: kn,
        partDescription: partDescription ? partDescription.trim() : null,
        quantityOnHand: newQty,
        reorderThreshold: 3,
        location: null,
      });
      const insertId = Number((ins as { insertId: number }).insertId);
      const [created] = await db.select().from(stockroomInventory).where(eq(stockroomInventory.id, insertId)).limit(1);
      inventoryRow = created;
    }

    // ── 2. Write RECEIVE movement ─────────────────────────────────────────────
    const [movIns] = await db.insert(stockroomMovements).values({
      tenantId: tenant.id,
      partNumber: pn,
      kitNumber: kn,
      movementType: 'RECEIVE',
      quantity: qty,
      quantityAfter: newQty,
      referencePo: poNumber ? poNumber.trim() : null,
      referenceRiId: riId ? String(riId) : null,
      performedBy: performedBy.trim(),
      notes: `Received from RI${riId ? ` #${riId}` : ''}`,
    });
    const movId = Number((movIns as { insertId: number }).insertId);
    const [movement] = await db.select().from(stockroomMovements).where(eq(stockroomMovements.id, movId)).limit(1);

    // ── 3. Stamp stocked_at on the receiving_log record ───────────────────────
    if (riId) {
      await db
        .update(receivingLog)
        .set({ stockedAt: new Date() })
        .where(and(eq(receivingLog.id, riId), eq(receivingLog.tenantId, tenant.id)));
    }

    // ── 4. Sync inventory_tracker if a matching row exists ────────────────────
    // inventory_tracker rows are keyed by (partNumber, aircraftNumber) where
    // partNumber is used as the kit identifier. We match on the kit/part value
    // across all aircraft for this tenant's aircraft set. If a row is found,
    // increment its qty_stock_room and recalculate status + call syncInventorySummary
    // so the G-Dash / Metrics dashboard buckets stay current.
    // If no row exists (part not yet imported), we skip silently — the stockroom
    // module is the source of truth for pre-aircraft bin stock.
    try {
      const kitKey = kn ?? pn;
      if (kitKey) {
        // Find matching inventory_tracker rows by partNumber (kit identifier field)
        const invRows = await db
          .select()
          .from(inventoryTracker)
          .where(eq(inventoryTracker.partNumber, kitKey));

        for (const invRow of invRows) {
          const newQtyStockRoom = (invRow.qtyStockRoom ?? 0) + qty;
          const newStatus = calcInvStatus(
            newQtyStockRoom,
            invRow.qtyShop ?? 0,
            invRow.qtyStaging ?? 0,
          );
          await db
            .update(inventoryTracker)
            .set({
              qtyStockRoom: newQtyStockRoom,
              kitState: 'Stock Room',
              status: newStatus,
            })
            .where(eq(inventoryTracker.id, invRow.id));

          // Sync aircraft_summary dashboard buckets for this aircraft
          await syncInventorySummary(invRow.aircraftNumber);
        }
      }
    } catch {
      // Non-fatal: stockroom_inventory is already updated; inventory_tracker sync
      // failure should not roll back the primary operation.
    }

    return res.status(201).json({ inventory: inventoryRow, movement });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to receive into stockroom', message: String(err) });
  }
}
