/**
 * GET /api/stockroom/movements
 *
 * Returns movement history for the tenant.
 * Optional query filters: partNumber, kitNumber, type, dateFrom, dateTo, limit (default 200)
 * partNumber and kitNumber are mutually exclusive filters.
 *
 * Response: { movements: MovementRow[] }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { stockroomMovements } from '../../../db/schema.js';
import { getTenant } from '../../../middleware/tenant.js';
import { eq, and, gte, lte, desc } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { partNumber, kitNumber, type, dateFrom, dateTo, limit } = req.query as Record<string, string | undefined>;

    const conditions: SQL[] = [eq(stockroomMovements.tenantId, tenant.id)];

    if (kitNumber) {
      conditions.push(eq(stockroomMovements.kitNumber, kitNumber.trim()));
    } else if (partNumber) {
      conditions.push(eq(stockroomMovements.partNumber, partNumber.trim()));
    }
    if (type) {
      conditions.push(eq(stockroomMovements.movementType, type.trim().toUpperCase()));
    }
    if (dateFrom) {
      conditions.push(gte(stockroomMovements.createdAt, new Date(dateFrom)));
    }
    if (dateTo) {
      const to = new Date(dateTo);
      to.setHours(23, 59, 59, 999);
      conditions.push(lte(stockroomMovements.createdAt, to));
    }

    const maxRows = Math.min(Number(limit) || 200, 500);

    const movements = await db
      .select()
      .from(stockroomMovements)
      .where(and(...conditions))
      .orderBy(desc(stockroomMovements.createdAt))
      .limit(maxRows);

    return res.json({ movements });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch movements', message: String(err) });
  }
}
