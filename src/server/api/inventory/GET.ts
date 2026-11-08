/**
 * GET /api/inventory
 *
 * Returns all inventory_tracker rows for the current tenant's aircraft.
 * Scoped by tenant via aircraft_summary aircraft numbers.
 *
 * Query params:
 *   sn     — filter by aircraft number (partial match)
 *   wo     — filter by WO number (partial match)
 *   status — filter by status (exact)
 */
import type { Request, Response } from 'express';
import { db } from '../../db/index.js';
import { inventoryTracker, aircraft } from '../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { sn, wo, status } = req.query as Record<string, string | undefined>;

    // Resolve the set of aircraft serial numbers that belong to this tenant
    const registryRows = await db
      .select({ aircraftNumber: aircraft.serialNumber })
      .from(aircraft)
      .where(and(eq(aircraft.tenantId, tenant.id), eq(aircraft.active, 1 as unknown as boolean)));

    const tenantSNs = new Set(registryRows.map((r) => r.aircraftNumber.trim()));

    // Fetch all inventory rows
    const rows = await db
      .select()
      .from(inventoryTracker)
      .orderBy(inventoryTracker.aircraftNumber, inventoryTracker.itemName);

    // Filter to tenant's aircraft, then apply optional query filters.
    // Rows with an empty aircraftNumber are tenant-wide items — include for all tenants.
    const filtered = rows.filter((r) => {
      const rowSn = r.aircraftNumber.trim();
      if (rowSn !== '' && !tenantSNs.has(rowSn)) return false;
      if (sn && !r.aircraftNumber.toLowerCase().includes(sn.toLowerCase())) return false;
      if (wo && !(r.woNumber ?? '').toLowerCase().includes(wo.toLowerCase())) return false;
      if (status && r.status !== status) return false;
      return true;
    });

    // Build distinct S/N and WO lists for filter dropdowns
    const snList = Array.from(
      new Set(filtered.map((r) => r.aircraftNumber.trim()).filter(Boolean))
    ).sort();

    const woList = Array.from(
      new Set(filtered.map((r) => (r.woNumber ?? '').trim()).filter(Boolean))
    ).sort();

    // Map to camelCase for frontend
    const mapped = filtered.map((r) => ({
      id:              r.id,
      partNumber:      r.partNumber,
      aircraftNumber:  r.aircraftNumber,
      woNumber:        r.woNumber ?? null,
      itemName:        r.itemName,
      itemDescription: r.itemDescription ?? null,
      status:          r.status,
      qtyImported:     r.qtyImported ?? 0,
      qtyStockRoom:    r.qtyStockRoom ?? 0,
      qtyShop:         r.qtyShop ?? 0,
      qtyStaging:      r.qtyStaging ?? 0,
      qtyQuarantine:   r.qtyQuarantine ?? 0,
      createdAt:       r.createdAt ? r.createdAt.toISOString() : null,
    }));

    res.json({ rows: mapped, snList, woList });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load inventory', message: String(err) });
  }
}
