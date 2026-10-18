/**
 * GET /api/reports/team-hours-rollup
 *
 * Returns total hours logged per team by joining task_timesheets with
 * task_planning on (tenantId, aircraftNumber, taskNumber).
 *
 * Rows where task_planning.team IS NULL are grouped under "Unassigned".
 *
 * Response shape:
 *   {
 *     teams: [
 *       { team: string; totalHours: number; taskCount: number; reworkHours: number; techCount: number }
 *     ],
 *     grandTotal: number,
 *     asOf: string (ISO timestamp)
 *   }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets, taskPlanning } from '../../../db/schema.js';
import { eq, and, sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // JOIN task_timesheets → task_planning on aircraftNumber + taskNumber
    // Only COMPLETE timesheets with a non-null totalHours
    const rows = await db
      .select({
        team:        sql<string>`COALESCE(${taskPlanning.team}, 'Unassigned')`,
        totalHours:  sql<number>`COALESCE(SUM(${taskTimesheets.totalHours}), 0)`,
        reworkHours: sql<number>`COALESCE(SUM(CASE WHEN ${taskTimesheets.rework} = 1 THEN ${taskTimesheets.totalHours} ELSE 0 END), 0)`,
        taskCount:   sql<number>`COUNT(${taskTimesheets.id})`,
        techCount:   sql<number>`COUNT(DISTINCT ${taskTimesheets.stampNumber})`,
      })
      .from(taskTimesheets)
      .leftJoin(
        taskPlanning,
        and(
          eq(taskTimesheets.tenantId,       taskPlanning.tenantId),
          eq(taskTimesheets.aircraftNumber,  taskPlanning.aircraftNumber),
          eq(taskTimesheets.taskNumber,      taskPlanning.taskNumber),
        ),
      )
      .where(
        and(
          eq(taskTimesheets.tenantId, tenant.id),
          eq(taskTimesheets.status,   'COMPLETE'),
        ),
      )
      .groupBy(sql`COALESCE(${taskPlanning.team}, 'Unassigned')`)
      .orderBy(sql`COALESCE(SUM(${taskTimesheets.totalHours}), 0) DESC`);

    const teams = rows.map((r) => ({
      team:        String(r.team),
      totalHours:  parseFloat(String(r.totalHours ?? 0)),
      reworkHours: parseFloat(String(r.reworkHours ?? 0)),
      taskCount:   Number(r.taskCount ?? 0),
      techCount:   Number(r.techCount ?? 0),
    }));

    const grandTotal = teams.reduce((s, t) => s + t.totalHours, 0);

    res.json({ teams, grandTotal: parseFloat(grandTotal.toFixed(2)), asOf: new Date().toISOString() });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load team hours rollup', message: String(err) });
  }
}
