/**
 * GET /api/wo-template/:id/tracker-data
 *
 * Returns wo_tracker rows and qa_inspections rows for a given WO Template.
 * Matched by workOrderNumber on wo_tracker and workOrderNumber on qaInspections.
 *
 * Response:
 * {
 *   trackerRows: WoTrackerRow[],   // all wo_tracker rows for this WO #
 *   qaRows:      QaInspRow[],      // all qa_inspections rows for this WO #
 * }
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/client.js';
import { woTemplates, woTracker, qaInspections } from '../../../../db/schema.js';
import { eq } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const id = Number(req.params.id);
    if (!id) return res.status(400).json({ error: 'id required' });

    // Fetch the WO Template to get the workOrderNumber
    const tmplRows = await db.select().from(woTemplates).where(eq(woTemplates.id, id)).limit(1);
    if (!tmplRows.length) return res.status(404).json({ error: 'WO Template not found' });
    const woNumber = tmplRows[0].workOrderNumber;
    if (!woNumber) return res.status(404).json({ error: 'WO Template has no work order number' });

    // Fetch all wo_tracker rows for this work order number
    const trackerRows = await db
      .select()
      .from(woTracker)
      .where(eq(woTracker.workOrderNumber, woNumber));

    // Fetch all qa_inspections rows for this work order number (WO_STEP type)
    const qaRows = await db
      .select()
      .from(qaInspections)
      .where(eq(qaInspections.workOrderNumber, woNumber));

    res.json({ trackerRows, qaRows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch tracker data', message: String(err) });
  }
}
