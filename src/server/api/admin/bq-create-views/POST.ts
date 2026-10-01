/**
 * POST /api/admin/bq-create-views
 *
 * Creates (or replaces) BigQuery views in live_shoptrack that Looker Studio
 * should use instead of the raw tables.  Currently provisions:
 *
 *   task_planning_deduped  — MAX(id) per (tenant_id, aircraft_number, task_number)
 *                            eliminates the ~300 duplicate rows per task that exist
 *                            in the raw task_planning table.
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

export default async function handler(req: Request, res: Response) {
  try {
    await createOrReplaceView(DATASET, 'task_planning_deduped', TASK_PLANNING_DEDUPED_SQL);

    res.json({
      ok: true,
      views: ['task_planning_deduped'],
      message: 'BigQuery views created/updated successfully. Point Looker Studio at task_planning_deduped instead of task_planning.',
    });
  } catch (err) {
    console.error('[bq-create-views] Error:', err);
    res.status(500).json({
      ok: false,
      error: String(err),
    });
  }
}
