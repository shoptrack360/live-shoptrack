/**
 * GET /api/reports/stockroom-movement
 *
 * Returns stockroom_movements log rows for the current tenant,
 * joined to stockroom_inventory for identifier (part # or kit #) and description.
 *
 * Query params:
 *   period — daily | weekly | cum-monthly | cum-yearly | all (default: all)
 *   type   — RECEIVE | ISSUE | ADJUSTMENT | COUNT | RETURN (optional)
 *   q      — search across identifier, performedBy, notes, referenceWo, referenceTask
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { stockroomMovements, stockroomInventory } from '../../../db/schema.js';
import { eq, gte, and, lte } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { desc } from 'drizzle-orm';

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
    const { period = 'all', type, q } = req.query as Record<string, string | undefined>;

    // Load all inventory rows for this tenant to build identifier map
    const invRows = await db
      .select()
      .from(stockroomInventory)
      .where(eq(stockroomInventory.tenantId, tenant.id));

    const invMap = new Map(invRows.map((r) => [r.id, r]));

    // Build movement query conditions
    const start = periodStart(period);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const conditions: any[] = [eq(stockroomMovements.tenantId, tenant.id)];
    if (start) conditions.push(gte(stockroomMovements.createdAt, start));

    const movements = await db
      .select()
      .from(stockroomMovements)
      .where(and(...conditions))
      .orderBy(desc(stockroomMovements.createdAt))
      .limit(2000);

    // Enrich with inventory info and apply optional filters
    const rows = movements
      .map((m) => {
        // Find matching inventory row by part or kit number
        const inv = invRows.find((r) =>
          (m.partNumber && r.partNumber === m.partNumber) ||
          (m.kitNumber  && r.kitNumber  === m.kitNumber)
        );
        const identifier = m.kitNumber
          ? `Kit: ${m.kitNumber}`
          : m.partNumber
            ? `Part: ${m.partNumber}`
            : '—';
        return {
          id:             m.id,
          identifier,
          partNumber:     m.partNumber,
          kitNumber:      m.kitNumber,
          description:    inv?.partDescription ?? '—',
          movementType:   m.movementType,
          quantity:       m.quantity,
          quantityAfter:  m.quantityAfter,
          referencePo:    m.referencePo,
          referenceRiId:  m.referenceRiId,
          referenceWo:    m.referenceWo,
          referenceTask:  m.referenceTask,
          referenceAcSn:  m.referenceAcSn,
          performedBy:    m.performedBy,
          notes:          m.notes,
          createdAt:      m.createdAt,
        };
      })
      .filter((r) => {
        if (type && r.movementType !== type.toUpperCase()) return false;
        if (q) {
          const lq = q.toLowerCase();
          return (
            r.identifier.toLowerCase().includes(lq) ||
            r.performedBy.toLowerCase().includes(lq) ||
            (r.notes ?? '').toLowerCase().includes(lq) ||
            (r.referenceWo ?? '').toLowerCase().includes(lq) ||
            (r.referenceTask ?? '').toLowerCase().includes(lq) ||
            (r.referencePo ?? '').toLowerCase().includes(lq) ||
            (r.referenceAcSn ?? '').toLowerCase().includes(lq)
          );
        }
        return true;
      });

    res.json({ rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load stockroom movement report', message: String(err) });
  }
}
