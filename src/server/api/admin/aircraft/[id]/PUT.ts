import type { Request, Response } from 'express';
import { db } from '../../../../db/client.js';
import { aircraft } from '../../../../db/schema.js';
import { eq } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });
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
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update aircraft', message: String(err) });
  }
}
