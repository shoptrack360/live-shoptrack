/**
 * POST /api/stockroom/move
 *
 * Stage 2 — Stockroom personnel logs a movement for a kit/part.
 *
 * Body: { inventoryId, action, quantity, movedBy }
 *
 * Actions:
 *   "confirm-shelf"    → no qty change; writes log entry only (confirms physical receipt)
 *   "move-to-shop"     → qtyStockRoom -= qty; qtyShop += qty
 *   "move-to-staging"  → qtyStockRoom -= qty; qtyStaging += qty
 *
 * Status is recalculated after every update.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { inventoryTracker, stockroomMovement, aircraftSummary } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { syncInventorySummary } from '../../../lib/sync-inventory-summary.js';

const VALID_ACTIONS = ['confirm-shelf', 'move-to-shop', 'move-to-staging'] as const;
type StockroomAction = typeof VALID_ACTIONS[number];

function calcStatus(qtyStockRoom: number, qtyShop: number, qtyStaging: number): string {
  if (qtyStockRoom > 0) return 'In Stock';
  if (qtyShop > 0 || qtyStaging > 0) return 'Temporarily Unavailable';
  return 'Re-purchase Needed';
}

function calcKitState(qtyStockRoom: number, qtyShop: number, qtyStaging: number, current: string | null): string {
  if (qtyShop > 0 && qtyStaging === 0 && qtyStockRoom === 0) return 'Moved to Shop';
  if (qtyStaging > 0 && qtyShop === 0 && qtyStockRoom === 0) return 'Staging';
  if (qtyStockRoom > 0) return 'Stock Room';
  return current ?? 'Stock Room';
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { inventoryId, action, quantity, movedBy } =
      req.body as {
        inventoryId?: number;
        action?: string;
        quantity?: number;
        movedBy?: string;
      };

    if (!inventoryId || !action || !movedBy?.trim()) {
      return res.status(400).json({ error: 'inventoryId, action, and movedBy are required' });
    }
    if (!VALID_ACTIONS.includes(action as StockroomAction)) {
      return res.status(400).json({ error: 'Invalid action. Must be confirm-shelf, move-to-shop, or move-to-staging' });
    }

    const qty = Math.max(0, Math.floor(Number(quantity) || 0));
    if (action !== 'confirm-shelf' && qty < 1) {
      return res.status(400).json({ error: 'quantity must be at least 1 for movement actions' });
    }

    // Fetch the inventory row
    const [invRow] = await db
      .select()
      .from(inventoryTracker)
      .where(eq(inventoryTracker.id, inventoryId))
      .limit(1);

    if (!invRow) return res.status(404).json({ error: 'Inventory item not found' });

    // Tenant check via aircraft_summary
    const summaryRows = await db
      .select({ aircraftNumber: aircraftSummary.aircraftNumber })
      .from(aircraftSummary)
      .where(eq(aircraftSummary.tenantId, tenant.id));

    const tenantSNs = new Set(summaryRows.map((r) => r.aircraftNumber.trim()));
    if (!tenantSNs.has(invRow.aircraftNumber.trim())) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    let newQtyStockRoom = invRow.qtyStockRoom ?? 0;
    let newQtyShop      = invRow.qtyShop      ?? 0;
    let newQtyStaging   = invRow.qtyStaging   ?? 0;

    switch (action as StockroomAction) {
      case 'confirm-shelf':
        // No qty change — just log the confirmation
        break;
      case 'move-to-shop':
        if (qty > newQtyStockRoom) {
          return res.status(400).json({ error: `Cannot move ${qty} units — only ${newQtyStockRoom} on shelf` });
        }
        newQtyStockRoom -= qty;
        newQtyShop      += qty;
        break;
      case 'move-to-staging':
        if (qty > newQtyStockRoom) {
          return res.status(400).json({ error: `Cannot move ${qty} units — only ${newQtyStockRoom} on shelf` });
        }
        newQtyStockRoom -= qty;
        newQtyStaging   += qty;
        break;
    }

    const newStatus   = calcStatus(newQtyStockRoom, newQtyShop, newQtyStaging);
    const newKitState = calcKitState(newQtyStockRoom, newQtyShop, newQtyStaging, invRow.kitState);

    // Write movement log
    await db.insert(stockroomMovement).values({
      tenantId:    tenant.id,
      inventoryId,
      action,
      quantity:    qty,
      movedBy:     movedBy.trim(),
      dateTime:    new Date(),
    });

    // Update inventory_tracker
    await db
      .update(inventoryTracker)
      .set({
        status:       newStatus,
        kitState:     newKitState,
        qtyStockRoom: newQtyStockRoom,
        qtyShop:      newQtyShop,
        qtyStaging:   newQtyStaging,
      })
      .where(eq(inventoryTracker.id, inventoryId));

    // Sync aircraft_summary inventory totals for this S/N
    void syncInventorySummary(invRow.aircraftNumber);

    res.status(201).json({
      ok: true,
      status:       newStatus,
      kitState:     newKitState,
      qtyStockRoom: newQtyStockRoom,
      qtyShop:      newQtyShop,
      qtyStaging:   newQtyStaging,
      qtyQuarantine: invRow.qtyQuarantine ?? 0,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to log stockroom movement', message: String(err) });
  }
}
