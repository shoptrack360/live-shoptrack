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
import { eq, gte, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { desc } from 'drizzle-orm';

/**
 * Return midnight of a given date in America/Phoenix (UTC-7, no DST).
 * Uses the Intl offset trick — no external library needed.
 */
function phoenixMidnight(date: Date): Date {
  // Get the calendar date string in Phoenix time (YYYY-MM-DD)
  const phxDateStr = date.toLocaleDateString('en-CA', { timeZone: 'America/Phoenix' });
  const [year, month, day] = phxDateStr.split('-').map(Number);
  // Phoenix is always UTC-7 (no DST), so midnight Phoenix = 07:00 UTC
  return new Date(Date.UTC(year, month - 1, day, 7, 0, 0, 0));
}

function periodStart(period: string): Date | null {
  const now = new Date();
  switch (period) {
    case 'daily': {
      return phoenixMidnight(now);
    }
    case 'weekly': {
      // 6 days ago at Phoenix midnight
      const sixDaysAgo = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
      return phoenixMidnight(sixDaysAgo);
    }
    case 'cum-monthly': {
      // First day of current month at Phoenix midnight
      const phxDateStr = now.toLocaleDateString('en-CA', { timeZone: 'America/Phoenix' });
      const [year, month] = phxDateStr.split('-').map(Number);
      return new Date(Date.UTC(year, month - 1, 1, 7, 0, 0, 0));
    }
    case 'cum-yearly': {
      // Jan 1 of current year at Phoenix midnight
      const phxDateStr = now.toLocaleDateString('en-CA', { timeZone: 'America/Phoenix' });
      const [year] = phxDateStr.split('-').map(Number);
      return new Date(Date.UTC(year, 0, 1, 7, 0, 0, 0));
    }
    default: return null;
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
