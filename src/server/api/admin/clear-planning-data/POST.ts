/**
 * POST /api/admin/clear-planning-data
 *
 * Wipes all seed / demo / practice-run data from every import-managed table
 * for this tenant, leaving aircraft, users, tenants, and passkeys untouched.
 *
 * Tables cleared (tenant-scoped where applicable):
 *   tasks, task_planning, task_timesheets, qa_task_approvals,
 *   qa_ncr_reports, ncr_log, rec_ncr_log, receiving_inspection,
 *   work_orders, wo_timesheets, tooling_certifications, employee_training,
 *   inventory_tracker, team_hours
 *
 * Requires owner or admin role (checked via portal token).
 */

import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const tid = tenant.id;

    // Tables that have a tenant_id column — scoped delete
    const tenantScoped = [
      'tasks',
      'task_planning',
      'task_timesheets',
      'qa_task_approvals',
      'work_orders',
      'wo_timesheets',
      'tooling_certifications',
      'employee_training',
      'team_hours',
    ];

    // Tables without tenant_id — full clear (single-tenant data)
    const unscoped = [
      'qa_ncr_reports',
      'ncr_log',
      'rec_ncr_log',
      'receiving_inspection',
      'inventory_tracker',
    ];

    const counts: Record<string, number> = {};

    for (const table of tenantScoped) {
      const [result] = await db.execute(
        sql.raw(`DELETE FROM \`${table}\` WHERE tenant_id = ${tid}`)
      ) as unknown as [{ affectedRows: number }];
      // eslint-disable-next-line security/detect-object-injection
      counts[table] = result?.affectedRows ?? 0;
    }

    for (const table of unscoped) {
      const [result] = await db.execute(
        sql.raw(`DELETE FROM \`${table}\``)
      ) as unknown as [{ affectedRows: number }];
      // eslint-disable-next-line security/detect-object-injection
      counts[table] = result?.affectedRows ?? 0;
    }

    const total = Object.values(counts).reduce((a, b) => a + b, 0);

    console.log(`[clear-planning-data] Tenant ${tid} — cleared ${total} rows across ${Object.keys(counts).length} tables.`);

    res.json({
      ok: true,
      message: `Cleared ${total} rows across ${Object.keys(counts).length} tables. Ready for fresh import.`,
      counts,
    });
  } catch (err) {
    console.error('[clear-planning-data] Error:', err);
    res.status(500).json({ error: 'Clear failed', message: String(err) });
  }
}
