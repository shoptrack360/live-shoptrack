/**
 * GET /api/qa/pending-ncr
 * Returns all qa_inspections records where ncr_required = true
 * and no NCR workflow record yet exists for that aircraft+task or WO+step.
 * Used by the NCR page to show the incoming NCR pre-flag banner.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { qaInspections, ncrWorkflow } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    // All rejected + ncr_required inspections for this tenant
    const flagged = await db
      .select()
      .from(qaInspections)
      .where(and(eq(qaInspections.tenantId, tenant.id), eq(qaInspections.result, 'REJECTED'), eq(qaInspections.ncrRequired, true)))
      .orderBy(qaInspections.createdAt);

    // Filter out ones that already have an NCR workflow record started
    const pending = [];
    for (const insp of flagged) {
      if (insp.inspectionType === 'TASK' && insp.aircraftSN && insp.taskNumber) {
        const existing = await db
          .select({ id: ncrWorkflow.id })
          .from(ncrWorkflow)
          .where(and(
            eq(ncrWorkflow.tenantId, tenant.id),
            eq(ncrWorkflow.aircraftSN, insp.aircraftSN),
            eq(ncrWorkflow.taskNumber, insp.taskNumber),
          ))
          .limit(1);
        if (existing.length === 0) pending.push(insp);
      } else if (insp.inspectionType === 'WO_STEP' && insp.workOrderNumber && insp.stepNumber) {
        const existing = await db
          .select({ id: ncrWorkflow.id })
          .from(ncrWorkflow)
          .where(and(
            eq(ncrWorkflow.tenantId, tenant.id),
            eq(ncrWorkflow.workOrder, insp.workOrderNumber),
            eq(ncrWorkflow.taskNumber, insp.stepNumber),
          ))
          .limit(1);
        if (existing.length === 0) pending.push(insp);
      }
    }

    return res.json(pending);
  } catch (err) {
    return res.status(500).json({ error: 'Pending NCR fetch failed', message: String(err) });
  }
}
