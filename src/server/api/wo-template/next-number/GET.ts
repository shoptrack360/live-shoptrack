/**
 * GET /api/wo-template/next-number
 * Returns the next available WOT-XXXX number.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { woTemplates } from '../../../db/schema.js';
import { desc } from 'drizzle-orm';

export default async function handler(_req: Request, res: Response) {
  try {
    const rows = await db
      .select({ woNumber: woTemplates.woNumber })
      .from(woTemplates)
      .orderBy(desc(woTemplates.id))
      .limit(1);

    let next = 1;
    if (rows.length) {
      const match = rows[0].woNumber.match(/WOT-(\d+)/);
      if (match) next = parseInt(match[1], 10) + 1;
    }

    res.json({ nextNumber: `WOT-${String(next).padStart(4, '0')}` });
  } catch (err) {
    res.status(500).json({ error: 'Failed to get next WO number', message: String(err) });
  }
}
