import type { Request, Response } from 'express';
import { db } from '../../../../db/client.js';
import { aircraft } from '../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { recordDiff, recordHistory } from '../../planning-history.js';

export default async function handler(req: Request, res: Response) {
  try {
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    // Fetch before-state for diff
    const before = await db.select().from(aircraft).where(eq(aircraft.id, id));
    if (!before.length) return res.status(404).json({ error: 'Not found' });
    const prev = before[0];

    const { serialNumber, model, description, active } = req.body as {
      serialNumber?: string;
      model?: string;
      description?: string;
      active?: boolean;
    };

    await db.update(aircraft).set({
      ...(serialNumber !== undefined && { serialNumber: serialNumber.trim() }),
      ...(model !== undefined && { model: model.trim() || null }),
      ...(description !== undefined && { description: description.trim() || null }),
      ...(active !== undefined && { active }),
    }).where(eq(aircraft.id, id));

    const rows = await db.select().from(aircraft).where(eq(aircraft.id, id));
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    const updated = rows[0];

    // Write one history row per changed field
    await recordDiff(
      'aircraft',
      id,
      updated.serialNumber,
      { serialNumber: prev.serialNumber, model: prev.model, description: prev.description, active: prev.active },
      { serialNumber: updated.serialNumber, model: updated.model, description: updated.description, active: updated.active },
      ['serialNumber', 'model', 'description', 'active'],
    );

    // If S/N itself changed, also log a dedicated updated row for clarity
    if (prev.serialNumber !== updated.serialNumber) {
      await recordHistory({
        entityType: 'aircraft',
        entityId:   id,
        entityRef:  updated.serialNumber,
        action:     'updated',
        field:      'serialNumber',
        oldValue:   prev.serialNumber,
        newValue:   updated.serialNumber,
      });
    }

    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update aircraft', message: String(err) });
  }
}
