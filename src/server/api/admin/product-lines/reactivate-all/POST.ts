/**
 * POST /api/admin/kpi/reactivate-product-lines
 * One-shot: sets ALL tenant_product_lines to active=1 for the current tenant.
 * Used to recover from demo sessions that deactivated all lines.
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    if (!tenant) return res.status(401).json({ error: 'Unauthorized' });

    await db.execute(sql`
      UPDATE tenant_product_lines
      SET active = 1
      WHERE tenant_id = ${tenant.id}
    `);

    res.json({ ok: true, message: 'All product lines reactivated' });
  } catch (err) {
    console.error('[reactivate-product-lines]', err);
    res.status(500).json({ error: 'Failed', message: String(err) });
  }
}
