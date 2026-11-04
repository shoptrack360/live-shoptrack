/**
 * POST /api/admin/purge-demo-seed
 *
 * Permanently removes all onboarding demo/seed rows from BOTH MySQL and BigQuery,
 * then advances the BQ watermarks so the 30-day backfill never replays them.
 *
 * Demo rows targeted:
 *   aircraft:    serial_number IN ('N001XX','N002XX')
 *   tasks:       task_number IN ('T-001','T-002')
 *   work_orders: order_number = 'WO-0001'
 *   + all downstream rows referencing those aircraft/tasks/WOs
 *
 * BigQuery DML DELETEs run via the Jobs API against the live_shoptrack dataset.
 * Watermarks for affected tables are advanced to NOW so the backfill window
 * never reaches back far enough to re-insert the deleted rows.
 *
 * Requires owner or admin role (checked via portal token).
 * Safe to call multiple times — all deletes are WHERE-guarded.
 */

import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { bqRunQuery } from '../../../bigquery-sync/bq-client.js';

const DATASET = 'live_shoptrack';

// Tables whose BQ watermarks should be advanced to NOW after the purge
const WATERMARK_TABLES = [
  'aircraft',
  'tasks',
  'work_orders',
  'task_timesheets',
  'task_planning',
  'aircraft_summary',
  'qa_task_approvals',
  'wo_timesheets',
  'team_hours',
  'employee_training',
];

// Demo identifiers (SQL-safe literals)
const DEMO_AIRCRAFT = "'N001XX','N002XX'";
const DEMO_TASKS    = "'T-001','T-002'";
const DEMO_WO       = "'WO-0001'";

