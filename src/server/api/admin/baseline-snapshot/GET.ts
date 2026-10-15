/**
 * GET /api/admin/baseline-snapshot
 *
 * Returns all snapshot headers for this tenant, newest first.
 * Does NOT include the payload — use GET /:id for that.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { baselineSnapshots } from '../../../db/schema.js';
import { eq, desc } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    const rows = await db
      .select({
        id:                baselineSnapshots.id,
        label:             baselineSnapshots.label,
        createdBy:         baselineSnapshots.createdBy,
        snapshotAt:        baselineSnapshots.snapshotAt,
        aircraftCount:     baselineSnapshots.aircraftCount,
        tasksCount:        baselineSnapshots.tasksCount,
        workOrdersCount:   baselineSnapshots.workOrdersCount,
        taskPlanningCount: baselineSnapshots.taskPlanningCount,
        teamHoursCount:    baselineSnapshots.teamHoursCount,
      })
      .from(baselineSnapshots)
      .where(eq(baselineSnapshots.tenantId, tenant.id))
      .orderBy(desc(baselineSnapshots.snapshotAt));

    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch snapshots', message: String(err) });
  }
}
