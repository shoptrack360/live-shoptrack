import type { Request, Response } from 'express';
import { db } from '../../../../db/client.js';
import { workOrders } from '../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { recordDiff } from '../../planning-history.js';

export default async function handler(req: Request, res: Response) {
  try {
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    const { orderNumber, customerName, description, active, changedBy } = req.body as {
      orderNumber?: string;
      customerName?: string;
      description?: string;
      active?: boolean;
      changedBy?: string;
    };

    const existing = await db.select().from(workOrders).where(eq(workOrders.id, id));
    if (!existing.length) return res.status(404).json({ error: 'Work order not found' });
    const before = existing[0];

    const updates: Partial<typeof before> = {};
    if (orderNumber  !== undefined) updates.orderNumber  = orderNumber.trim();
    if (customerName !== undefined) updates.customerName = customerName.trim() || null;
    if (description  !== undefined) updates.description  = description.trim()  || null;
    if (active       !== undefined) updates.active       = active;

    await db.update(workOrders).set(updates).where(eq(workOrders.id, id));
    const after = { ...before, ...updates };

    await recordDiff(
      'workorder', id, after.orderNumber,
      before as Record<string, unknown>,
      after  as Record<string, unknown>,
      ['orderNumber', 'customerName', 'description', 'active'],
      changedBy ?? null,
    );

    const updated = await db.select().from(workOrders).where(eq(workOrders.id, id));
    res.json(updated[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update work order', message: String(err) });
  }
}
