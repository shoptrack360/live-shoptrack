/**
 * GET /api/admin/baseline-snapshot/:id
 *
 * Returns the full payload for a single snapshot.
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { baselineSnapshots } from '../../../../db/schema.js';
import { and, eq } from 'drizzle-orm';
import { getTenant } from '../../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const id = parseInt(rawId, 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    const rows = await db
      .select()
      .from(baselineSnapshots)
      .where(and(eq(baselineSnapshots.id, id), eq(baselineSnapshots.tenantId, tenant.id)));

    if (!rows.length) return res.status(404).json({ error: 'Snapshot not found' });

    const row = rows[0];
    let parsed: unknown;
    try { parsed = JSON.parse(row.payload); } catch { parsed = null; }

    res.json({
      id:                row.id,
      label:             row.label,
      createdBy:         row.createdBy,
      snapshotAt:        row.snapshotAt,
      aircraftCount:     row.aircraftCount,
      tasksCount:        row.tasksCount,
      workOrdersCount:   row.workOrdersCount,
      taskPlanningCount: row.taskPlanningCount,
      teamHoursCount:    row.teamHoursCount,
      payload:           parsed,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch snapshot', message: String(err) });
  }
}
