/**
 * GET /api/planning/product-structure
 * Query: ?productLine=TF-200
 * Returns all product_structures rows for this tenant + productLine,
 * joined with aircraft registry for model info.
 */
import type { Request, Response } from 'express';
import { db } from '../../db/index.js';
import { productStructures, aircraft } from '../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const productLine = String(req.query.productLine || '').trim();
    if (!productLine) return res.status(400).json({ error: 'productLine required' });

    const rows = await db
      .select()
      .from(productStructures)
      .where(and(eq(productStructures.tenantId, tenant.id), eq(productStructures.productLine, productLine)));

    res.json(rows.map(r => ({
      id: r.id,
      productLine: r.productLine,
      aircraftNumber: r.aircraftNumber,
      model: r.model,
      baselinedAt: r.baselinedAt,
      baselinedBy: r.baselinedBy,
      taskCount: r.taskCount,
      status: r.status,
      createdAt: r.createdAt,
    })));
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch product structures', message: String(err) });
  }
}
