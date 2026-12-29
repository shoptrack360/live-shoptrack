/**
 * GET /api/reports/team-task-status
 *
 * Returns per-team task counts: planned, inProgress, completed.
 * Joins task_planning (for team assignment + planned count) with
 * task_timesheets (for in-progress / completed counts).
 *
 * Optional query params:
 *   ?line=QD-400   — filter by product line (via aircraft table)
 *
 * Response shape:
 *   { teams: [{ team: string; planned: number; inProgress: number; completed: number }] }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const line = (req.query.line as string | undefined)?.trim() ?? '';
    // ?sn= accepts a single S/N value (with or without "S/N " prefix)
    const snRaw = (req.query.sn as string | undefined)?.trim() ?? '';
    const sn    = snRaw.replace(/^S\/N\s*/i, '').trim(); // strip prefix for comparison

    // Optional product-line filter via aircraft table
    const lineClause = line
      ? sql`AND EXISTS (
          SELECT 1 FROM aircraft ac
          WHERE ac.tenant_id = tp.tenant_id
            AND ac.serial_number = TRIM(REPLACE(tp.aircraft_number, 'S/N ', ''))
            AND ac.product_line = ${line}
        )`
      : sql``;

    // Optional S/N filter — restrict to rows for a specific aircraft serial number
    const snClauseTp = sn
      ? sql`AND (tp.aircraft_number = ${'S/N ' + sn} OR tp.aircraft_number = ${sn} OR tp.aircraft_number = '')`
      : sql``;
    const snClauseTs = sn
      ? sql`AND (ts.aircraft_number = ${'S/N ' + sn} OR ts.aircraft_number = ${sn})`
      : sql``;

    // Planned count: distinct tasks in task_planning per team
    const plannedRows = await db.execute(sql`
      SELECT
        COALESCE(tp.team, 'Unassigned') AS team,
        COUNT(DISTINCT CONCAT(tp.aircraft_number, '|', tp.task_number)) AS planned
      FROM task_planning tp
      WHERE tp.tenant_id = ${tenant.id}
        ${lineClause}
        ${snClauseTp}
      GROUP BY COALESCE(tp.team, 'Unassigned')
    `);

    // In-progress count: task_timesheets rows with status IN_PROGRESS joined to task_planning for team
    const lineClauseTs = line
      ? sql`AND EXISTS (
          SELECT 1 FROM aircraft ac
          WHERE ac.tenant_id = ts.tenant_id
            AND ac.serial_number = TRIM(REPLACE(ts.aircraft_number, 'S/N ', ''))
            AND ac.product_line = ${line}
        )`
      : sql``;

    const inProgressRows = await db.execute(sql`
      SELECT
        COALESCE(tp.team, 'Unassigned') AS team,
        COUNT(DISTINCT CONCAT(ts.aircraft_number, '|', ts.task_number)) AS in_progress
      FROM task_timesheets ts
      LEFT JOIN task_planning tp
        ON tp.tenant_id = ts.tenant_id
        AND tp.task_number = ts.task_number
        AND (tp.aircraft_number = ts.aircraft_number OR tp.aircraft_number = '')
      WHERE ts.tenant_id = ${tenant.id}
        AND ts.status = 'IN_PROGRESS'
        ${lineClauseTs}
        ${snClauseTs}
      GROUP BY COALESCE(tp.team, 'Unassigned')
    `);

    // Completed count: distinct tasks with at least one COMPLETE row
    const completedRows = await db.execute(sql`
      SELECT
        COALESCE(tp.team, 'Unassigned') AS team,
        COUNT(DISTINCT CONCAT(ts.aircraft_number, '|', ts.task_number)) AS completed
      FROM task_timesheets ts
      LEFT JOIN task_planning tp
        ON tp.tenant_id = ts.tenant_id
        AND tp.task_number = ts.task_number
        AND (tp.aircraft_number = ts.aircraft_number OR tp.aircraft_number = '')
      WHERE ts.tenant_id = ${tenant.id}
        AND ts.status = 'COMPLETE'
        ${lineClauseTs}
        ${snClauseTs}
      GROUP BY COALESCE(tp.team, 'Unassigned')
    `);

    type RawRow = Record<string, unknown>;
    const planned    = ((plannedRows    as unknown as [RawRow[]])[0]) ?? [];
    const inProgress = ((inProgressRows as unknown as [RawRow[]])[0]) ?? [];
    const completed  = ((completedRows  as unknown as [RawRow[]])[0]) ?? [];

    // Merge into a single map keyed by team
    const map: Record<string, { planned: number; inProgress: number; completed: number }> = {};
    const ensure = (team: string) => {
      // eslint-disable-next-line security/detect-object-injection
      if (!map[team]) map[team] = { planned: 0, inProgress: 0, completed: 0 };
    };
    // eslint-disable-next-line security/detect-object-injection
    for (const r of planned)    { const t = String(r.team ?? 'Unassigned'); ensure(t); map[t].planned    = Number(r.planned    ?? 0); }
    // eslint-disable-next-line security/detect-object-injection
    for (const r of inProgress) { const t = String(r.team ?? 'Unassigned'); ensure(t); map[t].inProgress = Number(r.in_progress ?? 0); }
    // eslint-disable-next-line security/detect-object-injection
    for (const r of completed)  { const t = String(r.team ?? 'Unassigned'); ensure(t); map[t].completed  = Number(r.completed  ?? 0); }

    // Sort: production flow order — highest team number first, Team 1 always last
    const teams = Object.entries(map)
      .map(([team, counts]) => ({ team, ...counts }))
      .sort((a, b) => {
        const na = parseInt(a.team.replace(/\D/g, ''), 10) || 0;
        const nb = parseInt(b.team.replace(/\D/g, ''), 10) || 0;
        const adjA = na === 1 ? -Infinity : na;
        const adjB = nb === 1 ? -Infinity : nb;
        return adjB - adjA;
      });

    res.json({ teams });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load team task status', message: String(err) });
  }
}
