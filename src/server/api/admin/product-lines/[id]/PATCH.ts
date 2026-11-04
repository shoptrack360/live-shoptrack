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

    // active toggle: use raw SQL to write 1/0 directly — avoids Drizzle boolean coercion issues
    if (active !== undefined) {
      await db.execute(sql`
        UPDATE tenant_product_lines
        SET active = ${active ? 1 : 0}
        WHERE id = ${id} AND tenant_id = ${tenant.id}
      `);
    }

    // non-boolean fields: use Drizzle ORM as normal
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
    }

    if (active === undefined && Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'No valid fields to update' });
    }

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update product line', message: String(err) });
  }
}
