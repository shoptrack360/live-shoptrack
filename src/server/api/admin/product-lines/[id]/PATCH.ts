/**
 * PATCH /api/admin/product-lines/:id
 * Toggle active status or rename a product line.
 * Body: { active?: boolean, name?: string, sortOrder?: number, targetAircraftInFlow?: number }
 *
 * NOTE: active is written via raw SQL to guarantee TINYINT(1) 0/1 — Drizzle's
 * boolean() column does not reliably coerce JS true/false on .set() with mysql2.
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { tenantProductLines } from '../../../../db/schema.js';
import { eq, and, sql } from 'drizzle-orm';
import { getTenant } from '../../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    if (!tenant) return res.status(401).json({ error: 'Unauthorized' });

    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    const { active, name, sortOrder, targetAircraftInFlow } = req.body as {
      active?: boolean;
      name?: string;
      sortOrder?: number;
      targetAircraftInFlow?: number;
    };

    let didSomething = false;

    // active toggle: raw SQL with explicit integer literal — bypasses all Drizzle boolean coercion
    if (active !== undefined) {
      // Build the integer value outside the template so it's a literal, not a bound param
      // mysql2 still binds it safely as a number
      const activeInt = active ? 1 : 0;
      await db.execute(sql`
        UPDATE tenant_product_lines
        SET active = ${activeInt}
        WHERE id = ${id} AND tenant_id = ${tenant.id}
      `);
      didSomething = true;
    }

    // non-boolean fields via Drizzle ORM
    const updates: Partial<{
      name: string;
      sortOrder: number;
      targetAircraftInFlow: number;
    }> = {};

    if (name !== undefined && name.trim()) updates.name = name.trim().toUpperCase();
    if (sortOrder !== undefined) updates.sortOrder = sortOrder;
    if (targetAircraftInFlow !== undefined && Number.isInteger(targetAircraftInFlow) && targetAircraftInFlow >= 1) {
      updates.targetAircraftInFlow = targetAircraftInFlow;
    }

    if (Object.keys(updates).length > 0) {
      await db
        .update(tenantProductLines)
        .set(updates)
        .where(and(
          eq(tenantProductLines.id, id),
          eq(tenantProductLines.tenantId, tenant.id),
        ));
      didSomething = true;
    }

    if (!didSomething) {
      return res.status(400).json({ error: 'No valid fields to update' });
    }

    res.json({ ok: true });
  } catch (err) {
    console.error('[product-lines PATCH]', err);
    res.status(500).json({ error: 'Failed to update product line', message: String(err) });
  }
}
