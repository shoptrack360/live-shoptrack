/**
 * POST /api/admin/bq-create-views
 *
 * Creates (or replaces) BigQuery views in live_shoptrack that Looker Studio
 * should use instead of the raw tables.  Currently provisions:
 *
 *   task_planning_deduped       — MAX(id) per (tenant_id, aircraft_number, task_number)
 *                                 eliminates duplicate rows in the raw task_planning table.
 *
 *   task_planning_team_summary  — per (tenant_id, team, aircraft_number):
 *                                 sums planned_hours and actual_hours from
 *                                 task_planning_deduped (HH:MM:SS → decimal hours).
 *                                 Looker points at this view for team-level hour charts.
 *
 * Requires owner-level session token.
 */

import type { Request, Response } from 'express';
import { createOrReplaceView } from '../../../bigquery-sync/bq-client.js';

const DATASET = 'live_shoptrack';

// The dedup view: for each (tenant_id, aircraft_number, task_number) combination
// keep only the row with the highest id — same logic as the Excel export script.
const TASK_PLANNING_DEDUPED_SQL = `
SELECT
  tp.id,
  tp.tenant_id,
  tp.aircraft_number,
  tp.task_number,
  tp.team,
  tp.actual_hours,
  tp.rework_hours,
  tp.non_rework_hours,
  tp.planned_hours,
  tp.status,
  tp.qa_status,
  tp.qa_state,
  tp.productivity,
  tp.planned_productivity,
  tp.target,
  tp.created_at
FROM \`${DATASET}.task_planning\` tp
INNER JOIN (
  SELECT
    tenant_id,
    aircraft_number,
    task_number,
    MAX(id) AS max_id
  FROM \`${DATASET}.task_planning\`
  GROUP BY tenant_id, aircraft_number, task_number
) dedup
  ON  tp.id            = dedup.max_id
  AND tp.tenant_id     = dedup.tenant_id
  AND tp.aircraft_number = dedup.aircraft_number
  AND tp.task_number   = dedup.task_number
`.trim();

// Team summary view: per (tenant_id, team, aircraft_number) sum planned and actual hours.
// Hours are stored as HH:MM:SS strings in BQ; convert to decimal via TIME_TO_SEC / 3600.
// Built on top of task_planning_deduped so duplicates are already eliminated.
// Only rows with a non-null, non-empty team are included.
// BigQuery standard SQL: TIME_DIFF(t, TIME '00:00:00', SECOND) / 3600.0 → decimal hours.
// SAFE.PARSE_TIME handles any malformed values gracefully (returns NULL → IFNULL → 0).
const TASK_PLANNING_TEAM_SUMMARY_SQL = `
SELECT
  tenant_id,
  team,
  aircraft_number,
  ROUND(
    SUM(
      IFNULL(
        TIME_DIFF(SAFE.PARSE_TIME('%H:%M:%S', planned_hours), TIME '00:00:00', SECOND),
        0
      ) / 3600.0
    ), 4
  ) AS planned_hours_decimal,
  ROUND(
    SUM(
      IFNULL(
        TIME_DIFF(SAFE.PARSE_TIME('%H:%M:%S', actual_hours), TIME '00:00:00', SECOND),
        0
      ) / 3600.0
    ), 4
  ) AS actual_hours_decimal
FROM \`${DATASET}.task_planning_deduped\`
WHERE team IS NOT NULL AND team != ''
GROUP BY tenant_id, team, aircraft_number
`.trim();

export default async function handler(req: Request, res: Response) {
  try {
    // Step 1: dedup view (must exist before team summary references it)
    await createOrReplaceView(DATASET, 'task_planning_deduped', TASK_PLANNING_DEDUPED_SQL);

    // Step 2: team summary view (depends on task_planning_deduped)
    await createOrReplaceView(DATASET, 'task_planning_team_summary', TASK_PLANNING_TEAM_SUMMARY_SQL);

    res.json({
      ok: true,
      views: ['task_planning_deduped', 'task_planning_team_summary'],
      message: [
        'BigQuery views created/updated successfully.',
        'task_planning_deduped: deduplicated task rows — use for task-level charts.',
        'task_planning_team_summary: planned_hours_decimal + actual_hours_decimal grouped by team + aircraft_number — point Looker team charts here.',
      ].join(' | '),
    });
  } catch (err) {
    console.error('[bq-create-views] Error:', err);
    res.status(500).json({
      ok: false,
      error: String(err),
    });
  }
}
