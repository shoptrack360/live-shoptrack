/**
 * GET /api/mro/timesheets
 * All WO timesheet entries from wo_tracker (the WO Tracker module),
 * newest first. This is the correct source — techs clock in/out via
 * /wo-tracker which writes to wo_tracker, not wo_timesheets.
 * Joins wo_tracker → wo_templates for WO type, status, and description.
 * No woType filter — shows all WO types (MRO, MFG).
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { woTracker, woTemplates } from '../../../db/schema.js';
import { eq, and, or, desc, isNotNull } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    const rows = await db
      .select({
        id:            woTracker.id,
        name:          woTracker.name,
        stampNumber:   woTracker.stampNumber,
        workOrder:     woTracker.workOrderNumber,
        stepNumber:    woTracker.stepNumber,
        rework:        woTracker.rework,
        dateTimeIn:    woTracker.dateTimeIn,
        dateTimeOut:   woTracker.dateTimeOut,
        totalHours:    woTracker.totalHours,
        status:        woTracker.status,
        // from wo_templates (optional join — may not exist for all WOs)
        woNumber:      woTemplates.woNumber,
        woType:        woTemplates.woType,
        woStatus:      woTemplates.woStatus,
        aircraftSN:    woTemplates.aircraftSN,
        woDescription: woTemplates.woDescription,
      })
      .from(woTracker)
      .leftJoin(
        woTemplates,
        and(
          or(
            eq(woTracker.workOrderNumber, woTemplates.woNumber),
            eq(woTracker.workOrderNumber, woTemplates.workOrderNumber),
          ),
          eq(woTemplates.tenantId, tenant.id),
        )
      )
      .where(
        and(
          eq(woTracker.tenantId, tenant.id),
          isNotNull(woTracker.workOrderNumber),
        )
      )
      .orderBy(desc(woTracker.dateTimeIn));

    return res.json(rows);
  } catch (err) {
    console.error('[mro/timesheets GET]', String(err));
    return res.status(500).json({ error: 'Failed to fetch WO timesheets', message: String(err) });
  }
}
