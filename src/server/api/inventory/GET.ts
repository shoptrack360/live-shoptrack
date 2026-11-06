/**
 * GET /api/inventory
 *
 * Returns all inventory_tracker rows for the current tenant's aircraft.
 * Scoped by tenant via aircraft_summary aircraft numbers (inventory_tracker
 * has no tenant_id column yet — filter by S/Ns that belong to this tenant).
 *
 * Query params:
 *   sn     — filter by aircraft number (partial match) — legacy
 *   po     — filter by PO number (exact match)
 *   status — filter by status (exact)
 */
import type { Request, Response } from 'express';
import { db } from '../../db/index.js';
import { inventoryTracker, aircraftSummary, receivingLog } from '../../db/schema.js';
import { eq } from 'drizzle-orm';
import { getTenant } from '../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { sn, po, status } = req.query as Record<string, string | undefined>;

    // Resolve the set of aircraft numbers that belong to this tenant
    const summaryRows = await db
      .select({ aircraftNumber: aircraftSummary.aircraftNumber })
      .from(aircraftSummary)
      .where(eq(aircraftSummary.tenantId, tenant.id));

    const tenantSNs = new Set(summaryRows.map((r) => r.aircraftNumber.trim()));

    // Fetch all inventory rows
    const rows = await db.select().from(inventoryTracker).orderBy(inventoryTracker.aircraftNumber, inventoryTracker.itemName);

    // Filter to tenant's aircraft, then apply optional query filters.
    // Rows with an empty aircraftNumber are tenant-wide items (imported without
    // an aircraft context) — include them for all tenants.
    const filtered = rows.filter((r) => {
      const sn = r.aircraftNumber.trim();
      if (sn !== '' && !tenantSNs.has(sn)) return false;
      if (sn && !r.aircraftNumber.toLowerCase().includes(sn.toLowerCase())) return false;
      if (po && (r.poNumber ?? '').toLowerCase() !== po.toLowerCase()) return false;
      if (status && r.status !== status) return false;
      return true;
    });

    // Pull distinct PO numbers from receiving_log for the filter dropdown.
    // inventory_tracker rows may have null poNumber (bulk-imported without PO context),
    // so receiving_log is the authoritative source for the PO list.
    const riRows = await db
      .select({ poNumber: receivingLog.poNumber })
      .from(receivingLog)
      .where(eq(receivingLog.tenantId, tenant.id));

    const poList = Array.from(new Set(riRows.map((r) => r.poNumber.trim()).filter(Boolean))).sort();

    res.json({ rows: filtered, poList });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load inventory', message: String(err) });
  }
}
