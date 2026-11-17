/**
 * GET /api/portal/kpis/history?months=12
 *
 * Returns monthly aggregated history for the Monthly History tab in /kpis-dash.
 * Queries four tables and groups results by YYYY-MM month buckets.
 *
 * Response shape:
 *   {
 *     months: string[],          // ["2026-01", "2026-02", ...]
 *     laborHours: { month, actualHours, reworkHours }[],
 *     ncrActivity: { month, opened, closed }[],
 *     workforce:   { month, newHires, separations }[],
 *     safety:      { month, recordables, nearMisses, lostTime, firstAid }[],
 *   }
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { taskTimesheets, ncrWorkflow, workforceEvents, safetyEvents } from '../../../../db/schema.js';
import { and, eq, gte, notLike, sql } from 'drizzle-orm';
import { getTenant } from '../../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const monthsBack = Math.min(Math.max(parseInt(String(req.query.months ?? '12'), 10) || 12, 3), 24);

    // Build the cutoff date — first day of the month N months ago
    const now = new Date();
    const cutoff = new Date(now.getFullYear(), now.getMonth() - (monthsBack - 1), 1);

    // ── 1. Labor hours from task_timesheets ────────────────────────────────────
    // Group COMPLETE rows by calendar month of dateTimeIn
    const laborRows = await db
      .select({
        month:       sql<string>`DATE_FORMAT(date_time_in, '%Y-%m')`,
        actualHours: sql<number>`ROUND(COALESCE(SUM(total_hours), 0), 1)`,
        reworkHours: sql<number>`ROUND(COALESCE(SUM(CASE WHEN rework = 1 THEN total_hours ELSE 0 END), 0), 1)`,
      })
      .from(taskTimesheets)
      .where(
        and(
          eq(taskTimesheets.tenantId, tenant.id),
          eq(taskTimesheets.status, 'COMPLETE'),
          gte(taskTimesheets.dateTimeIn, cutoff),
        )
      )
      .groupBy(sql`DATE_FORMAT(date_time_in, '%Y-%m')`)
      .orderBy(sql`DATE_FORMAT(date_time_in, '%Y-%m') ASC`);

    // ── 2. NCR activity from ncr_workflow ─────────────────────────────────────
    // "opened" = NCRs created that month (excluding RNCR- receiving NCRs and superseded)
    // "closed" = NCRs with ncrStatus = 'CLOSED' whose step6 was signed that month
    const ncrRows = await db
      .select({
        month:  sql<string>`DATE_FORMAT(created_at, '%Y-%m')`,
        opened: sql<number>`COUNT(*)`,
        closed: sql<number>`COALESCE(SUM(CASE WHEN UPPER(ncr_status) = 'CLOSED' THEN 1 ELSE 0 END), 0)`,
      })
      .from(ncrWorkflow)
      .where(
        and(
          eq(ncrWorkflow.tenantId, tenant.id),
          gte(ncrWorkflow.createdAt, cutoff),
          notLike(ncrWorkflow.ncrNumber, 'RNCR-%'),
          notLike(ncrWorkflow.ncrStatus, 'SUPERSEDED'),
        )
      )
      .groupBy(sql`DATE_FORMAT(created_at, '%Y-%m')`)
      .orderBy(sql`DATE_FORMAT(created_at, '%Y-%m') ASC`);

    // ── 3. Workforce events ────────────────────────────────────────────────────
    const wfRows = await db
      .select({
        month:       sql<string>`SUBSTR(event_date, 1, 7)`,
        newHires:    sql<number>`COALESCE(SUM(CASE WHEN event_type = 'new_hire' THEN 1 ELSE 0 END), 0)`,
        separations: sql<number>`COALESCE(SUM(CASE WHEN event_type IN ('voluntary','involuntary','retirement') THEN 1 ELSE 0 END), 0)`,
      })
      .from(workforceEvents)
      .where(
        and(
          eq(workforceEvents.tenantId, tenant.id),
          gte(workforceEvents.eventDate, cutoff.toISOString().slice(0, 10)),
        )
      )
      .groupBy(sql`SUBSTR(event_date, 1, 7)`)
      .orderBy(sql`SUBSTR(event_date, 1, 7) ASC`);

    // ── 4. Safety events ───────────────────────────────────────────────────────
    const safetyRows = await db
      .select({
        month:       sql<string>`SUBSTR(event_date, 1, 7)`,
        recordables: sql<number>`COALESCE(SUM(CASE WHEN event_type = 'recordable' THEN 1 ELSE 0 END), 0)`,
        nearMisses:  sql<number>`COALESCE(SUM(CASE WHEN event_type = 'near_miss' THEN 1 ELSE 0 END), 0)`,
        lostTime:    sql<number>`COALESCE(SUM(CASE WHEN event_type = 'lost_time' THEN 1 ELSE 0 END), 0)`,
        firstAid:    sql<number>`COALESCE(SUM(CASE WHEN event_type = 'first_aid' THEN 1 ELSE 0 END), 0)`,
      })
      .from(safetyEvents)
      .where(
        and(
          eq(safetyEvents.tenantId, tenant.id),
          gte(safetyEvents.eventDate, cutoff.toISOString().slice(0, 10)),
        )
      )
      .groupBy(sql`SUBSTR(event_date, 1, 7)`)
      .orderBy(sql`SUBSTR(event_date, 1, 7) ASC`);

    // ── Build full month spine so every month appears even with zero data ──────
    const months: string[] = [];
    for (let i = monthsBack - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }

    const laborMap   = new Map(laborRows.map((r) => [r.month, r]));
    const ncrMap     = new Map(ncrRows.map((r) => [r.month, r]));
    const wfMap      = new Map(wfRows.map((r) => [r.month, r]));
    const safetyMap  = new Map(safetyRows.map((r) => [r.month, r]));

    res.json({
      months,
      laborHours: months.map((m) => ({
        month:       m,
        actualHours: Number(laborMap.get(m)?.actualHours ?? 0),
        reworkHours: Number(laborMap.get(m)?.reworkHours ?? 0),
      })),
      ncrActivity: months.map((m) => ({
        month:  m,
        opened: Number(ncrMap.get(m)?.opened ?? 0),
        closed: Number(ncrMap.get(m)?.closed ?? 0),
      })),
      workforce: months.map((m) => ({
        month:       m,
        newHires:    Number(wfMap.get(m)?.newHires ?? 0),
        separations: Number(wfMap.get(m)?.separations ?? 0),
      })),
      safety: months.map((m) => ({
        month:       m,
        recordables: Number(safetyMap.get(m)?.recordables ?? 0),
        nearMisses:  Number(safetyMap.get(m)?.nearMisses ?? 0),
        lostTime:    Number(safetyMap.get(m)?.lostTime ?? 0),
        firstAid:    Number(safetyMap.get(m)?.firstAid ?? 0),
      })),
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load history data', message: String(err) });
  }
}
