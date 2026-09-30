/**
 * GET /api/reports/stockroom-movement
 *
 * Returns stockroom_movement log rows for the current tenant.
 * Joined to inventory_tracker for item name, PO #, and aircraft S/N.
 *
 * Query params:
 *   period — daily | weekly | cum-monthly | cum-yearly | all (default: all)
 *   sn     — filter by aircraft number (partial match)
 *   q      — full-text search across item name, action, movedBy
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { stockroomMovement, inventoryTracker, aircraftSummary } from '../../../db/schema.js';
import { eq, gte, and, inArray } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

function periodStart(period: string): Date | null {
  const now = new Date();
  switch (period) {
    case 'daily':       { const d = new Date(now); d.setHours(0,0,0,0); return d; }
    case 'weekly':      { const d = new Date(now); d.setDate(d.getDate() - 6); d.setHours(0,0,0,0); return d; }
    case 'cum-monthly': { return new Date(now.getFullYear(), now.getMonth(), 1); }
    case 'cum-yearly':  { return new Date(now.getFullYear(), 0, 1); }
    default:            return null;
  }
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { period = 'all', sn, q } = req.query as Record<string, string | undefined>;

    // Resolve tenant's aircraft S/Ns
    const summaryRows = await db
      .select({ aircraftNumber: aircraftSummary.aircraftNumber })
      .from(aircraftSummary)
      .where(eq(aircraftSummary.tenantId, tenant.id));
    const tenantSNs = summaryRows.map((r) => r.aircraftNumber.trim());
    if (tenantSNs.length === 0) return res.json({ rows: [] });

    // Resolve inventory IDs that belong to this tenant
    const invRows = await db
      .select({ id: inventoryTracker.id, itemName: inventoryTracker.itemName, poNumber: inventoryTracker.poNumber, aircraftNumber: inventoryTracker.aircraftNumber })
      .from(inventoryTracker)
      .where(inArray(inventoryTracker.aircraftNumber, tenantSNs));

    const invMap = new Map(invRows.map((r) => [r.id, r]));
    const tenantInvIds = invRows.map((r) => r.id);
    if (tenantInvIds.length === 0) return res.json({ rows: [] });

    // Build query conditions
    const start = periodStart(period);
    const conditions = [inArray(stockroomMovement.inventoryId, tenantInvIds)];
    if (start) conditions.push(gte(stockroomMovement.dateTime, start));

    const movements = await db
      .select()
      .from(stockroomMovement)
      .where(and(...conditions))
      .orderBy(stockroomMovement.dateTime);

    // Enrich with inventory info and apply optional filters
    const rows = movements
      .map((m) => {
        const inv = invMap.get(m.inventoryId);
        return {
          id:             m.id,
          inventoryId:    m.inventoryId,
          itemName:       inv?.itemName ?? '—',
          aircraftNumber: inv?.aircraftNumber ?? '—',
          poNumber:       inv?.poNumber ?? '—',
          action:         m.action,
          quantity:       m.quantity,
          movedBy:        m.movedBy,
          dateTime:       m.dateTime,
          createdAt:      m.createdAt,
        };
      })
      .filter((r) => {
        if (sn && !r.aircraftNumber.toLowerCase().includes(sn.toLowerCase())) return false;
        if (q) {
          const lq = q.toLowerCase();
          return (
            r.itemName.toLowerCase().includes(lq) ||
            r.action.toLowerCase().includes(lq) ||
            r.movedBy.toLowerCase().includes(lq) ||
            r.poNumber.toLowerCase().includes(lq)
          );
        }
        return true;
      });

    res.json({ rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load stockroom movement report', message: String(err) });
  }
}
