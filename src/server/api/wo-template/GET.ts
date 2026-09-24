/**
 * GET /api/wo-template
 * Returns all WO templates ordered newest first.
 * Optional ?id=N to fetch a single record.
 */
import type { Request, Response } from 'express';
import { db } from '../../db/client.js';
import { woTemplates } from '../../db/schema.js';
import { eq, desc } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const id = req.query.id ? Number(req.query.id) : null;

    if (id) {
      const rows = await db.select().from(woTemplates).where(eq(woTemplates.id, id)).limit(1);
      if (!rows.length) return res.status(404).json({ error: 'WO Template not found' });
      return res.json(rows[0]);
    }

    const rows = await db.select().from(woTemplates).orderBy(desc(woTemplates.id));
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch WO templates', message: String(err) });
  }
}
