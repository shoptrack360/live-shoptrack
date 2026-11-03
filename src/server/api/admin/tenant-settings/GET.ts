import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { tenants } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const rows = await db.select({
      id:                  tenants.id,
      name:                tenants.name,
      slug:                tenants.slug,
      plan:                tenants.plan,
      plannedProductivity: tenants.plannedProductivity,
      ncrCounterSeed:      tenants.ncrCounterSeed,
      rncrCounterSeed:     tenants.rncrCounterSeed,
      woCounterSeed:       tenants.woCounterSeed,
      kioskAutoReturn:     tenants.kioskAutoReturn,
    }).from(tenants).where(eq(tenants.id, tenant.id));

    if (!rows.length) return res.status(404).json({ error: 'Tenant not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch tenant settings', message: String(err) });
  }
}
