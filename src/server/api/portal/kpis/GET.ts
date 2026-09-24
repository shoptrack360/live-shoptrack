/**
 * GET /api/portal/kpis
 *
 * Returns live KPI values for the workspace metric strip:
 *   reworkHours  — sum of total_hours where rework = true (task_timesheets)
 *   openNcrs     — count of ncr_workflow where ncr_status = 'OPEN'
 *   productivity — sum of all total_hours (task_timesheets, completed entries)
 *   firstPassPct — QA approval 1st pass % from qa_task_approvals + receiving_inspection
 *   firstPassApproved — approved count (for tooltip)
 *   firstPassTotal    — total count (for tooltip)
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { taskTimesheets, ncrWorkflow, qaTaskApprovals, receivingInspection } from '../../../db/schema.js';
import { eq, sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // 1. Rework hours — sum of total_hours where rework = true
    const [reworkRow] = await db
      .select({ total: sql<number>`COALESCE(SUM(${taskTimesheets.totalHours}), 0)` })
      .from(taskTimesheets)
      .where(eq(taskTimesheets.tenantId, tenant.id));

    // 2. Open NCRs — count where ncr_status = 'OPEN'
    const [openNcrRow] = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(ncrWorkflow)
      .where(eq(ncrWorkflow.tenantId, tenant.id));

    // 3. Productivity — sum of all total_hours (completed entries only)
    const [productivityRow] = await db
      .select({ total: sql<number>`COALESCE(SUM(${taskTimesheets.totalHours}), 0)` })
      .from(taskTimesheets)
      .where(eq(taskTimesheets.tenantId, tenant.id));

    // 4. QA 1st Pass % — approved vs total across qa_task_approvals + receiving_inspection
    // (legacy tables without tenant_id — global counts)
    const [qaRow] = await db
      .select({
        approved: sql<number>`SUM(CASE WHEN UPPER(${qaTaskApprovals.status}) LIKE 'APPROVED%' THEN 1 ELSE 0 END)`,
        total:    sql<number>`COUNT(*)`,
      })
      .from(qaTaskApprovals);

    const [recRow] = await db
      .select({
        approved: sql<number>`SUM(CASE WHEN UPPER(${receivingInspection.status}) LIKE 'APPROVED%' THEN 1 ELSE 0 END)`,
        total:    sql<number>`COUNT(*)`,
      })
      .from(receivingInspection);

    const totalApproved = Number(qaRow.approved ?? 0) + Number(recRow.approved ?? 0);
    const totalAll      = Number(qaRow.total ?? 0)    + Number(recRow.total ?? 0);
    const firstPassPct  = totalAll > 0 ? Math.round((totalApproved / totalAll) * 1000) / 10 : null;

    res.json({
      reworkHours:      parseFloat(String(reworkRow.total ?? 0)).toFixed(1),
      openNcrs:         Number(openNcrRow.count ?? 0),
      productivity:     parseFloat(String(productivityRow.total ?? 0)).toFixed(1),
      firstPassPct:     firstPassPct,
      firstPassApproved: totalApproved,
      firstPassTotal:   totalAll,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load KPIs', message: String(err) });
  }
}
