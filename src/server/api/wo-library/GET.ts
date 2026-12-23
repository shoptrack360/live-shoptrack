import type { Request, Response } from 'express';
import { db } from '../../db/index.js';
import { woTemplates } from '../../db/schema.js';
import { eq, and, inArray, desc } from 'drizzle-orm';
import { getTenant } from '../../middleware/tenant.js';

/**
 * GET /api/wo-library
 * Returns all RELEASED and CLOSED WOs (both MFG and MRO) for the read-only WO Library.
 * Accessible to all authenticated roles — no role gate.
 */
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
        woDescription:    woTemplates.woDescription,
        initiatedBy:      woTemplates.initiatedBy,
        plannedDate:      woTemplates.plannedDate,
        targetCompletionDate: woTemplates.targetCompletionDate,
        estimatedHours:   woTemplates.estimatedHours,
        step1SignedBy:    woTemplates.step1SignedBy,
        step2SignedBy:    woTemplates.step2SignedBy,
        step3SignedBy:    woTemplates.step3SignedBy,
        step6SignedBy:    woTemplates.step6SignedBy,
        step7SignedBy:    woTemplates.step7SignedBy,
        createdAt:        woTemplates.createdAt,
      })
      .from(woTemplates)
      .where(
        and(
          eq(woTemplates.tenantId, tenant.id),
          inArray(woTemplates.woStatus, ['RELEASED', 'CLOSED']),
        ),
      )
      .orderBy(desc(woTemplates.createdAt));

    return res.json({ wos: rows });
  } catch (err) {
    console.error('[wo-library GET]', String(err));
    return res.status(500).json({ error: 'Failed to fetch WO library', message: String(err) });
  }
}
