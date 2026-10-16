import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    // Use raw SQL to avoid Drizzle schema divergence with live DB columns
    const result = await db.execute(
      sql`SELECT * FROM work_orders WHERE tenant_id = ${tenant.id} ORDER BY order_number ASC`
    ) as unknown;
    const rows = Array.isArray(result) ? (result[0] as Record<string, unknown>[]) : [];
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch work orders', message: String(err) });
  }
}
