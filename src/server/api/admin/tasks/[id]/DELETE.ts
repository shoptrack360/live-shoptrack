import type { Request, Response } from 'express';
import { db } from '../../../../db/client.js';
import { tasks } from '../../../../db/schema.js';
import { eq } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });
    await db.delete(tasks).where(eq(tasks.id, id));
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete task', message: String(err) });
  }
}
