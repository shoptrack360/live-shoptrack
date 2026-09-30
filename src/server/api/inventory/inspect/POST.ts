/**
 * POST /api/inventory/inspect
 *
 * Rec Insp submits an inspection result for a kit row.
 * - Writes a timestamped entry to receiving_inspection
 * - Updates inventory_tracker status and kit_state to match
 *
 * Body: { inventoryId, name, stampNumber, status, recNcrNumber? }
 *
 * Status → kit_state mapping:
 *   "Approved - move to Stockroom"  → kit_state = "Stock Room",  status = "In stock"
 *   "Rejected - need NCR"           → kit_state = "Quarantine",  status = "Temporarily unavailable"
 *   "Rejected - return to Vendor"   → kit_state = "Quarantine",  status = "Re-purchase needed"
 *   "Rejected - move to Quarantine" → kit_state = "Quarantine",  status = "Temporarily unavailable"
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { inventoryTracker, receivingInspection, aircraftSummary } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { randomBytes } from 'crypto';

const VALID_STATUSES = [
  'Approved - move to Stockroom',
  'Rejected - need NCR',
  'Rejected - return to Vendor',
  'Rejected - move to Quarantine',
] as const;

type InspectionStatus = typeof VALID_STATUSES[number];

function mapToInventoryStatus(status: InspectionStatus): { status: string; kitState: string } {
  switch (status) {
    case 'Approved - move to Stockroom':
      return { status: 'In stock',                  kitState: 'Stock Room'  };
    case 'Rejected - need NCR':
      return { status: 'Temporarily unavailable',   kitState: 'Quarantine'  };
    case 'Rejected - return to Vendor':
      return { status: 'Re-purchase needed',         kitState: 'Quarantine'  };
    case 'Rejected - move to Quarantine':
      return { status: 'Temporarily unavailable',   kitState: 'Quarantine'  };
  }
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { inventoryId, name, stampNumber, status, recNcrNumber } =
      req.body as {
        inventoryId?: number;
        name?: string;
        stampNumber?: string;
        status?: string;
        recNcrNumber?: string;
      };

    // Validate required fields
    if (!inventoryId || !name?.trim() || !stampNumber?.trim() || !status) {
      return res.status(400).json({ error: 'inventoryId, name, stampNumber, and status are required' });
    }
    if (!VALID_STATUSES.includes(status as InspectionStatus)) {
      return res.status(400).json({ error: 'Invalid status value' });
    }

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
      stampNumber:  stampNumber.trim(),
      poNumber:     invRow.poNumber ?? '',
      kitNumber:    invRow.itemName ?? null,
      recNcrNumber: recNcrNumber?.trim() || null,
      status,
      dateTime:     new Date(),
    });

    // Update inventory_tracker status + kitState
    const { status: newStatus, kitState: newKitState } = mapToInventoryStatus(status as InspectionStatus);
    await db
      .update(inventoryTracker)
      .set({ status: newStatus, kitState: newKitState })
      .where(eq(inventoryTracker.id, inventoryId));

    res.status(201).json({ ok: true, logId, status: newStatus, kitState: newKitState });
  } catch (err) {
    res.status(500).json({ error: 'Failed to submit inspection', message: String(err) });
  }
}
