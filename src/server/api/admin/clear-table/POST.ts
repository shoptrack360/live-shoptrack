/**
 * POST /api/admin/clear-table
 *
 * Clears a single named table for this tenant.
 * Accepts: { table: string }
 * Allowed tables are whitelisted — no arbitrary SQL injection possible.
 * Requires admin/owner role (checked via portal token + getTenant).
 */

import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

// Tables that are scoped by tenant_id
const TENANT_SCOPED: Record<string, string> = {
  aircraft:            'aircraft',
  users:               'users',
  tasks:               'tasks',
  task_planning:       'task_planning',
  task_timesheets:     'task_timesheets',
  work_orders:         'work_orders',
  wo_timesheets:       'wo_timesheets',
  tooling_certs:       'tooling_certifications',
  employee_training:   'employee_training',
  inventory:           'inventory_tracker',
  team_hours:          'team_hours',
  workforce_events:    'workforce_events',
  safety_events:       'safety_events',
  ncr_workflow:        'ncr_workflow',
};

// Tables without tenant_id — full clear
const UNSCOPED: Record<string, string> = {
  qa_ncr_reports:      'qa_ncr_reports',
  ncr_log:             'ncr_log',
  rec_ncr_log:         'rec_ncr_log',
  receiving_inspection:'receiving_inspection',
  qa_task_approvals:   'qa_task_approvals',
};

export default async function handler(req: Request, res: Response) {
  try {
    const { table } = req.body as { table?: string };
    if (!table) return res.status(400).json({ error: 'table is required' });

    const tenant = getTenant(res);
    const tid = tenant.id;

    // eslint-disable-next-line security/detect-object-injection
    if (TENANT_SCOPED[table]) {
      // eslint-disable-next-line security/detect-object-injection
      const tbl = TENANT_SCOPED[table];
      const [result] = await db.execute(
        sql.raw(`DELETE FROM \`${tbl}\` WHERE tenant_id = ${tid}`)
      ) as unknown as [{ affectedRows: number }];
      const rows = result?.affectedRows ?? 0;
      console.log(`[clear-table] Tenant ${tid} — cleared ${rows} rows from ${tbl}`);
      return res.json({ ok: true, table, rows, message: `Cleared ${rows} rows from ${tbl}.` });
    }

    // eslint-disable-next-line security/detect-object-injection
    if (UNSCOPED[table]) {
      // eslint-disable-next-line security/detect-object-injection
      const tbl = UNSCOPED[table];
      const [result] = await db.execute(
        sql.raw(`DELETE FROM \`${tbl}\``)
      ) as unknown as [{ affectedRows: number }];
      const rows = result?.affectedRows ?? 0;
      console.log(`[clear-table] Cleared ${rows} rows from ${tbl} (unscoped)`);
      return res.json({ ok: true, table, rows, message: `Cleared ${rows} rows from ${tbl}.` });
    }

    return res.status(400).json({ error: `Unknown table key: ${table}` });
  } catch (err) {
    console.error('[clear-table] Error:', err);
    res.status(500).json({ error: 'Clear failed', message: String(err) });
  }
}
