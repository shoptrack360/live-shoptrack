/**
 * POST /api/planning/product-structure
 * Body: { productLine, aircraftNumber, model? }
 * Assigns an aircraft S/N to a product line's PS. Does NOT baseline yet.
 */
import type { Request, Response } from 'express';
import { db } from '../../db/index.js';
import { productStructures } from '../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { productLine, aircraftNumber, model } = req.body as { productLine: string; aircraftNumber: string; model?: string };
    if (!productLine || !aircraftNumber) return res.status(400).json({ error: 'productLine and aircraftNumber required' });

    // Check if already exists
    const existing = await db.select({ id: productStructures.id })
      .from(productStructures)
      .where(and(
        eq(productStructures.tenantId, tenant.id),
        eq(productStructures.productLine, productLine),
        eq(productStructures.aircraftNumber, aircraftNumber),
      )).limit(1);

    if (existing.length > 0) {
      return res.status(409).json({ error: `S/N ${aircraftNumber} is already assigned to ${productLine}` });
    }

    await db.insert(productStructures).values({
      tenantId: tenant.id,
      productLine,
      aircraftNumber,
      model: model || null,
      status: 'pending',
    });

    res.status(201).json({ ok: true, aircraftNumber, productLine });
  } catch (err) {
    res.status(500).json({ error: 'Failed to assign S/N', message: String(err) });
  }
}
