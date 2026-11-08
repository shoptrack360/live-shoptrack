/**
 * PATCH /api/inventory/:id/part-number
 *
 * Updates the part_number field on a single inventory_tracker row.
 * Scoped to the current tenant via aircraft registry cross-check.
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { inventoryTracker, aircraft } from '../../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    const { partNumber } = req.body as { partNumber?: string };

    // Verify the row belongs to this tenant's aircraft
    const [row] = await db.select().from(inventoryTracker).where(eq(inventoryTracker.id, id));
    if (!row) return res.status(404).json({ error: 'Row not found' });

    const summaryRows = await db
      .select({ serialNumber: aircraft.serialNumber })
      .from(aircraft)
      .where(and(eq(aircraft.tenantId, tenant.id), eq(aircraft.active, 1 as unknown as boolean)));

    const tenantSNs = new Set(summaryRows.map((r) => r.serialNumber.trim()));
    if (!tenantSNs.has(row.aircraftNumber.trim())) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    await db
      .update(inventoryTracker)
      .set({ partNumber: partNumber || undefined })
      .where(eq(inventoryTracker.id, id));

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update part number', message: String(err) });
  }
}
