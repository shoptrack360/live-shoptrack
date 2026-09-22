import type { Request, Response } from 'express';
import { db } from '../../../../db/client.js';
import { workOrders } from '../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { recordHistory } from '../../planning-history.js';

export default async function handler(req: Request, res: Response) {
  try {
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    const { changedBy } = req.body as { changedBy?: string };

    const existing = await db.select().from(workOrders).where(eq(workOrders.id, id));
    if (!existing.length) return res.status(404).json({ error: 'Work order not found' });
    const record = existing[0];

    await db.delete(workOrders).where(eq(workOrders.id, id));

    await recordHistory({
      entityType: 'workorder',
      entityId:   id,
      entityRef:  record.orderNumber,
      action:     'deleted',
      oldValue:   [record.orderNumber, record.customerName, record.description].filter(Boolean).join(' | '),
      changedBy:  changedBy ?? null,
    });

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete work order', message: String(err) });
  }
}
