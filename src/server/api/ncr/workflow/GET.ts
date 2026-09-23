/**
 * GET /api/ncr/workflow?type=shop|rec&id=<id>
 *
 * type=shop  → list all shop NCRs (ncr_workflow) or single by id
 * type=rec   → list all rec NCRs (rec_ncr_forms) or single by id
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { ncrWorkflow, recNcrForms } from '../../../db/schema.js';
import { eq, desc, asc } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const type = (req.query.type as string) || 'shop';
    const id = req.query.id ? Number(req.query.id) : null;

    if (type === 'rec') {
      if (id) {
        const rows = await db.select().from(recNcrForms).where(eq(recNcrForms.id, id));
        if (!rows.length) return res.status(404).json({ error: 'Not found' });
        return res.json(rows[0]);
      }
      // Newest first, then PO # → Kit # → Part #
      const rows = await db.select().from(recNcrForms).orderBy(
        desc(recNcrForms.createdAt),
        asc(recNcrForms.poNumber),
        asc(recNcrForms.kitNumber),
        asc(recNcrForms.partNumber),
      );
      return res.json(rows);
    }

    if (id) {
      const rows = await db.select().from(ncrWorkflow).where(eq(ncrWorkflow.id, id));
      if (!rows.length) return res.status(404).json({ error: 'Not found' });
      return res.json(rows[0]);
    }
    // Newest first, then Aircraft S/N → Task # → WO #
    const rows = await db.select().from(ncrWorkflow).orderBy(
      desc(ncrWorkflow.createdAt),
      asc(ncrWorkflow.aircraftSN),
      asc(ncrWorkflow.taskNumber),
      asc(ncrWorkflow.workOrder),
    );
    return res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch NCR workflow', message: String(err) });
  }
}
