import type { Request, Response } from 'express';
import { db } from '../../../../db/client.js';
import { aircraft } from '../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { recordHistory } from '../../planning-history.js';

export default async function handler(req: Request, res: Response) {
  try {
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    const rows = await db.select().from(aircraft).where(eq(aircraft.id, id));
    const ref = rows[0]?.serialNumber ?? String(id);
    const changedBy = (req.body as { changedBy?: string })?.changedBy ?? null;

    await db.delete(aircraft).where(eq(aircraft.id, id));

    await recordHistory({
      entityType: 'aircraft',
      entityId:   id,
      entityRef:  ref,
      action:     'deleted',
      oldValue:   ref,
      changedBy,
    });

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete aircraft', message: String(err) });
  }
}
