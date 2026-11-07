/**
 * PATCH /api/inventory/:id/move
 *
 * Moves a quantity of a kit/part between locations.
 * Locations: stockRoom | shop | staging | quarantine
 *
 * Body: { from, to, quantity, movedBy, stampNumber?, notes? }
 *
 * Validates:
 *  - from !== to
 *  - quantity >= 1
 *  - source location has enough qty
 *
 * Recalculates status after move:
 *  qtyStockRoom > 0                          → "In Stock"
 *  qtyStockRoom = 0 AND (qtyShop|qtyStaging) → "Temporarily Unavailable"
 *  all qty = 0                               → "Re-purchase Needed"
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { inventoryTracker, aircraftSummary } from '../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { getTenant } from '../../../../middleware/tenant.js';

type Location = 'stockRoom' | 'shop' | 'staging' | 'quarantine';

const QTY_COL: Record<Location, keyof typeof inventoryTracker.$inferSelect> = {
  stockRoom:  'qtyStockRoom',
  shop:       'qtyShop',
  staging:    'qtyStaging',
  quarantine: 'qtyQuarantine',
};

function deriveStatus(qtyStockRoom: number, qtyShop: number, qtyStaging: number): string {
  if (qtyStockRoom > 0) return 'In Stock';
  if (qtyShop > 0 || qtyStaging > 0) return 'Temporarily Unavailable';
  return 'Re-purchase Needed';
}

export default async function handler(req: Request<{ id: string }>, res: Response) {
  try {
    const tenant = getTenant(res);
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    const { from, to, quantity, movedBy, stampNumber, notes } = req.body as {
      from?: string; to?: string; quantity?: number;
      movedBy?: string; stampNumber?: string; notes?: string;
    };

    if (!from || !to) return res.status(400).json({ error: 'from and to are required' });
    if (from === to) return res.status(400).json({ error: 'from and to must be different' });
    if (!Object.keys(QTY_COL).includes(from) || !Object.keys(QTY_COL).includes(to)) {
      return res.status(400).json({ error: 'Invalid location' });
    }
    const qty = Number(quantity);
    if (!qty || qty < 1 || !Number.isInteger(qty)) {
      return res.status(400).json({ error: 'quantity must be a positive integer' });
    }
    if (!movedBy?.trim()) return res.status(400).json({ error: 'movedBy is required' });

    // Fetch row and verify tenant ownership
    const [row] = await db.select().from(inventoryTracker).where(eq(inventoryTracker.id, id));
    if (!row) return res.status(404).json({ error: 'Row not found' });

    // Tenant check — rows with empty aircraftNumber are tenant-wide; others must match
    const sn = row.aircraftNumber.trim();
    if (sn !== '') {
      const summaryRows = await db
        .select({ aircraftNumber: aircraftSummary.aircraftNumber })
        .from(aircraftSummary)
        .where(eq(aircraftSummary.tenantId, tenant.id));
      const tenantSNs = new Set(summaryRows.map((r) => r.aircraftNumber.trim()));
      if (!tenantSNs.has(sn)) return res.status(403).json({ error: 'Forbidden' });
    }

    // Check source has enough qty
    const fromCol = QTY_COL[from as Location];
    const currentFrom = (row[fromCol] as number) ?? 0;
    if (currentFrom < qty) {
      return res.status(400).json({ error: `Only ${currentFrom} unit(s) available in ${from}` });
    }

    const toCol = QTY_COL[to as Location];
    const currentTo = (row[toCol] as number) ?? 0;

    const newFrom = currentFrom - qty;
    const newTo   = currentTo   + qty;

    // Build update object
    const updateObj: Partial<typeof inventoryTracker.$inferInsert> = {
      [fromCol]: newFrom,
      [toCol]:   newTo,
    };

    // Derive new status from updated qty values
    const newStockRoom  = fromCol === 'qtyStockRoom' ? newFrom : toCol === 'qtyStockRoom' ? newTo : (row.qtyStockRoom ?? 0);
    const newShop       = fromCol === 'qtyShop'      ? newFrom : toCol === 'qtyShop'      ? newTo : (row.qtyShop      ?? 0);
    const newStaging    = fromCol === 'qtyStaging'   ? newFrom : toCol === 'qtyStaging'   ? newTo : (row.qtyStaging   ?? 0);
    updateObj.status = deriveStatus(newStockRoom, newShop, newStaging);

    await db.update(inventoryTracker).set(updateObj).where(eq(inventoryTracker.id, id));

    // Return updated qty snapshot
    res.json({
      ok: true,
      status:        updateObj.status,
      qtyStockRoom:  newStockRoom,
      qtyShop:       newShop,
      qtyStaging:    newStaging,
      qtyQuarantine: fromCol === 'qtyQuarantine' ? newFrom : toCol === 'qtyQuarantine' ? newTo : (row.qtyQuarantine ?? 0),
      movedBy:       movedBy.trim(),
      notes:         notes?.trim() ?? null,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to move parts', message: String(err) });
  }
}