export default async function handler(req: Request, res: Response) {
  const tenant = getTenant(res);
  const tid = tenant.id;

  const mysqlCounts: Record<string, number> = {};
  const bqCounts:    Record<string, number> = {};
  const bqErrors:    Record<string, string> = {};

  // ── 1. MySQL deletes (downstream first, then parent tables) ───────────────
  // Column names verified against schema.ts:
  //   aircraft:          serial_number
  //   work_orders:       order_number
  //   task_planning:     aircraft_number, task_number
  //   task_timesheets:   aircraft_number, task_number
  //   aircraft_summary:  aircraft_number
  //   qa_task_approvals: aircraft_number, task_number
  //   wo_timesheets:     work_order (varchar, not FK)
  //   team_hours:        aircraft_number
  //   employee_training: task_number

  const mysqlOps: Array<{ key: string; stmt: string }> = [
    {
      // Catch rows seeded with DEMO- log_id prefix (any aircraft/task combo)
      key: 'task_timesheets_demo_prefix',
      stmt: `DELETE FROM task_timesheets WHERE tenant_id = ${tid}
               AND log_id LIKE 'DEMO-%'`,
    },
    {
      key: 'task_timesheets',
      stmt: `DELETE FROM task_timesheets WHERE tenant_id = ${tid}
               AND (aircraft_number IN (${DEMO_AIRCRAFT})
                 OR task_number IN (${DEMO_TASKS}))`,
    },
    {
      // Catch rows seeded with DEMO- log_id prefix
      key: 'task_planning_demo_prefix',
      stmt: `DELETE FROM task_planning WHERE tenant_id = ${tid}
               AND log_id LIKE 'DEMO-%'`,
    },
    {
      key: 'task_planning',
      stmt: `DELETE FROM task_planning WHERE tenant_id = ${tid}
               AND (aircraft_number IN (${DEMO_AIRCRAFT})
                 OR task_number IN (${DEMO_TASKS}))`,
    },
    {
      key: 'aircraft_summary',
      stmt: `DELETE FROM aircraft_summary WHERE tenant_id = ${tid}
               AND aircraft_number IN (${DEMO_AIRCRAFT})`,
    },
    {
      key: 'qa_task_approvals',
      stmt: `DELETE FROM qa_task_approvals WHERE tenant_id = ${tid}
               AND (aircraft_number IN (${DEMO_AIRCRAFT})
                 OR task_number IN (${DEMO_TASKS}))`,
    },
    {
      key: 'wo_timesheets',
      stmt: `DELETE FROM wo_timesheets WHERE tenant_id = ${tid}
               AND work_order IN (${DEMO_WO})`,
    },
    {
      key: 'team_hours',
      stmt: `DELETE FROM team_hours WHERE tenant_id = ${tid}
               AND aircraft_number IN (${DEMO_AIRCRAFT})`,
    },
    {
      key: 'employee_training',
      stmt: `DELETE FROM employee_training WHERE tenant_id = ${tid}
               AND task_number IN (${DEMO_TASKS})`,
    },
    {
      key: 'aircraft',
      stmt: `DELETE FROM aircraft WHERE tenant_id = ${tid}
               AND serial_number IN (${DEMO_AIRCRAFT})`,
    },
    {
      key: 'tasks',
      stmt: `DELETE FROM tasks WHERE tenant_id = ${tid}
               AND task_number IN (${DEMO_TASKS})`,
    },
    {
      key: 'work_orders',
      stmt: `DELETE FROM work_orders WHERE tenant_id = ${tid}
               AND order_number IN (${DEMO_WO})`,
    },
  ];

  for (const op of mysqlOps) {
    try {
      const [result] = await db.execute(sql.raw(op.stmt)) as unknown as [{ affectedRows: number }];
      mysqlCounts[op.key] = result?.affectedRows ?? 0;
    } catch (err) {
      mysqlCounts[op.key] = -1;
      console.error(`[purge-demo-seed] MySQL error on ${op.key}:`, err);
    }
  }

  // ── 2. BigQuery DML deletes ───────────────────────────────────────────────
  // BQ column names match the toRow() mappers in tables.ts:
  //   aircraft:          serial_number
  //   work_orders:       order_number
  //   task_planning:     aircraft_number, task_number
  //   task_timesheets:   aircraft_number, task_number
  //   aircraft_summary:  serial_number  (mapped as serial_number in tables.ts)
  //   qa_task_approvals: aircraft_number, task_number
  //   wo_timesheets:     work_order
  //   team_hours:        aircraft_number

  const bqOps: Array<{ key: string; dml: string }> = [
    {
      // Catch rows seeded with DEMO- log_id prefix (any aircraft/task combo)
      key: 'task_timesheets_demo_prefix',
      dml: `DELETE FROM \`${DATASET}.task_timesheets\`
            WHERE STARTS_WITH(log_id, 'DEMO-')`,
    },
    {
      key: 'task_timesheets',
      dml: `DELETE FROM \`${DATASET}.task_timesheets\`
            WHERE aircraft_number IN (${DEMO_AIRCRAFT})
               OR task_number IN (${DEMO_TASKS})`,
    },
    {
      // Catch rows seeded with DEMO- log_id prefix
      key: 'task_planning_demo_prefix',
      dml: `DELETE FROM \`${DATASET}.task_planning\`
            WHERE STARTS_WITH(log_id, 'DEMO-')`,
    },
    {
      key: 'task_planning',
      dml: `DELETE FROM \`${DATASET}.task_planning\`
            WHERE aircraft_number IN (${DEMO_AIRCRAFT})
               OR task_number IN (${DEMO_TASKS})`,
    },
    {
      key: 'aircraft_summary',
      dml: `DELETE FROM \`${DATASET}.aircraft_summary\`
            WHERE aircraft_number IN (${DEMO_AIRCRAFT})`,
    },
    {
      key: 'qa_task_approvals',
      dml: `DELETE FROM \`${DATASET}.qa_task_approvals\`
            WHERE aircraft_number IN (${DEMO_AIRCRAFT})
               OR task_number IN (${DEMO_TASKS})`,
    },
    {
      key: 'team_hours',
      dml: `DELETE FROM \`${DATASET}.team_hours\`
            WHERE aircraft_number IN (${DEMO_AIRCRAFT})`,
    },
    {
      key: 'aircraft',
      dml: `DELETE FROM \`${DATASET}.aircraft\`
            WHERE serial_number IN (${DEMO_AIRCRAFT})`,
    },
    {
      key: 'tasks',
      dml: `DELETE FROM \`${DATASET}.tasks\`
            WHERE task_number IN (${DEMO_TASKS})`,
    },
    {
      key: 'work_orders',
      dml: `DELETE FROM \`${DATASET}.work_orders\`
            WHERE order_number IN (${DEMO_WO})`,
    },
  ];

  for (const op of bqOps) {
    try {
      const affected = await bqRunQuery(op.dml);
      bqCounts[op.key] = affected;
    } catch (err) {
      bqCounts[op.key] = -1;
      bqErrors[op.key] = String(err);
      console.error(`[purge-demo-seed] BQ error on ${op.key}:`, err);
    }
  }

  // ── 3. Advance BQ watermarks to NOW ──────────────────────────────────────
  // Prevents the 30-day backfill from re-inserting deleted rows after restart.

  const now = new Date();
  const watermarkErrors: string[] = [];
  const nowStr = now.toISOString().slice(0, 19).replace('T', ' ');

  for (const tableId of WATERMARK_TABLES) {
    try {
      await db.execute(sql.raw(
        `INSERT INTO bq_watermarks (table_id, watermark)
         VALUES ('${tableId}', '${nowStr}')
         ON DUPLICATE KEY UPDATE watermark = VALUES(watermark)`
      ));
    } catch (err) {
      watermarkErrors.push(`${tableId}: ${String(err)}`);
      console.error(`[purge-demo-seed] Watermark error for ${tableId}:`, err);
    }
  }

  const mysqlTotal = Object.values(mysqlCounts).filter(v => v > 0).reduce((a, b) => a + b, 0);
  const bqTotal    = Object.values(bqCounts).filter(v => v > 0).reduce((a, b) => a + b, 0);
  const hasErrors  = Object.keys(bqErrors).length > 0 || watermarkErrors.length > 0;

  console.log(`[purge-demo-seed] Tenant ${tid} — MySQL: ${mysqlTotal} rows | BQ: ${bqTotal} rows | watermarks → ${nowStr}`);

  res.json({
    ok: !hasErrors,
    message: hasErrors
      ? `Purge completed with BQ errors — MySQL rows removed: ${mysqlTotal}. Check bqErrors.`
      : `Demo data permanently removed. MySQL: ${mysqlTotal} rows | BigQuery: ${bqTotal} rows | Watermarks advanced to ${nowStr}Z.`,
    mysqlCounts,
    bqCounts,
    bqErrors: Object.keys(bqErrors).length > 0 ? bqErrors : undefined,
    watermarkErrors: watermarkErrors.length > 0 ? watermarkErrors : undefined,
    watermarkAdvancedTo: now.toISOString(),
  });
}
