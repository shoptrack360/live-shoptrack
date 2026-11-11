/**
 * POST /api/admin/product-lines
 * Creates a new product line for the tenant.
 * Body: { name: string, sortOrder?: number }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { tenantProductLines } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    if (!tenant) return res.status(401).json({ error: 'Unauthorized' });

    const { name, sortOrder } = req.body as { name?: string; sortOrder?: number };
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'name is required' });
    }
    const cleanName = name.trim().toUpperCase();

    // Check for duplicate
    const existing = await db
      .select({ id: tenantProductLines.id })
      .from(tenantProductLines)
      .where(and(
        eq(tenantProductLines.tenantId, tenant.id),
        eq(tenantProductLines.name, cleanName),
      ));
    if (existing.length > 0) {
      return res.status(409).json({ error: `Product line "${cleanName}" already exists` });
    }

    await db.insert(tenantProductLines).values({
      tenantId:  tenant.id,
      name:      cleanName,
      sortOrder: sortOrder ?? 0,
      active:    1 as unknown as boolean,
    });

    res.status(201).json({ ok: true, name: cleanName });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create product line', message: String(err) });
  }
}
