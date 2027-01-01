/**
 * GET /api/portal/kpis
 *
 * Returns live KPI values for the workspace metric strip:
 *   reworkHours       — sum of total_hours where rework = true (task_timesheets)
 *   openNcrs          — count of ncr_workflow where ncr_status = 'OPEN'
 *   productivityPct   — (planned hours / actual hours) * 100, rounded to 1 decimal
 *   productivityActual  — total actual hours clocked (COMPLETE timesheets)
 *   productivityPlanned — total planned hours from task_planning (HH:MM:SS → decimal)
 *   firstPassPct      — QA approval 1st pass % from qa_task_approvals + receiving_inspection
 *   firstPassApproved — approved count (for tooltip)
 *   firstPassTotal    — total count (for tooltip)
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets, ncrWorkflow, qaTaskApprovals, receivingInspection, taskPlanning, recNcrForms } from '../../../db/schema.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // 1. Rework hours — sum of total_hours where rework = true AND status = COMPLETE
    const [reworkRow] = await db
      .select({ total: sql<number>`COALESCE(SUM(${taskTimesheets.totalHours}), 0)` })
      .from(taskTimesheets)
      .where(
        sql`${taskTimesheets.tenantId} = ${tenant.id}
          AND ${taskTimesheets.rework} = 1
          AND ${taskTimesheets.status} = 'COMPLETE'`
      );

    // 2. Open NCRs — count where ncr_status = 'OPEN'
    const [openNcrRow] = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(ncrWorkflow)
      .where(
        sql`${ncrWorkflow.tenantId} = ${tenant.id}
          AND UPPER(${ncrWorkflow.ncrStatus}) != 'CLOSED'`
      );

    const [openRecNcrRow] = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(recNcrForms)
      .where(
        sql`${recNcrForms.tenantId} = ${tenant.id}
          AND UPPER(${recNcrForms.ncrStatus}) = 'OPEN'`
      );

    // 3. Productivity — actual hours (COMPLETE timesheets) vs planned hours (task_planning)
    //    planned_hours is stored as HH:MM:SS varchar — convert via TIME_TO_SEC / 3600
    //    Exclude template rows (blank aircraftNumber) from planned total
    const [actualRow] = await db
      .select({ total: sql<number>`COALESCE(SUM(${taskTimesheets.totalHours}), 0)` })
      .from(taskTimesheets)
      .where(
        sql`${taskTimesheets.tenantId} = ${tenant.id} AND ${taskTimesheets.status} = 'COMPLETE'`
      );

    const [plannedRow] = await db
      .select({
        total: sql<number>`COALESCE(
          SUM(TIME_TO_SEC(
            CASE
              WHEN ${taskPlanning.plannedHours} REGEXP '^[0-9]+:[0-5][0-9]:[0-5][0-9]$'
              THEN ${taskPlanning.plannedHours}
              WHEN ${taskPlanning.plannedHours} REGEXP '^[0-9]+$'
              THEN CONCAT(${taskPlanning.plannedHours}, ':00:00')
              ELSE '0:00:00'
            END
          ) / 3600.0
        ), 0)`,
      })
      .from(taskPlanning)
      .where(
        sql`${taskPlanning.tenantId} = ${tenant.id}
          AND ${taskPlanning.aircraftNumber} != ''
          AND ${taskPlanning.plannedHours} != '0:00:00'
          AND ${taskPlanning.plannedHours} IS NOT NULL`
      );

    const actualHours  = parseFloat(String(actualRow.total  ?? 0));
    const plannedHours = parseFloat(String(plannedRow.total ?? 0));
    // Only compute productivity when at least 1 actual hour is clocked — prevents
    // astronomically large percentages when timesheets are sparse (e.g. 641 planned / 0.4 actual).
    const productivityPct = actualHours >= 1
      ? Math.round((plannedHours / actualHours) * 1000) / 10
      : null;

    // 4. QA 1st Pass % — approved vs total across qa_task_approvals + receiving_inspection
    //    Both queries are tenant-scoped to prevent cross-tenant data leakage.
    const [qaRow] = await db
      .select({
        approved: sql<number>`SUM(CASE WHEN UPPER(${qaTaskApprovals.status}) LIKE 'APPROVED%' THEN 1 ELSE 0 END)`,
        total:    sql<number>`COUNT(*)`,
      })
      .from(qaTaskApprovals)
      .where(sql`${qaTaskApprovals.tenantId} = ${tenant.id}`);

    const [recRow] = await db
      .select({
        approved: sql<number>`SUM(CASE WHEN UPPER(${receivingInspection.status}) LIKE 'APPROVED%' THEN 1 ELSE 0 END)`,
        total:    sql<number>`COUNT(*)`,
      })
      .from(receivingInspection)
      .where(sql`${receivingInspection.tenantId} = ${tenant.id}`);

    const totalApproved = Number(qaRow.approved ?? 0) + Number(recRow.approved ?? 0);
    const totalAll      = Number(qaRow.total ?? 0)    + Number(recRow.total ?? 0);
    const firstPassPct  = totalAll > 0 ? Math.round((totalApproved / totalAll) * 1000) / 10 : null;

    res.json({
      reworkHours:          parseFloat(String(reworkRow.total ?? 0)).toFixed(1),
      openNcrs:             Number(openNcrRow.count ?? 0) + Number(openRecNcrRow.count ?? 0),
      productivityPct,
      productivityActual:   parseFloat(actualHours.toFixed(1)),
      productivityPlanned:  parseFloat(plannedHours.toFixed(1)),
      firstPassPct,
      firstPassApproved:    totalApproved,
      firstPassTotal:       totalAll,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load KPIs', message: String(err) });
  }
}
