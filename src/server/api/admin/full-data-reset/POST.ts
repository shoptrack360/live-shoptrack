/**
 * POST /api/admin/full-data-reset
 * Wipes ALL operational/imported data for this tenant, leaving only:
 *   - tenants (config)
 *   - users (accounts)
 *   - user_module_access
 *   - portal_sessions
 *   - super_admins
 *   - baseline_snapshots
 *   - audit_log
 *   - datastream_sync_log
 *
 * Requires { confirmed: true } in body + owner/system/admin role.
 * After this runs, re-import via Admin → Import tab.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { validatePortalTokenAsync } from '../../../lib/portal-sessions.js';

// Tables with tenant_id — scoped delete
const TENANT_SCOPED = [
  'task_timesheets',
  'wo_timesheets',
  'indirect_hours',
  'task_planning',
  'task_rev_history',
  'team_hours',
  'work_orders',
  'wo_tracker',
  'wo_steps',
  'wo_templates',
  'tasks',
  'aircraft',
  'tooling_certifications',
  'employee_training',
  'inventory_tracker',
  'stockroom_inventory',
  'stockroom_movements',
  'stockroom_movement',
  'product_structures',
  'ps_records',
  'planning_history',
  'workforce_events',
  'safety_events',
  'performance_metrics',
  'tenant_product_lines',
  'delivery_events',
  'ncr_sequences',
  'receiving_log',
];

// Tables without tenant_id — full clear
const UNSCOPED = [
  'qa_task_approvals',
  'qa_ncr_reports',
  'qa_inspections',
  'ncr_log',
  'ncr_workflow',
  'ncr_forms',
  'rec_ncr_log',
  'rec_ncr_forms',
  'receiving_inspection',
];

export default async function handler(req: Request, res: Response) {
  const tenant = getTenant(res);
  const rawHeader = req.headers['x-portal-token'];
  const portalToken = Array.isArray(rawHeader) ? rawHeader[0] : (rawHeader ?? '');
  const session = await validatePortalTokenAsync(portalToken);

  if (!session || !['owner', 'system', 'admin'].includes(session.role.toLowerCase())) {
    return res.status(403).json({ error: 'Forbidden — owner/system/admin only' });
  }

  if (req.body?.confirmed !== true) {
    return res.status(400).json({
      error: 'Safety check: send { confirmed: true } to proceed.',
      tables: { tenantScoped: TENANT_SCOPED.length, unscoped: UNSCOPED.length },
    });
  }

  const tid = tenant.id;
  const counts: Record<string, number> = {};

  async function del(table: string, query: string) {
    try {
      const result = await db.execute(sql.raw(query));
      // eslint-disable-next-line security/detect-object-injection
      counts[table] = (result as unknown as { affectedRows?: number }[])[0]?.affectedRows ?? 0;
    } catch {
      // eslint-disable-next-line security/detect-object-injection
      counts[table] = -1; // table may not exist yet — non-fatal
    }
  }

  // Tenant-scoped deletes
  for (const table of TENANT_SCOPED) {
    await del(table, `DELETE FROM \`${table}\` WHERE tenant_id = ${tid}`);
  }

  // Unscoped deletes
  for (const table of UNSCOPED) {
    await del(table, `DELETE FROM \`${table}\``);
  }

  const total = Object.values(counts).filter(n => n > 0).reduce((a, b) => a + b, 0);
  console.log(`[full-data-reset] Tenant ${tid} — deleted ${total} rows across ${Object.keys(counts).length} tables`);

  res.json({
    ok: true,
    message: `Full data reset complete. ${total} rows deleted across ${Object.keys(counts).length} tables. Ready for fresh import.`,
    counts,
  });
}
