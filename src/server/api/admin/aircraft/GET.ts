import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { aircraft } from '../../../db/schema.js';
import { eq, asc } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const rows = await db.select().from(aircraft)
      .where(eq(aircraft.tenantId, tenant.id))
      .orderBy(asc(aircraft.serialNumber));
    res.json(rows.map(r => ({
      id:                  r.id,
      tenantId:            r.tenantId,
      serialNumber:        r.serialNumber,
      model:               r.model,
      description:         r.description,
      productLine:         r.productLine,
      promiseDeliveryDate: r.promiseDeliveryDate ?? r.deliveryDate ?? null,
      deliveryDate:        r.deliveryDate,
      active:              r.active,
      createdAt:           r.createdAt,
    })));
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch aircraft', message: String(err) });
  }
}
