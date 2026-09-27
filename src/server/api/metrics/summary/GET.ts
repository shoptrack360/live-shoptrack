/**
 * GET /api/metrics/summary
 *
 * Returns up to 10 active aircraft S/Ns with:
 *   - productivityPerSn (from aircraft_summary)
 *   - ncrCount + NCR workflow step counts
 *   - promiseDeliveryDate
 *   - taskStatus counts (completed / in-progress / not-started) from task_planning
 *   - actualHours / plannedHours per S/N (summed from team_hours)
 *   - inventory bucket totals
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { aircraftSummary, taskPlanning, teamHours, tenants } from '../../../db/schema.js';
import { eq, sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { resolveRevForSN } from '../../../lib/resolve-rev.js';

/** Convert HH:MM:SS or H:MM:SS string → decimal hours */
function hmsToHours(hms: string | null | undefined): number {
  if (!hms) return 0;
  const parts = hms.split(':').map(Number);
  if (parts.length === 3) return parts[0] + parts[1] / 60 + parts[2] / 3600;
  if (parts.length === 2) return parts[0] + parts[1] / 60;
  return Number(hms) || 0;
}

/** Convert "90.00%" or "90.00" → number */
function pctToNumber(val: string | null | undefined): number {
  if (!val) return 0;
  return parseFloat(val.replace('%', '')) || 0;
}

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // 0. Tenant-level global planned productivity benchmark
    const tenantRows = await db
      .select({ plannedProductivity: tenants.plannedProductivity })
      .from(tenants)
      .where(eq(tenants.id, tenant.id));
    const globalBenchmark = tenantRows[0]?.plannedProductivity ?? 85;

    // 1. Aircraft summary rows — up to 10 most recent S/Ns
    const summaryRows = await db
      .select()
      .from(aircraftSummary)
      .where(eq(aircraftSummary.tenantId, tenant.id))
      .limit(10);

    if (summaryRows.length === 0) {
      return res.json({ aircraft: [] });
    }

    // Normalize helper — strips leading "S/N " (any case/spacing), re-adds canonical prefix
    const normSN = (raw: string) => `S/N ${raw.replace(/^S\/N\s+/i, '').trim()}`;

    const snList = summaryRows.map((r) => normSN(r.aircraftNumber));

    // 2. Task status counts per S/N from task_planning
    const taskRows = await db
      .select({
        aircraftNumber: taskPlanning.aircraftNumber,
        status: taskPlanning.status,
        count: sql<number>`COUNT(*)`,
      })
      .from(taskPlanning)
      .where(eq(taskPlanning.tenantId, tenant.id))
      .groupBy(taskPlanning.aircraftNumber, taskPlanning.status);

    // 3. Actual + planned hours per S/N from team_hours (sum across teams)
    const hoursRows = await db
      .select({
        aircraftNumber: teamHours.aircraftNumber,
        actualHours:   sql<string>`SUM(0)`,   // placeholder — we'll sum manually below
        plannedHours:  sql<string>`SUM(0)`,
      })
      .from(teamHours)
      .where(eq(teamHours.tenantId, tenant.id))
      .groupBy(teamHours.aircraftNumber);

    // Build team hours map manually (HH:MM:SS strings need decimal conversion)
    const allTeamRows = await db
      .select({
        aircraftNumber: teamHours.aircraftNumber,
        actualHours:   teamHours.actualHours,
        plannedHours:  teamHours.plannedHours,
      })
      .from(teamHours)
      .where(eq(teamHours.tenantId, tenant.id));

    // Rework hours + plannedProductivity come from task_planning
    const allTaskHoursRows = await db
      .select({
        aircraftNumber:      taskPlanning.aircraftNumber,
        reworkHours:         taskPlanning.reworkHours,
        plannedProductivity: taskPlanning.plannedProductivity,
      })
      .from(taskPlanning)
      .where(eq(taskPlanning.tenantId, tenant.id));

    // Aggregate hours per S/N
    const hoursMap: Record<string, { actual: number; planned: number; rework: number; plannedProdSum: number; plannedProdCount: number }> = {};
    for (const row of allTeamRows) {
      const sn = normSN(row.aircraftNumber);
      if (!hoursMap[sn]) hoursMap[sn] = { actual: 0, planned: 0, rework: 0, plannedProdSum: 0, plannedProdCount: 0 };
      hoursMap[sn].actual  += hmsToHours(row.actualHours);
      hoursMap[sn].planned += hmsToHours(row.plannedHours);
    }
    for (const row of allTaskHoursRows) {
      const sn = normSN(row.aircraftNumber);
      if (!hoursMap[sn]) hoursMap[sn] = { actual: 0, planned: 0, rework: 0, plannedProdSum: 0, plannedProdCount: 0 };
      hoursMap[sn].rework += hmsToHours(row.reworkHours);
      const pp = pctToNumber(row.plannedProductivity);
      if (pp > 0) {
        hoursMap[sn].plannedProdSum   += pp;
        hoursMap[sn].plannedProdCount += 1;
      }
    }

    // Aggregate task status per S/N
    type StatusMap = Record<string, { completed: number; inProgress: number; notStarted: number }>;
    const taskMap: StatusMap = {};
    for (const row of taskRows) {
      const sn = normSN(row.aircraftNumber);
      if (!taskMap[sn]) taskMap[sn] = { completed: 0, inProgress: 0, notStarted: 0 };
      const s = (row.status ?? '').toLowerCase();
      const cnt = Number(row.count ?? 0);
      if (s === 'completed')   taskMap[sn].completed   += cnt;
      else if (s === 'in progress') taskMap[sn].inProgress += cnt;
      else                     taskMap[sn].notStarted  += cnt;
    }

    // 4. Fetch only tasks that appear in task_planning for these S/Ns (scoped set)
    const taskPlanningTaskRows = await db
      .select({ aircraftNumber: taskPlanning.aircraftNumber, taskNumber: taskPlanning.taskNumber })
      .from(taskPlanning)
      .where(eq(taskPlanning.tenantId, tenant.id));

    // Build a map: normSN → Set<taskNumber> for tasks actually planned for that S/N
    const snTaskMap: Record<string, Set<string>> = {};
    for (const row of taskPlanningTaskRows) {
      const sn = normSN(row.aircraftNumber);
      if (!snTaskMap[sn]) snTaskMap[sn] = new Set();
      snTaskMap[sn].add(row.taskNumber);
    }

    // 5. Resolve rev levels per S/N × task (only for tasks in task_planning for that S/N)
    const taskRevLevelsMap: Record<string, Record<string, string>> = {};
    await Promise.all(
      snList.map(async (sn) => {
        const taskNumbers = Array.from(snTaskMap[sn] ?? []);
        if (taskNumbers.length === 0) {
          taskRevLevelsMap[sn] = {};
          return;
        }
        const revEntries = await Promise.all(
          taskNumbers.map(async (taskNumber) => {
            const rev = await resolveRevForSN(tenant.id, taskNumber, sn);
            return { taskNumber, revLevel: rev ?? '' };
          })
        );
        taskRevLevelsMap[sn] = Object.fromEntries(
          revEntries.filter(e => e.revLevel).map(e => [e.taskNumber, e.revLevel])
        );
      })
    );

    // Compose final response
    const aircraft = snList.map((sn) => {
      const summary = summaryRows.find((r) => normSN(r.aircraftNumber) === sn)!;
      const tasks   = taskMap[sn]   ?? { completed: 0, inProgress: 0, notStarted: 0 };
      const hours   = hoursMap[sn]  ?? { actual: 0, planned: 0, rework: 0, plannedProdSum: 0, plannedProdCount: 0 };
      const plannedProductivity = hours.plannedProdCount > 0
        ? parseFloat((hours.plannedProdSum / hours.plannedProdCount).toFixed(1))
        : globalBenchmark; // fall back to tenant-level global benchmark

      return {
        sn,
        productivity:       pctToNumber(summary.productivityPerSn),
        productivityLabel:  summary.productivityPerSn ?? '—',
        ncrCount:           summary.ncrCount,
        qaInspector:        summary.qaInspector,
        mfgEng:             summary.mfgEng,
        mrbEng:             summary.mrbEng,
        mfgEngPlan:         summary.mfgEngPlan,
        correctionBy:       summary.correctionBy,
        qaApproval:         summary.qaApproval,
        closedNcrs:         summary.closedNcrs,
        promiseDelivery:    summary.promiseDeliveryDate,
        // Inventory
        invInStock:         summary.invInStock,
        invTempUnavailable: summary.invTempUnavailable,
        invRepurchaseNeeded:summary.invRepurchaseNeeded,
        invStockRoom:       summary.invStockRoom,
        invMovedToShop:     summary.invMovedToShop,
        invQuarantine:      summary.invQuarantine,
        // Task status
        tasksCompleted:     tasks.completed,
        tasksInProgress:    tasks.inProgress,
        tasksNotStarted:    tasks.notStarted,
        // Hours
        actualHours:          parseFloat(hours.actual.toFixed(2)),
        plannedHours:         parseFloat(hours.planned.toFixed(2)),
        reworkHours:          parseFloat(hours.rework.toFixed(2)),
        plannedProductivity,
        // Per-task resolved rev levels for this S/N
        taskRevLevels:        taskRevLevelsMap[sn] ?? {},
      };
    });

    // Suppress unused hoursRows variable (we used allTeamRows instead)
    void hoursRows;

    res.json({ aircraft });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load metrics', message: String(err) });
  }
}
