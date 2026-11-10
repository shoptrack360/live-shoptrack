/**
 * GET /api/portal/aircraft-models
 *
 * Returns distinct active aircraft models for the tenant, sorted alphabetically.
 * Used by the clock-in form to populate the model pill selector.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { aircraft } from '../../../db/schema.js';
import { eq, and, isNotNull, asc, sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    if (!tenant) return res.status(401).json({ error: 'Unauthorized' });

    const rows = await db
      .selectDistinct({ model: aircraft.model })
      .from(aircraft)
      .where(and(
        eq(aircraft.tenantId, tenant.id),
        eq(aircraft.active, 1 as unknown as boolean),
        isNotNull(aircraft.model),
        sql`TRIM(${aircraft.model}) != ''`,
      ))
      .orderBy(asc(aircraft.model));

    res.json(rows.map(r => r.model as string));
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch aircraft models', message: String(err) });
  }
}
