/**
 * GET /api/mro/steps
 * All wo_steps (planned steps from the WO Planning Package) for all WO types,
 * joined to wo_templates for context. No woType filter — MRO and MFG both included.
 * Optional query: ?woId=123
 *
 * Note: wo_steps are authored in /wo-template (Planning Package, Section 2).
 * MFG WOs that were never run through the planner will have no rows here —
 * their step activity lives in wo_tracker instead.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { woSteps, woTemplates } from '../../../db/schema.js';
import { eq, and, asc } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const woIdFilter = typeof req.query.woId === 'string' ? parseInt(req.query.woId, 10) : null;

    const conditions = [
      eq(woTemplates.tenantId, tenant.id),
      // No woType filter — show steps for all WO types
    ];
    if (woIdFilter && !isNaN(woIdFilter)) conditions.push(eq(woSteps.woId, woIdFilter));

    const rows = await db
      .select({
        id:             woSteps.id,
        woId:           woSteps.woId,
        stepNumber:     woSteps.stepNumber,
        title:          woSteps.title,
        description:    woSteps.description,
        team:           woSteps.team,
        estimatedHours: woSteps.estimatedHours,
        status:         woSteps.status,
        assignedTo:     woSteps.assignedTo,
        notes:          woSteps.notes,
        createdAt:      woSteps.createdAt,
        // from wo_templates
        woNumber:       woTemplates.woNumber,
        woType:         woTemplates.woType,
        woStatus:       woTemplates.woStatus,
        aircraftSN:     woTemplates.aircraftSN,
        woDescription:  woTemplates.woDescription,
      })
      .from(woSteps)
      .innerJoin(
        woTemplates,
        and(
          eq(woSteps.woId, woTemplates.id),
          eq(woTemplates.tenantId, tenant.id),
        )
      )
      .where(and(...conditions))
      .orderBy(asc(woTemplates.id), asc(woSteps.stepNumber));

    return res.json(rows);
  } catch (err) {
    console.error('[mro/steps GET]', String(err));
    return res.status(500).json({ error: 'Failed to fetch WO steps', message: String(err) });
  }
}
