/**
 * GET /api/metrics/summary
 *
 * Returns up to 10 active aircraft S/Ns with:
 *   - productivityPerSn (from task_planning)
 *   - ncrCount + NCR workflow step counts
 *   - promiseDeliveryDate
 *   - taskStatus counts (completed / in-progress / not-started) from task_planning
 *   - qaStatus counts per S/N (from task_planning.qa_status)
 *   - actualHours / reworkHours / nonReworkHours per S/N
 *   - productivityPerTask avg + target avg per S/N (from task_planning)
 *   - teamHours breakdown per S/N:
 *       actual  = Σ task_timesheets.totalHours (non-rework, COMPLETED) joined to task_planning for team
 *       rework  = Σ task_timesheets.totalHours (rework=1, COMPLETED) joined to task_planning for team
 *       planned = Σ task_planning.plannedHours grouped by team × S/N
 *   - all 8 inventory bucket totals including temp-unavailable + repurchase-needed
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { aircraft, taskPlanning, taskTimesheets, tenants, ncrWorkflow, inventoryTracker } from '../../../db/schema.js';
import { eq, sql, and, notLike } from 'drizzle-orm';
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

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    // Optional ?line= filter — restricts all data to aircraft in that product line
    const lineFilter = typeof req.query.line === 'string' && req.query.line.trim() ? req.query.line.trim() : null;

    // 0. Tenant-level global planned productivity benchmark
    const tenantRows = await db
      .select({ plannedProductivity: tenants.plannedProductivity })
      .from(tenants)
      .where(eq(tenants.id, tenant.id));
    const globalBenchmark = tenantRows[0]?.plannedProductivity ?? 85;

    // 1. Active aircraft from registry — source of truth for S/N list
    const summaryRows = await db
      .select({
        aircraftNumber:      aircraft.serialNumber,
        promiseDeliveryDate: aircraft.promiseDeliveryDate,
        deliveryDate:        aircraft.deliveryDate,
        productLine:         aircraft.productLine,
      })
      .from(aircraft)
      .where(and(
        eq(aircraft.tenantId, tenant.id),
        eq(aircraft.active, 1 as unknown as boolean),
        ...(lineFilter ? [eq(aircraft.productLine, lineFilter)] : []),
      ));

    if (summaryRows.length === 0) {
      return res.json({ aircraft: [] });
    }

    // Normalize helper — strips leading "S/N " (any case/spacing), re-adds canonical prefix
    // Guards against null/undefined aircraftNumber rows (e.g. from a bad backfill insert)
    const normSN = (raw: string | null | undefined) => {
      if (!raw) return '';
      return `S/N ${raw.replace(/^S\/N\s+/i, '').trim()}`;
    };

    // Filter out any summary rows with a null/blank aircraftNumber before building snList
    const snList = summaryRows
      .map((r) => normSN(r.aircraftNumber))
      .filter((sn) => sn !== '');

    // 1b. Live NCR counts per S/N from ncr_workflow (replaces stale aircraft_summary columns)
    //     Exclude RNCR- rows (receiving NCRs live in rec_ncr_forms)
    //     ncrCount = all non-superseded NCRs; closedNcrs = those with ncrStatus = 'CLOSED'
    //     Step counts: qaInspector=step1, mfgEng=step2, mrbEng=step3, mfgEngPlan=step4, correctionBy=step5, qaApproval=step6
    const ncrRows = await db
      .select({
        aircraftSN:  ncrWorkflow.aircraftSN,
        ncrStatus:   ncrWorkflow.ncrStatus,
        currentStep: ncrWorkflow.currentStep,
        step1:       ncrWorkflow.step1SignedBy,
        step2:       ncrWorkflow.step2SignedBy,
        step3:       ncrWorkflow.step3SignedBy,
        step4:       ncrWorkflow.step4SignedBy,
        step5:       ncrWorkflow.step5SignedBy,
        step6:       ncrWorkflow.step6SignedBy,
      })
      .from(ncrWorkflow)
      .where(and(
        eq(ncrWorkflow.tenantId, tenant.id),
        notLike(ncrWorkflow.ncrNumber, 'RNCR-%'),
        notLike(ncrWorkflow.ncrStatus, 'SUPERSEDED'),
      ));

    type NcrAgg = { ncrCount: number; closedNcrs: number; qaInspector: number; mfgEng: number; mrbEng: number; mfgEngPlan: number; correctionBy: number; qaApproval: number };
    const ncrMap: Record<string, NcrAgg> = {};
    for (const r of ncrRows) {
      const sn = normSN(r.aircraftSN);
      // eslint-disable-next-line security/detect-object-injection
      if (!ncrMap[sn]) ncrMap[sn] = { ncrCount: 0, closedNcrs: 0, qaInspector: 0, mfgEng: 0, mrbEng: 0, mfgEngPlan: 0, correctionBy: 0, qaApproval: 0 };
      const status = (r.ncrStatus ?? '').toUpperCase();
      // eslint-disable-next-line security/detect-object-injection
      if (status !== 'CLOSED') { ncrMap[sn].ncrCount += 1; }
      if (status === 'CLOSED') {
        // Closed NCRs: count toward closedNcrs only — not toward any pending step
        // eslint-disable-next-line security/detect-object-injection
        ncrMap[sn].closedNcrs += 1;
      } else {
        // Step counts: count NCRs CURRENTLY AT each step (first unsigned step in sequence)
        // An NCR is "at" step N when all prior steps are signed and step N is not yet signed
        // eslint-disable-next-line security/detect-object-injection
        if      (!r.step1)                                                              ncrMap[sn].qaInspector += 1;
        // eslint-disable-next-line security/detect-object-injection
        else if ( r.step1 && !r.step2)                                                  ncrMap[sn].mfgEng      += 1;
        // eslint-disable-next-line security/detect-object-injection
        else if ( r.step1 &&  r.step2 && !r.step3)                                     ncrMap[sn].mrbEng      += 1;
        // eslint-disable-next-line security/detect-object-injection
        else if ( r.step1 &&  r.step2 &&  r.step3 && !r.step4)                         ncrMap[sn].mfgEngPlan  += 1;
        // eslint-disable-next-line security/detect-object-injection
        else if ( r.step1 &&  r.step2 &&  r.step3 &&  r.step4 && !r.step5)             ncrMap[sn].correctionBy+= 1;
        // eslint-disable-next-line security/detect-object-injection
        else if ( r.step1 &&  r.step2 &&  r.step3 &&  r.step4 &&  r.step5 && !r.step6) ncrMap[sn].qaApproval  += 1;
      }
    }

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

    // 2b. QA Status counts per S/N from task_planning.qa_status
    const qaStatusRows = await db
      .select({
        aircraftNumber: taskPlanning.aircraftNumber,
        qaStatus:       taskPlanning.qaStatus,
        count:          sql<number>`COUNT(*)`,
      })
      .from(taskPlanning)
      .where(eq(taskPlanning.tenantId, tenant.id))
      .groupBy(taskPlanning.aircraftNumber, taskPlanning.qaStatus);

    // 2c. Per-task productivity, target, nonReworkHours per S/N
    const taskDetailRows = await db
      .select({
        aircraftNumber:  taskPlanning.aircraftNumber,
        productivity:    taskPlanning.productivity,
        target:          taskPlanning.target,
        nonReworkHours:  taskPlanning.nonReworkHours,
      })
      .from(taskPlanning)
      .where(eq(taskPlanning.tenantId, tenant.id));

    // 2d. Team hours per S/N — all three buckets derived from task-level data:
    //   - plannedHours: Σ task_planning.plannedHours grouped by team × S/N (bulk-imported or planner-edited)
    //   - actualHours:  Σ task_timesheets.totalHours (non-rework) joined to task_planning for team assignment
    //   - reworkHours:  Σ task_timesheets.totalHours where rework=1, same join
    //   The team_hours table is no longer used for actuals — task_timesheets is the single source of truth.

    // Planned hours per team × S/N — summed from task_planning task rows
    const teamPlannedRows = await db
      .select({
        aircraftNumber: taskPlanning.aircraftNumber,
        team:           taskPlanning.team,
        plannedHours:   taskPlanning.plannedHours,
      })
      .from(taskPlanning)
      .where(eq(taskPlanning.tenantId, tenant.id));

    // Actual + rework hours per team × S/N — from task_timesheets joined to task_planning for team
    const teamTimesheetRows = await db
      .select({
        aircraftNumber: taskTimesheets.aircraftNumber,
        taskNumber:     taskTimesheets.taskNumber,
        totalHours:     taskTimesheets.totalHours,
        rework:         taskTimesheets.rework,
        team:           taskPlanning.team,
      })
      .from(taskTimesheets)
      .innerJoin(
        taskPlanning,
        and(
          eq(taskTimesheets.tenantId,     taskPlanning.tenantId),
          eq(taskTimesheets.aircraftNumber, taskPlanning.aircraftNumber),
          eq(taskTimesheets.taskNumber,   taskPlanning.taskNumber),
        )
      )
      .where(
        and(
          eq(taskTimesheets.tenantId, tenant.id),
          sql`${taskTimesheets.status} = 'COMPLETE'`,
        )
      );

    // 3. Actual + rework hours per S/N — summed directly from task_timesheets (live tracker).
    //    totalHours is a decimal; rework flag splits the two buckets.
    //    plannedProductivity still comes from task_planning.
    const allTimesheetRows = await db
      .select({
        aircraftNumber: taskTimesheets.aircraftNumber,
        totalHours:     taskTimesheets.totalHours,
        rework:         taskTimesheets.rework,
      })
      .from(taskTimesheets)
      .where(eq(taskTimesheets.tenantId, tenant.id));

    // plannedProductivity + plannedHours come from task_planning (per-task baselines)
    const allTaskHoursRows = await db
      .select({
        aircraftNumber:      taskPlanning.aircraftNumber,
        plannedHours:        taskPlanning.plannedHours,
        plannedProductivity: taskPlanning.plannedProductivity,
      })
      .from(taskPlanning)
      .where(eq(taskPlanning.tenantId, tenant.id));

    // Aggregate hours per S/N from timesheets
    const hoursMap: Record<string, { actual: number; planned: number; rework: number; plannedProdSum: number; plannedProdCount: number }> = {};
    for (const row of allTimesheetRows) {
      const sn = normSN(row.aircraftNumber);
      // eslint-disable-next-line security/detect-object-injection
      if (!hoursMap[sn]) hoursMap[sn] = { actual: 0, planned: 0, rework: 0, plannedProdSum: 0, plannedProdCount: 0 };
      const hrs = parseFloat(row.totalHours ?? '0') || 0;
      if (row.rework) {
        // eslint-disable-next-line security/detect-object-injection
        hoursMap[sn].rework += hrs;
      } else {
        // eslint-disable-next-line security/detect-object-injection
        hoursMap[sn].actual += hrs;
      }
    }
    for (const row of allTaskHoursRows) {
      const sn = normSN(row.aircraftNumber);
      // eslint-disable-next-line security/detect-object-injection
      if (!hoursMap[sn]) hoursMap[sn] = { actual: 0, planned: 0, rework: 0, plannedProdSum: 0, plannedProdCount: 0 };
      // eslint-disable-next-line security/detect-object-injection
      hoursMap[sn].planned += hmsToHours(row.plannedHours);
      const pp = pctToNumber(row.plannedProductivity);
      if (pp > 0) {
        // eslint-disable-next-line security/detect-object-injection
        hoursMap[sn].plannedProdSum   += pp;
        // eslint-disable-next-line security/detect-object-injection
        hoursMap[sn].plannedProdCount += 1;
      }
    }

    // Aggregate task status per S/N
    type StatusMap = Record<string, { completed: number; inProgress: number; notStarted: number }>;
    const taskMap: StatusMap = {};
    for (const row of taskRows) {
      const sn = normSN(row.aircraftNumber);
      // eslint-disable-next-line security/detect-object-injection
      if (!taskMap[sn]) taskMap[sn] = { completed: 0, inProgress: 0, notStarted: 0 };
      const s = (row.status ?? '').toLowerCase();
      const cnt = Number(row.count ?? 0);
      // eslint-disable-next-line security/detect-object-injection
      if (s === 'completed')        taskMap[sn].completed   += cnt;
      // eslint-disable-next-line security/detect-object-injection
      else if (s === 'in progress') taskMap[sn].inProgress  += cnt;
      // eslint-disable-next-line security/detect-object-injection
      else                          taskMap[sn].notStarted  += cnt;
    }

    // Aggregate QA status counts per S/N
    const qaStatusMap: Record<string, Record<string, number>> = {};
    for (const row of qaStatusRows) {
      const sn = normSN(row.aircraftNumber);
      // eslint-disable-next-line security/detect-object-injection
      if (!qaStatusMap[sn]) qaStatusMap[sn] = {};
      const qs = row.qaStatus ?? 'Unknown';
      // eslint-disable-next-line security/detect-object-injection
      qaStatusMap[sn][qs] = (qaStatusMap[sn][qs] ?? 0) + Number(row.count ?? 0);
    }

    // Aggregate per-task productivity avg, target avg, and nonReworkHours sum per S/N
    type TaskDetailAgg = {
      prodSum: number; prodCount: number;
      targetSum: number; targetCount: number;
      nonReworkHoursSum: number;
    };
    const taskDetailMap: Record<string, TaskDetailAgg> = {};
    for (const row of taskDetailRows) {
      const sn = normSN(row.aircraftNumber);
      // eslint-disable-next-line security/detect-object-injection
      if (!taskDetailMap[sn]) taskDetailMap[sn] = { prodSum: 0, prodCount: 0, targetSum: 0, targetCount: 0, nonReworkHoursSum: 0 };
      const prod = pctToNumber(row.productivity);
      const tgt  = pctToNumber(row.target);
      // eslint-disable-next-line security/detect-object-injection
      if (prod > 0) { taskDetailMap[sn].prodSum += prod; taskDetailMap[sn].prodCount += 1; }
      // eslint-disable-next-line security/detect-object-injection
      if (tgt  > 0) { taskDetailMap[sn].targetSum += tgt; taskDetailMap[sn].targetCount += 1; }
      // eslint-disable-next-line security/detect-object-injection
      taskDetailMap[sn].nonReworkHoursSum += hmsToHours(row.nonReworkHours);
    }

    // Build planned hours map: sn → team → Σ task_planning.plannedHours
    const teamPlannedMap: Record<string, Record<string, number>> = {};
    for (const row of teamPlannedRows) {
      if (!row.team) continue;
      const sn = normSN(row.aircraftNumber);
      // eslint-disable-next-line security/detect-object-injection
      if (!teamPlannedMap[sn]) teamPlannedMap[sn] = {};
      // eslint-disable-next-line security/detect-object-injection
      teamPlannedMap[sn][row.team] = (teamPlannedMap[sn][row.team] ?? 0) + hmsToHours(row.plannedHours);
    }

    // Build actual + rework hours map: sn → team → { actual, rework }
    // Source: task_timesheets (completed rows) joined to task_planning for team assignment
    const teamActualMap: Record<string, Record<string, { actual: number; rework: number }>> = {};
    for (const row of teamTimesheetRows) {
      if (!row.team) continue;
      const sn = normSN(row.aircraftNumber);
      // eslint-disable-next-line security/detect-object-injection
      if (!teamActualMap[sn]) teamActualMap[sn] = {};
      // eslint-disable-next-line security/detect-object-injection
      if (!teamActualMap[sn][row.team]) teamActualMap[sn][row.team] = { actual: 0, rework: 0 };
      const hrs = parseFloat(row.totalHours ?? '0') || 0;
      if (row.rework) {
        // eslint-disable-next-line security/detect-object-injection
        teamActualMap[sn][row.team].rework += hrs;
      } else {
        // eslint-disable-next-line security/detect-object-injection
        teamActualMap[sn][row.team].actual += hrs;
      }
    }

    // Merge into teamHoursMap — union of all teams seen in either source
    const teamHoursMap: Record<string, Array<{ team: string; actual: number; rework: number; planned: number }>> = {};
    const allSnTeamKeys = new Set([
      // eslint-disable-next-line security/detect-object-injection
      ...Object.keys(teamPlannedMap).flatMap(sn => Object.keys(teamPlannedMap[sn]).map(t => `${sn}||${t}`)),
      // eslint-disable-next-line security/detect-object-injection
      ...Object.keys(teamActualMap).flatMap(sn => Object.keys(teamActualMap[sn]).map(t => `${sn}||${t}`)),
    ]);
    for (const key of allSnTeamKeys) {
      const [sn, team] = key.split('||');
      // eslint-disable-next-line security/detect-object-injection
      if (!teamHoursMap[sn]) teamHoursMap[sn] = [];
      // eslint-disable-next-line security/detect-object-injection
      teamHoursMap[sn].push({
        team,
        // eslint-disable-next-line security/detect-object-injection
        actual:  parseFloat(((teamActualMap[sn]?.[team]?.actual) ?? 0).toFixed(2)),
        // eslint-disable-next-line security/detect-object-injection
        rework:  parseFloat(((teamActualMap[sn]?.[team]?.rework) ?? 0).toFixed(2)),
        // eslint-disable-next-line security/detect-object-injection
        planned: parseFloat((teamPlannedMap[sn]?.[team] ?? 0).toFixed(2)),
      });
    }
    // Sort each S/N's team list alphabetically for consistent rendering
    for (const sn of Object.keys(teamHoursMap)) {
      // eslint-disable-next-line security/detect-object-injection
      teamHoursMap[sn].sort((a, b) => a.team.localeCompare(b.team));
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
      // eslint-disable-next-line security/detect-object-injection
      if (!snTaskMap[sn]) snTaskMap[sn] = new Set();
      // eslint-disable-next-line security/detect-object-injection
      snTaskMap[sn].add(row.taskNumber);
    }

    // 5. Resolve rev levels per S/N × task (only for tasks in task_planning for that S/N)
    const taskRevLevelsMap: Record<string, Record<string, string>> = {};
    await Promise.all(
      snList.map(async (sn) => {
        // eslint-disable-next-line security/detect-object-injection
        const taskNumbers = Array.from(snTaskMap[sn] ?? []);
        if (taskNumbers.length === 0) {
          // eslint-disable-next-line security/detect-object-injection
          taskRevLevelsMap[sn] = {};
          return;
        }
        const revEntries = await Promise.all(
          taskNumbers.map(async (taskNumber) => {
            const rev = await resolveRevForSN(tenant.id, taskNumber, sn);
            return { taskNumber, revLevel: rev ?? '' };
          })
        );
        // eslint-disable-next-line security/detect-object-injection
        taskRevLevelsMap[sn] = Object.fromEntries(
          revEntries.filter(e => e.revLevel).map(e => [e.taskNumber, e.revLevel])
        );
      })
    );

    // 5. Inventory buckets per S/N — from inventory_tracker (live module data)
    //    Each row is one kit/item assigned to an aircraft S/N.
    //    Qty columns: qtyStockRoom, qtyShop, qtyStaging, qtyQuarantine
    //    Status strings: 'In stock' | 'Temporarily Unavailable' | 'Re-purchase Needed'
    //    inventory_tracker.aircraftNumber stores bare S/N (e.g. "QF-2001"), not "S/N QF-2001"
    const invRows = await db
      .select({
        aircraftNumber:  inventoryTracker.aircraftNumber,
        status:          inventoryTracker.status,
        qtyStockRoom:    inventoryTracker.qtyStockRoom,
        qtyShop:         inventoryTracker.qtyShop,
        qtyStaging:      inventoryTracker.qtyStaging,
        qtyQuarantine:   inventoryTracker.qtyQuarantine,
      })
      .from(inventoryTracker);
    // Filter to only S/Ns in our active list (bare S/N format)
    const bareSnSet = new Set(snList.map(sn => sn.replace('S/N ', '').trim()));

    type InvAgg = {
      invInStock: number; invTempUnavailable: number; invRepurchaseNeeded: number;
      invStockRoom: number; invShop: number; invStaging: number;
      invMovedToShop: number; invQuarantine: number;
    };
    const invMap: Record<string, InvAgg> = {};
    for (const r of invRows) {
      const bareSn = (r.aircraftNumber ?? '').trim();
      if (!bareSnSet.has(bareSn)) continue;
      const sn = normSN(bareSn);
      // eslint-disable-next-line security/detect-object-injection
      if (!invMap[sn]) invMap[sn] = {
        invInStock: 0, invTempUnavailable: 0, invRepurchaseNeeded: 0,
        invStockRoom: 0, invShop: 0, invStaging: 0,
        invMovedToShop: 0, invQuarantine: 0,
      };
      const status = (r.status ?? '').toLowerCase();
      // eslint-disable-next-line security/detect-object-injection
      if (status === 'in stock')                     invMap[sn].invInStock          += 1;
      // eslint-disable-next-line security/detect-object-injection
      else if (status === 'temporarily unavailable') invMap[sn].invTempUnavailable  += 1;
      // eslint-disable-next-line security/detect-object-injection
      else if (status === 're-purchase needed')      invMap[sn].invRepurchaseNeeded += 1;
      // eslint-disable-next-line security/detect-object-injection
      invMap[sn].invStockRoom   += r.qtyStockRoom  ?? 0;
      // eslint-disable-next-line security/detect-object-injection
      invMap[sn].invShop        += r.qtyShop       ?? 0;
      // eslint-disable-next-line security/detect-object-injection
      invMap[sn].invStaging     += r.qtyStaging    ?? 0;
      // eslint-disable-next-line security/detect-object-injection
      invMap[sn].invMovedToShop += r.qtyShop       ?? 0; // items physically moved to shop
      // eslint-disable-next-line security/detect-object-injection
      invMap[sn].invQuarantine  += r.qtyQuarantine ?? 0;
    }

    // Compose final response
    const aircraftList = snList.map((sn) => {
      const summary = summaryRows.find((r) => normSN(r.aircraftNumber) === sn)!;
      // eslint-disable-next-line security/detect-object-injection
      const tasks   = taskMap[sn]   ?? { completed: 0, inProgress: 0, notStarted: 0 };
      // eslint-disable-next-line security/detect-object-injection
      const hours   = hoursMap[sn]  ?? { actual: 0, planned: 0, rework: 0, plannedProdSum: 0, plannedProdCount: 0 };
      // eslint-disable-next-line security/detect-object-injection
      const td      = taskDetailMap[sn];
      const plannedProductivity = hours.plannedProdCount > 0
        ? parseFloat((hours.plannedProdSum / hours.plannedProdCount).toFixed(1))
        : globalBenchmark;

      const avgTaskProductivity = td && td.prodCount > 0
        ? parseFloat((td.prodSum / td.prodCount).toFixed(1)) : null;
      const avgTarget = td && td.targetCount > 0
        ? parseFloat((td.targetSum / td.targetCount).toFixed(1)) : null;
      const nonReworkHours = td
        ? parseFloat(td.nonReworkHoursSum.toFixed(2))
        : parseFloat((hours.actual - hours.rework).toFixed(2));

      return {
        sn,
        productivity:        0,
        productivityLabel:   '—',
        // NCR counts — live from ncr_workflow (not stale aircraft_summary columns)
        // eslint-disable-next-line security/detect-object-injection
        ncrCount:            ncrMap[sn]?.ncrCount    ?? 0,
        // eslint-disable-next-line security/detect-object-injection
        qaInspector:         ncrMap[sn]?.qaInspector ?? 0,
        // eslint-disable-next-line security/detect-object-injection
        mfgEng:              ncrMap[sn]?.mfgEng      ?? 0,
        // eslint-disable-next-line security/detect-object-injection
        mrbEng:              ncrMap[sn]?.mrbEng      ?? 0,
        // eslint-disable-next-line security/detect-object-injection
        mfgEngPlan:          ncrMap[sn]?.mfgEngPlan  ?? 0,
        // eslint-disable-next-line security/detect-object-injection
        correctionBy:        ncrMap[sn]?.correctionBy?? 0,
        // eslint-disable-next-line security/detect-object-injection
        qaApproval:          ncrMap[sn]?.qaApproval  ?? 0,
        // eslint-disable-next-line security/detect-object-injection
        closedNcrs:          ncrMap[sn]?.closedNcrs  ?? 0,
        promiseDelivery:     summary.promiseDeliveryDate,
        // Inventory — all 8 buckets sourced from inventory_tracker (live module data)
        // eslint-disable-next-line security/detect-object-injection
        invInStock:          invMap[sn]?.invInStock          ?? 0,
        // eslint-disable-next-line security/detect-object-injection
        invTempUnavailable:  invMap[sn]?.invTempUnavailable  ?? 0,
        // eslint-disable-next-line security/detect-object-injection
        invRepurchaseNeeded: invMap[sn]?.invRepurchaseNeeded ?? 0,
        // eslint-disable-next-line security/detect-object-injection
        invStockRoom:        invMap[sn]?.invStockRoom        ?? 0,
        // eslint-disable-next-line security/detect-object-injection
        invShop:             invMap[sn]?.invShop             ?? 0,
        // eslint-disable-next-line security/detect-object-injection
        invStaging:          invMap[sn]?.invStaging          ?? 0,
        // eslint-disable-next-line security/detect-object-injection
        invMovedToShop:      invMap[sn]?.invMovedToShop      ?? 0,
        // eslint-disable-next-line security/detect-object-injection
        invQuarantine:       invMap[sn]?.invQuarantine       ?? 0,
        // Task status
        tasksCompleted:      tasks.completed,
        tasksInProgress:     tasks.inProgress,
        tasksNotStarted:     tasks.notStarted,
        // QA status breakdown (per task_planning.qa_status) — keyed by status string
        // eslint-disable-next-line security/detect-object-injection
        qaStatusBreakdown:   qaStatusMap[sn] ?? {},
        // Hours
        actualHours:         parseFloat(hours.actual.toFixed(2)),
        plannedHours:        parseFloat(hours.planned.toFixed(2)),
        reworkHours:         parseFloat(hours.rework.toFixed(2)),
        nonReworkHours,
        plannedProductivity,
        // Per-task productivity vs. target averages for this S/N
        avgTaskProductivity,
        avgTarget,
        // Team hours breakdown for this S/N
        // actual + rework = Σ task_timesheets (COMPLETED) joined to task_planning for team assignment
        // planned = Σ task_planning.plannedHours per team
        // eslint-disable-next-line security/detect-object-injection
        teamHours:           teamHoursMap[sn] ?? [],
        // Per-task resolved rev levels for this S/N
        // eslint-disable-next-line security/detect-object-injection
        taskRevLevels:       taskRevLevelsMap[sn] ?? {},
      };
    });

    res.json({ aircraft: aircraftList });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load metrics', message: String(err) });
  }
}
