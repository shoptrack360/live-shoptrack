/**
 * GET /api/wo-template/next-number
 *
 * Returns the next available WOT-XXXX number, picking up from the HIGHEST of:
 *   (a) the highest existing WOT number in wo_templates for THIS tenant, OR
 *   (b) the tenant's wo_counter_seed (set during onboarding to match legacy numbering).
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { woTemplates, tenants } from '../../../db/schema.js';
import { desc, eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // Highest existing WOT number in DB for this tenant
    const rows = await db
      .select({ woNumber: woTemplates.woNumber })
      .from(woTemplates)
      .where(eq(woTemplates.tenantId, tenant.id))
      .orderBy(desc(woTemplates.id))
      .limit(1);

    let dbMax = 0;
    if (rows.length) {
      const match = rows[0].woNumber.match(/WOT-(\d+)/);
      if (match) dbMax = parseInt(match[1], 10);
    }

    // Tenant seed
    const tenantRows = await db
      .select({ woCounterSeed: tenants.woCounterSeed })
      .from(tenants)
      .where(eq(tenants.id, tenant.id));
    const seed = tenantRows[0]?.woCounterSeed ?? 0;

    const next = Math.max(dbMax, Number(seed)) + 1;
    res.json({ nextNumber: `WOT-${String(next).padStart(4, '0')}` });
  } catch (err) {
    res.status(500).json({ error: 'Failed to get next WO number', message: String(err) });
  }
}
