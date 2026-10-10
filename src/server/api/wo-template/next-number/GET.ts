/**
 * GET /api/wo-template/next-number
 *
 * Returns the next available WO number for the requested type:
 *   ?type=mro  (default) → ST-XXX  (reads work_orders, finds highest ST-XXX)
 *   ?type=mfg            → MFG-XXXX (reads/increments wo_mfg_counter)
 *
 * ST-XXX  : zero-padded to 3 digits minimum  (ST-010, ST-100, ST-1000 …)
 * MFG-XXXX: zero-padded to 4 digits minimum  (MFG-0001, MFG-0010 …)
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { workOrders } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { sql } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const type = (req.query.type as string | undefined) ?? 'mro';

    if (type === 'mfg') {
      // ── MFG-XXXX: peek only — do NOT increment the counter here.
      // The counter is incremented atomically inside POST /api/wo-template
      // at create time. This endpoint is display-only so the form can show
      // the upcoming number without burning it on every form open/cancel.
      const rows = await db.execute(
        sql`SELECT last_number FROM wo_mfg_counter WHERE tenant_id = ${tenant.id}`
      ) as unknown as Array<{ last_number: number }>;
      const current = rows[0]?.last_number ?? 0;
      const next = current + 1;
      const padded = String(next).padStart(4, '0');
      return res.json({ nextNumber: `MFG-${padded}` });
    }

    // ── ST-XXX: scan work_orders for highest existing number ─────────────────
    const rows = await db
      .select({ orderNumber: workOrders.orderNumber })
      .from(workOrders)
      .where(eq(workOrders.tenantId, tenant.id));

    let max = 0;
    for (const row of rows) {
      const match = row.orderNumber?.match(/^ST-(\d+)$/);
      if (match) {
        const n = parseInt(match[1], 10);
        if (n > max) max = n;
      }
    }

    const next = max + 1;
    const padded = String(next).padStart(3, '0');
    res.json({ nextNumber: `ST-${padded}` });
  } catch (err) {
    res.status(500).json({ error: 'Failed to get next WO number', message: String(err) });
  }
}
