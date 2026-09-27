import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { tenants } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { plannedProductivity } = req.body as { plannedProductivity?: number };

    if (plannedProductivity === undefined) {
      return res.status(400).json({ error: 'plannedProductivity is required' });
    }
    const pp = Math.min(100, Math.max(0, Math.round(Number(plannedProductivity))));
    if (isNaN(pp)) return res.status(400).json({ error: 'plannedProductivity must be a number 0–100' });

    await db.update(tenants)
      .set({ plannedProductivity: pp })
      .where(eq(tenants.id, tenant.id));

    res.json({ ok: true, plannedProductivity: pp });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update tenant settings', message: String(err) });
  }
}
