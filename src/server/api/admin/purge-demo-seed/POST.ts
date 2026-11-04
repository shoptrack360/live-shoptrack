/**
 * POST /api/admin/purge-demo-seed
 * Deletes ALL onboarding placeholder (demo seed) data for this tenant:
 *   - aircraft where tail_number IN ('N001XX','N002XX') or model LIKE 'Demo %'
 *   - tasks where task_number IN ('T-001','T-002') or description LIKE 'Demo %'
 *   - work_orders where work_order_number = 'WO-0001' or description LIKE 'Demo %'
 *   - task_timesheets, wo_timesheets, task_planning, team_hours, aircraft_summary
 *     rows that reference those aircraft/tasks/WOs
 * Owner/system/admin only. Remove this route after use.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { validatePortalToken } from '../../../lib/portal-sessions.js';

export default async function handler(req: Request, res: Response) {
  const tenant = getTenant(res);
  const rawHeader = req.headers['x-portal-token'];
  const portalToken = Array.isArray(rawHeader) ? rawHeader[0] : (rawHeader ?? '');
  const session = validatePortalToken(portalToken);
  if (!session || !['owner', 'system', 'admin'].includes(session.role.toLowerCase())) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const tid = tenant.id;
  const counts: Record<string, number> = {};

  async function del(label: string, query: string) {
    const result = await db.execute(sql.raw(query));
    const rows = (result as unknown as { affectedRows?: number }[])[0]?.affectedRows ?? 0;
    counts[label] = rows;
  }

  try {
    // ── 1. task_timesheets referencing demo aircraft or tasks ─────────────
    await del('task_timesheets',
      `DELETE FROM task_timesheets WHERE tenant_id = ${tid}
       AND (aircraft_number IN ('N001XX','N002XX') OR task_number IN ('T-001','T-002'))`
    );

    // ── 2. wo_timesheets referencing demo WO ──────────────────────────────
    await del('wo_timesheets',
      `DELETE FROM wo_timesheets WHERE tenant_id = ${tid}
       AND work_order_number = 'WO-0001'`
    );

    // ── 3. task_planning rows for demo aircraft/tasks ─────────────────────
    await del('task_planning',
      `DELETE FROM task_planning WHERE tenant_id = ${tid}
       AND (aircraft_sn IN ('N001XX','N002XX') OR task_number IN ('T-001','T-002'))`
    );

    // ── 4. team_hours for demo aircraft ───────────────────────────────────
    await del('team_hours',
      `DELETE FROM team_hours WHERE tenant_id = ${tid}
       AND aircraft_number IN ('N001XX','N002XX')`
    );

    // ── 5. aircraft_summary for demo aircraft ─────────────────────────────
    await del('aircraft_summary',
      `DELETE FROM aircraft_summary WHERE tenant_id = ${tid}
       AND aircraft_number IN ('N001XX','N002XX')`
    );

    // ── 6. wo_tracker rows for demo WO ────────────────────────────────────
    await del('wo_tracker',
      `DELETE FROM wo_tracker WHERE tenant_id = ${tid}
       AND work_order_number = 'WO-0001'`
    );

    // ── 7. work_orders ────────────────────────────────────────────────────
    await del('work_orders',
      `DELETE FROM work_orders WHERE tenant_id = ${tid}
       AND (work_order_number = 'WO-0001' OR description LIKE 'Demo %')`
    );

    // ── 8. tasks ──────────────────────────────────────────────────────────
    await del('tasks',
      `DELETE FROM tasks WHERE tenant_id = ${tid}
       AND (task_number IN ('T-001','T-002') OR description LIKE 'Demo %')`
    );

    // ── 9. aircraft ───────────────────────────────────────────────────────
    await del('aircraft',
      `DELETE FROM aircraft WHERE tenant_id = ${tid}
       AND (tail_number IN ('N001XX','N002XX') OR model LIKE 'Demo %')`
    );

    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    console.log(`[purge-demo-seed] Tenant ${tid} — deleted ${total} rows`, counts);
    res.json({ ok: true, total, deleted: counts });
  } catch (err) {
    console.error('[purge-demo-seed] Error:', err);
    res.status(500).json({ error: String(err) });
  }
}
