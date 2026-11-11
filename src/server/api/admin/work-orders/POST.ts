import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { workOrders } from '../../../db/schema.js';
import { getTenant } from '../../../middleware/tenant.js';
import { recordHistory } from '../planning-history.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { orderNumber, customerName, description, revLevel, changedBy } = req.body as {
      orderNumber: string;
      customerName?: string;
      description?: string;
      revLevel?: string;
      changedBy?: string;
    };
    if (!orderNumber?.trim()) {
      return res.status(400).json({ error: 'Order number is required' });
    }
    const [row] = await db.insert(workOrders).values({
      tenantId:     tenant.id,
      orderNumber:  orderNumber.trim(),
      customerName: customerName?.trim() || null,
      description:  description?.trim() || null,
      revLevel:     revLevel?.trim() || null,
      active:       1 as unknown as boolean,
    }).$returningId();

    const { eq } = await import('drizzle-orm');
    const inserted = await db.select().from(workOrders).where(eq(workOrders.id, row.id));
    const record = inserted[0];

    await recordHistory({
      entityType: 'workorder',
      entityId:   record.id,
      entityRef:  record.orderNumber,
      action:     'added',
      newValue:   [record.orderNumber, record.customerName, record.description].filter(Boolean).join(' | '),
      changedBy:  changedBy ?? null,
    });

    res.status(201).json(record);
  } catch (err) {
    res.status(500).json({ error: 'Failed to add work order', message: String(err) });
  }
}
