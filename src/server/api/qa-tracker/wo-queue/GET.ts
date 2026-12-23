/**
 * GET /api/qa-tracker/wo-queue
 *
 * Returns all RELEASED MFG WOs for the QA Tracker "WO Review" tab.
 * Each row includes the WO's Section 5 and Section 6 sign state so the
 * frontend can show what still needs QA sign-off.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { woTemplates } from '../../../db/schema.js';
import { eq, and, inArray } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    const rows = await db
      .select({
        id:               woTemplates.id,
        woNumber:         woTemplates.woNumber,
        woType:           woTemplates.woType,
        woStatus:         woTemplates.woStatus,
        aircraftSN:       woTemplates.aircraftSN,
        assemblyNumber:   woTemplates.assemblyNumber,
        assemblyRevLevel: woTemplates.assemblyRevLevel,
        plannedDate:      woTemplates.plannedDate,
        initiatedBy:      woTemplates.initiatedBy,
        woDescription:    woTemplates.woDescription,
        plannedSteps:     woTemplates.plannedSteps,
        // Section 5 state
        qa1Result:        woTemplates.qa1Result,
        qa1Notes:         woTemplates.qa1Notes,
        qa1Stamp:         woTemplates.qa1Stamp,
        step5SignedBy:    woTemplates.step5SignedBy,
        step5SignedAt:    woTemplates.step5SignedAt,
        // Section 6 state
        qaFinalResult:    woTemplates.qaFinalResult,
        qaFinalNotes:     woTemplates.qaFinalNotes,
        qaFinalStamp:     woTemplates.qaFinalStamp,
        step6SignedBy:    woTemplates.step6SignedBy,
        step6SignedAt:    woTemplates.step6SignedAt,
        // Step 3 signed (prerequisite for Section 5)
        step3SignedBy:    woTemplates.step3SignedBy,
        step3SignedAt:    woTemplates.step3SignedAt,
        currentStep:      woTemplates.currentStep,
        createdAt:        woTemplates.createdAt,
      })
      .from(woTemplates)
      .where(
        and(
          eq(woTemplates.tenantId, tenant.id),
          eq(woTemplates.woType, 'mfg'),
          inArray(woTemplates.woStatus, ['RELEASED', 'CLOSED']),
        )
      )
      .orderBy(woTemplates.createdAt);

    return res.json(rows);
  } catch (err) {
    console.error('[qa-tracker/wo-queue GET]', String(err));
    return res.status(500).json({ error: 'Failed to fetch WO queue', message: String(err) });
  }
}
