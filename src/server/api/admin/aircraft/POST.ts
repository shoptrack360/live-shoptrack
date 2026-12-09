import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { aircraft } from '../../../db/schema.js';
import { recordHistory } from '../planning-history.js';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { serialNumber, model, description, productLine, changedBy } = req.body as {
      serialNumber: string;
      model?: string;
      description?: string;
      productLine?: string;
      changedBy?: string;
    };
    if (!serialNumber?.trim()) {
      return res.status(400).json({ error: 'Serial number is required' });
    }
    const [row] = await db.insert(aircraft).values({
      tenantId:     tenant.id,
      serialNumber: serialNumber.trim(),
      model:        model?.trim() || null,
      description:  description?.trim() || null,
      productLine:  productLine?.trim() || null,
      active:       1 as unknown as boolean,
    }).$returningId();

    const { eq } = await import('drizzle-orm');
    const inserted = await db.select().from(aircraft).where(eq(aircraft.id, row.id));
    const record = inserted[0];

    await recordHistory({
      entityType: 'aircraft',
      entityId:   record.id,
      entityRef:  record.serialNumber,
      action:     'added',
      newValue:   [record.serialNumber, record.model, record.description].filter(Boolean).join(' | '),
      changedBy:  changedBy ?? null,
    });

    res.status(201).json(record);
  } catch (err: unknown) {
    const msg = String(err);
    if (msg.includes('Duplicate') || msg.includes('unique')) {
      return res.status(409).json({ error: 'Serial number already exists' });
    }
    res.status(500).json({ error: 'Failed to add aircraft', message: msg });
  }
}
