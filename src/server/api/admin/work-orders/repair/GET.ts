import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { workOrders } from '../../../../db/schema.js';
import { eq, sql } from 'drizzle-orm';
import { getTenant } from '../../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    // Count rows with tenantId=1 (the bad default)
    const [allRows] = await db.execute(sql.raw(
      `SELECT id, order_number, tenant_id, active FROM work_orders ORDER BY id`
    )) as unknown as [{ id: number; order_number: string; tenant_id: number; active: unknown }[]];

    if (req.method === 'POST') {
      // Migrate all rows from tenant_id=2 to tenant_id=1 (data was inserted under wrong tenant)
      await db.execute(sql.raw(`UPDATE work_orders SET tenant_id = 1 WHERE tenant_id = 2`));
      // Also ensure active=1 on all rows
      await db.execute(sql.raw(`UPDATE work_orders SET active = 1 WHERE active IS NULL OR active = 0`));
      const [afterRows] = await db.execute(sql.raw(`SELECT id, order_number, tenant_id, active FROM work_orders ORDER BY id`)) as unknown as [{ id: number; order_number: string; tenant_id: number; active: unknown }[]];
      return res.json({ ok: true, tenantId: tenant.id, rows: afterRows });
    }

    res.json({ tenantId: tenant.id, rows: allRows });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
}
