/**
 * POST /api/inventory/inspect
 *
 * Stage 1 — Rec Insp submits an inspection result for a kit/part row.
 * - Writes a timestamped entry to receiving_inspection (with quantity)
 * - Updates inventory_tracker qty columns + recalculates status
 *
 * Body: { inventoryId, name, stampNumber, status, quantity, recNcrNumber? }
 *
 * Inspection results:
 *   "Approved - move to Stockroom"  → qtyStockRoom += qty
 *   "Rejected - need NCR"           → qtyQuarantine += qty, kitState = "Quarantine"
 *   "Rejected - return to Vendor"   → no qty change (parts leave the building)
 *   "Rejected - move to Quarantine" → qtyQuarantine += qty, kitState = "Quarantine"
 *
 * Auto-status rules (applied after every update):
 *   qtyStockRoom > 0                                → "In Stock"
 *   qtyStockRoom = 0 AND (qtyShop|qtyStaging) > 0  → "Temporarily Unavailable"
 *   all qty = 0                                     → "Re-purchase Needed"
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { inventoryTracker, receivingInspection, aircraftSummary } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { validatePortalTokenAsync } from '../../../lib/portal-sessions.js';
import { randomBytes } from 'crypto';
import { syncInventorySummary } from '../../../lib/sync-inventory-summary.js';

const VALID_STATUSES = [
  'Approved - move to Stockroom',
  'Rejected - need NCR',
  'Rejected - return to Vendor',
  'Rejected - move to Quarantine',
] as const;

type InspectionStatus = typeof VALID_STATUSES[number];

function calcStatus(qtyStockRoom: number, qtyShop: number, qtyStaging: number): string {
  if (qtyStockRoom > 0) return 'In Stock';
  if (qtyShop > 0 || qtyStaging > 0) return 'Temporarily Unavailable';
  return 'Re-purchase Needed';
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    const portalToken = req.headers['x-portal-token'] as string | undefined;
    // Async variant guarantees the in-memory cache is fully loaded (or falls
    // back to DB) before checking, preventing the race condition where cache
    // hasn't finished loading after a server restart, which caused isAdminRole
    // to resolve false and blocked admin inventory inspections with "stampNumber is also required."
    const session = portalToken ? await validatePortalTokenAsync(portalToken) : null;
    const isAdminRole = session ? ['admin', 'system', 'owner'].includes(session.role.toLowerCase()) : false;

    const { inventoryId, name, stampNumber, status, quantity, recNcrNumber } =
      req.body as {
        inventoryId?: number;
        name?: string;
        stampNumber?: string;
        status?: string;
        quantity?: number;
        recNcrNumber?: string;
      };

    // Validate required fields — admin/system/owner bypass stamp requirement
    if (!inventoryId || !name?.trim() || (!isAdminRole && !stampNumber?.trim()) || !status) {
      return res.status(400).json({ error: 'inventoryId, name, and status are required' + (!isAdminRole ? '; stampNumber is also required' : '') });
    }
    if (!VALID_STATUSES.includes(status as InspectionStatus)) {
      return res.status(400).json({ error: 'Invalid status value' });
    }
    const qty = Math.max(1, Math.floor(Number(quantity) || 1));

    // Verify the inventory row belongs to this tenant (via aircraft_summary cross-check)
    const [invRow] = await db
      .select()
      .from(inventoryTracker)
      .where(eq(inventoryTracker.id, inventoryId))
      .limit(1);

    if (!invRow) return res.status(404).json({ error: 'Inventory item not found' });

    const summaryRows = await db
      .select({ aircraftNumber: aircraftSummary.aircraftNumber })
      .from(aircraftSummary)
      .where(eq(aircraftSummary.tenantId, tenant.id));

    const tenantSNs = new Set(summaryRows.map((r) => r.aircraftNumber.trim()));
    if (!tenantSNs.has(invRow.aircraftNumber.trim())) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    // Generate a unique log ID
    const logId = randomBytes(4).toString('hex');

    // Write to receiving_inspection
    await db.insert(receivingInspection).values({
      tenantId:     tenant.id,
      logId,
      name:         name.trim(),
      stampNumber:  isAdminRole ? 'N/A — admin role' : (stampNumber?.trim() ?? ''),
      poNumber:     invRow.poNumber ?? '',
      kitNumber:    invRow.itemName ?? null,
      recNcrNumber: recNcrNumber?.trim() || null,
      status,
      quantity:     qty,
      dateTime:     new Date(),
    });

    // Calculate new qty values based on inspection result
    let newQtyStockRoom  = invRow.qtyStockRoom  ?? 0;
    let newQtyQuarantine = invRow.qtyQuarantine ?? 0;
    let newKitState      = invRow.kitState;

    switch (status as InspectionStatus) {
      case 'Approved - move to Stockroom':
        newQtyStockRoom += qty;
        newKitState = 'Stock Room';
        break;
      case 'Rejected - need NCR':
        newQtyQuarantine += qty;
        newKitState = 'Quarantine';
        break;
      case 'Rejected - return to Vendor':
        // Parts leave the building — no qty change
        break;
      case 'Rejected - move to Quarantine':
        newQtyQuarantine += qty;
        newKitState = 'Quarantine';
        break;
    }

    const newStatus = calcStatus(
      newQtyStockRoom,
      invRow.qtyShop    ?? 0,
      invRow.qtyStaging ?? 0,
    );

    await db
      .update(inventoryTracker)
      .set({
        status:       newStatus,
        kitState:     newKitState,
        qtyStockRoom: newQtyStockRoom,
        qtyQuarantine: newQtyQuarantine,
      })
      .where(eq(inventoryTracker.id, inventoryId));

    // Sync aircraft_summary inventory totals for this S/N
    void syncInventorySummary(invRow.aircraftNumber);

    res.status(201).json({
      ok: true,
      logId,
      status:       newStatus,
      kitState:     newKitState,
      qtyStockRoom: newQtyStockRoom,
      qtyShop:      invRow.qtyShop    ?? 0,
      qtyStaging:   invRow.qtyStaging ?? 0,
      qtyQuarantine: newQtyQuarantine,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to submit inspection', message: String(err) });
  }
}
