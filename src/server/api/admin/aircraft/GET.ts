import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { aircraft } from '../../../db/schema.js';
import { eq, asc, and, inArray } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // Optional ?sn=QF-2004,QF-2005 filter for targeted lookups
    const snParam = typeof req.query.sn === 'string' ? req.query.sn.trim() : null;
    const snFilter = snParam ? snParam.split(',').map(s => s.trim()).filter(Boolean) : null;

    const where = snFilter && snFilter.length > 0
      ? and(eq(aircraft.tenantId, tenant.id), inArray(aircraft.serialNumber, snFilter))
      : eq(aircraft.tenantId, tenant.id);

    const rows = await db.select().from(aircraft)
      .where(where)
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
