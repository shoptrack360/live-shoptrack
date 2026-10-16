/**
 * POST /api/admin/baseline-snapshot
 *
 * Captures a write-once snapshot of the five core planning tables:
 *   aircraft | tasks | work_orders | task_planning | team_hours
 *
 * Body: { label?: string; createdBy?: string }
 * Returns: { id, label, snapshotAt, counts }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import {
  aircraft, tasks, taskPlanning, teamHours,
  baselineSnapshots,
} from '../../../db/schema.js';
import { eq, sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { label, createdBy } = req.body as { label?: string; createdBy?: string };

    const now = new Date();
    const dateStr = now.toLocaleDateString('en-US', {
      year: 'numeric', month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
    const snapshotLabel = (label?.trim()) || `Baseline — ${dateStr}`;
    const author = (createdBy?.trim()) || 'admin';

    // Read all five tables for this tenant in parallel
    // work_orders uses raw SQL to avoid schema/column mismatch on older DBs
    const [aircraftRows, taskRows, woResult, tpRows, thRows] = await Promise.all([
      db.select().from(aircraft).where(eq(aircraft.tenantId, tenant.id)),
      db.select().from(tasks).where(eq(tasks.tenantId, tenant.id)),
      db.execute(sql.raw(`SELECT * FROM work_orders WHERE tenant_id = ${tenant.id}`)),
      db.select().from(taskPlanning).where(eq(taskPlanning.tenantId, tenant.id)),
      db.select().from(teamHours).where(eq(teamHours.tenantId, tenant.id)),
    ]);

    // mysql2 returns [rows, fields] — rows is index 0
    const woRows: unknown[] = (Array.isArray(woResult) && Array.isArray(woResult[0]))
      ? woResult[0] as unknown[]
      : [];

    const payload = JSON.stringify({
      snapshotAt: now.toISOString(),
      aircraft:     aircraftRows,
      tasks:        taskRows,
      workOrders:   woRows,
      taskPlanning: tpRows,
      teamHours:    thRows,
    });

    const [inserted] = await db.insert(baselineSnapshots).values({
      tenantId:          tenant.id,
      label:             snapshotLabel,
      createdBy:         author,
      aircraftCount:     aircraftRows.length,
      tasksCount:        taskRows.length,
      workOrdersCount:   woRows.length,
      taskPlanningCount: tpRows.length,
      teamHoursCount:    thRows.length,
      payload,
    }).$returningId();

    res.status(201).json({
      id:          inserted.id,
      label:       snapshotLabel,
      snapshotAt:  now.toISOString(),
      createdBy:   author,
      counts: {
        aircraft:     aircraftRows.length,
        tasks:        taskRows.length,
        workOrders:   woRows.length,
        taskPlanning: tpRows.length,
        teamHours:    thRows.length,
      },
    });
  } catch (err) {
    res.status(500).json({ error: 'Snapshot failed', message: String(err) });
  }
}
