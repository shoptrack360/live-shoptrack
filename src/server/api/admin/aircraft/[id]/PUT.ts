import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { aircraft } from '../../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { recordDiff, recordHistory } from '../../planning-history.js';
import { getTenant } from '../../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    const before = await db.select().from(aircraft)
      .where(and(eq(aircraft.id, id), eq(aircraft.tenantId, tenant.id)));
    if (!before.length) return res.status(404).json({ error: 'Not found' });
    const prev = before[0];

    const { serialNumber, model, description, active, promiseDeliveryDate, productLine, changedBy } = req.body as {
      serialNumber?: string;
      model?: string;
      description?: string;
      active?: boolean;
      promiseDeliveryDate?: string | null;
      productLine?: string | null;
      changedBy?: string;
    };

    await db.update(aircraft).set({
      ...(serialNumber !== undefined && { serialNumber: serialNumber.trim() }),
      ...(model !== undefined && { model: model.trim() || null }),
      ...(description !== undefined && { description: description.trim() || null }),
      ...(active !== undefined && { active: (active ? 1 : 0) as unknown as boolean }),
      ...(promiseDeliveryDate !== undefined && { promiseDeliveryDate: promiseDeliveryDate?.trim() || null }),
      ...(productLine !== undefined && { productLine: productLine?.trim() || null }),
    }).where(and(eq(aircraft.id, id), eq(aircraft.tenantId, tenant.id)));

    const rows = await db.select().from(aircraft)
      .where(and(eq(aircraft.id, id), eq(aircraft.tenantId, tenant.id)));
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    const updated = rows[0];

    await recordDiff(
      'aircraft',
      id,
      updated.serialNumber,
      { serialNumber: prev.serialNumber, model: prev.model, description: prev.description, active: prev.active, promiseDeliveryDate: prev.promiseDeliveryDate },
      { serialNumber: updated.serialNumber, model: updated.model, description: updated.description, active: updated.active, promiseDeliveryDate: updated.promiseDeliveryDate },
      ['serialNumber', 'model', 'description', 'active', 'promiseDeliveryDate'],
      changedBy ?? null,
    );

    // Extra row if S/N itself changed (for clarity in the log)
    if (prev.serialNumber !== updated.serialNumber) {
      await recordHistory({
        entityType: 'aircraft',
        entityId:   id,
        entityRef:  updated.serialNumber,
        action:     'updated',
        field:      'serialNumber',
        oldValue:   prev.serialNumber,
        newValue:   updated.serialNumber,
        changedBy:  changedBy ?? null,
      });
    }

    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update aircraft', message: String(err) });
  }
}
