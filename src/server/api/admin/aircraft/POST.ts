import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { aircraft } from '../../../db/schema.js';

export default async function handler(req: Request, res: Response) {
  try {
    const { serialNumber, model, description } = req.body as {
      serialNumber: string;
      model?: string;
      description?: string;
    };
    if (!serialNumber?.trim()) {
      return res.status(400).json({ error: 'Serial number is required' });
    }
    const [row] = await db.insert(aircraft).values({
      serialNumber: serialNumber.trim(),
      model: model?.trim() || null,
      description: description?.trim() || null,
      active: true,
    }).$returningId();
    const inserted = await db.select().from(aircraft).where(
      (await import('drizzle-orm')).eq(aircraft.id, row.id)
    );
    res.status(201).json(inserted[0]);
  } catch (err: unknown) {
    const msg = String(err);
    if (msg.includes('Duplicate') || msg.includes('unique')) {
      return res.status(409).json({ error: 'Serial number already exists' });
    }
    res.status(500).json({ error: 'Failed to add aircraft', message: msg });
  }
}
