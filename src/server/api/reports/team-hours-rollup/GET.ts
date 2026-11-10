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
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // Optional Aircraft S/N filter — comma-separated list, case-insensitive substring match
    const snParam = (req.query.sn as string | undefined) ?? '';
    const snFilters = snParam
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);

    // JOIN task_timesheets → task_planning.
    // task_planning rows are stored with a blank aircraftNumber (template/registry style),
    // so we match on taskNumber + tenantId, accepting either an exact aircraftNumber match
    // or a blank aircraftNumber (template row). Raw SQL handles the OR condition cleanly.
    // When snFilters is non-empty, restrict to rows whose aircraft_number contains any chip value.
    const snClause = snFilters.length > 0
      ? sql`AND (${sql.join(snFilters.map((sn) => sql`UPPER(ts.aircraft_number) LIKE ${'%' + sn + '%'}`), sql` OR `)})`
      : sql``;

    const rows = await db.execute(sql`
      SELECT
        COALESCE(tp.team, 'Unassigned') AS team,
        COALESCE(SUM(ts.total_hours), 0) AS total_hours,
        COALESCE(SUM(CASE WHEN ts.rework = 1 THEN ts.total_hours ELSE 0 END), 0) AS rework_hours,
        COUNT(ts.id) AS task_count,
        COUNT(DISTINCT ts.stamp_number) AS tech_count
      FROM task_timesheets ts
      LEFT JOIN task_planning tp
        ON tp.tenant_id = ts.tenant_id
        AND tp.task_number = ts.task_number
        AND (tp.aircraft_number = ts.aircraft_number OR tp.aircraft_number = '')
      WHERE ts.tenant_id = ${tenant.id}
        AND ts.status = 'COMPLETE'
        ${snClause}
      GROUP BY COALESCE(tp.team, 'Unassigned')
      ORDER BY COALESCE(SUM(ts.total_hours), 0) DESC
    `);

    const rawRows = (rows as unknown as { rows?: unknown[]; [key: number]: unknown[] })[0] as Array<{
      team: string;
      total_hours: string | number;
      rework_hours: string | number;
      task_count: string | number;
      tech_count: string | number;
    }> ?? [];

    const teams = rawRows.map((r) => ({
      team:        String(r.team),
      totalHours:  parseFloat(String(r.total_hours ?? 0)),
      reworkHours: parseFloat(String(r.rework_hours ?? 0)),
      taskCount:   Number(r.task_count ?? 0),
      techCount:   Number(r.tech_count ?? 0),
    }));

    const grandTotal = teams.reduce((s, t) => s + t.totalHours, 0);

    res.json({ teams, grandTotal: parseFloat(grandTotal.toFixed(2)), asOf: new Date().toISOString() });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load team hours rollup', message: String(err) });
  }
}
