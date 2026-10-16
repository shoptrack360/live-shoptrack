import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

interface WoDbRow {
  id: number;
  tenant_id: number;
  order_number: string;
  customer_name: string | null;
  description: string | null;
  rev_level: string | null;
  active: number | boolean;
  created_at: string | null;
}

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    // Use raw SQL to avoid Drizzle schema divergence with live DB columns
    const result = await db.execute(
      sql`SELECT * FROM work_orders WHERE tenant_id = ${tenant.id} ORDER BY order_number ASC`
    ) as unknown;
    const raw = Array.isArray(result) ? (result[0] as WoDbRow[]) : [];

    // Map snake_case DB columns → camelCase expected by the frontend
    const rows = raw.map((r) => ({
      id:           r.id,
      orderNumber:  r.order_number,
      customerName: r.customer_name ?? null,
      description:  r.description ?? null,
      revLevel:     r.rev_level ?? null,
      active:       Boolean(r.active),
      createdAt:    r.created_at ?? null,
    }));

    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch work orders', message: String(err) });
  }
}
