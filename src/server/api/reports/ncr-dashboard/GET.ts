import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { ncrWorkflow, aircraft, recNcrForms } from '../../../db/schema.js';
import { desc, and, eq, sql, SQL } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { getPeriodRange } from '../../../lib/periodRange.js';

const STEP_LABELS: Record<number, string> = {
  1: 'Step 1 — Description',
  2: 'Step 2 — Mfg Eng',
  3: 'Step 3 — MRB Eng',
  4: 'Step 4 — Mfg Plan',
  5: 'Step 5 — Correction',
  6: 'Step 6 — QA Appr',
};

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { sn, period, dateFrom, dateTo } = req.query as Record<string, string | undefined>;
    const periodRange = period ? getPeriodRange(period) : null;
    const resolvedFrom = periodRange ? periodRange.from.toISOString() : dateFrom;
    const resolvedTo   = periodRange ? periodRange.to.toISOString()   : dateTo;
    const snList: string[] = sn ? sn.split(',').map((v) => v.trim()).filter(Boolean) : [];

    // ── Base conditions (no S/N filter) — used for uniqueSns ─────────────────
    const baseConditions: SQL[] = [
      eq(ncrWorkflow.tenantId, tenant.id) as SQL,
      eq(ncrWorkflow.source, 'shop') as SQL,
    ];

    // ── Filtered conditions (includes S/N + date) — used for data rows ────────
    const conditions: SQL[] = [...baseConditions];

    if (snList.length) {
      // Normalize input: strip "S/N " prefix so user can type either format
      const normalizedSns = snList.map((s) => s.replace(/^S\/N\s+/i, '').trim());
      const snPh = sql.join(normalizedSns.map((s) => sql`${s}`), sql`, `);
      // Strip prefix from stored value for comparison
      conditions.push(sql`TRIM(REPLACE(REPLACE(${ncrWorkflow.aircraftSN}, 'S/N ', ''), 'S/N', '')) IN (${snPh})` as unknown as SQL);
    }
    if (resolvedFrom) {
      conditions.push(sql`${ncrWorkflow.createdAt} >= ${resolvedFrom}` as unknown as SQL);
    }
    if (resolvedTo) {
      conditions.push(sql`${ncrWorkflow.createdAt} <= ${resolvedTo}` as unknown as SQL);
    }

    // ── Fetch only S/Ns that have NCRs in ncr_workflow ─────────────────────
    // Normalize stored values (strip "S/N " prefix) and join to aircraft registry
    // so the dropdown only shows aircraft that actually have NCR records.
    const registrySnRows = await db
      .select({ serialNumber: aircraft.serialNumber })
      .from(aircraft)
      .where(
        and(
          eq(aircraft.tenantId, tenant.id),
          sql`EXISTS (
            SELECT 1 FROM ncr_workflow nw
            WHERE nw.tenant_id = ${tenant.id}
              AND nw.source = 'shop'
              AND TRIM(REPLACE(REPLACE(nw.aircraft_sn, 'S/N ', ''), 'S/N', '')) = ${aircraft.serialNumber}
          )`
        )
      );

    const uniqueSns = [...new Set(
      registrySnRows.map((r) => (r.serialNumber ?? '').trim()).filter(Boolean)
    )].sort();

    // ── Fetch filtered data rows ───────────────────────────────────────────────
    const rows = await db
      .select({
        id:                   ncrWorkflow.id,
        aircraftSN:           ncrWorkflow.aircraftSN,
        ncrNumber:            ncrWorkflow.ncrNumber,
        taskNumber:           ncrWorkflow.taskNumber,
        workOrder:            ncrWorkflow.workOrder,
        ncType:               ncrWorkflow.ncType,
        severity:             ncrWorkflow.severity,
        disposition:          ncrWorkflow.disposition,
        dispositionNotes:     ncrWorkflow.dispositionNotes,
        ncDescription:        ncrWorkflow.ncDescription,
        correctiveAction:     ncrWorkflow.correctiveAction,
        ncrStatus:            ncrWorkflow.ncrStatus,
        currentStep:          ncrWorkflow.currentStep,
        initiatedBy:          ncrWorkflow.initiatedBy,
        supersedes:           ncrWorkflow.supersedes,
        supersededBy:         ncrWorkflow.supersededBy,
        createdAt:            ncrWorkflow.createdAt,
        step6SignedAt:        ncrWorkflow.step6SignedAt,
        step1SignedAt:        ncrWorkflow.step1SignedAt,
        step2SignedAt:        ncrWorkflow.step2SignedAt,
        step3SignedAt:        ncrWorkflow.step3SignedAt,
        step4SignedAt:        ncrWorkflow.step4SignedAt,
        step5SignedAt:        ncrWorkflow.step5SignedAt,
      })
      .from(ncrWorkflow)
      .where(and(...conditions))
      .orderBy(desc(ncrWorkflow.createdAt))
      .limit(1000);

    // ── KPIs ──────────────────────────────────────────────────────────────────
    const [openRecNcrRow] = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(recNcrForms)
      .where(
        sql`${recNcrForms.tenantId} = ${tenant.id}
          AND UPPER(${recNcrForms.ncrStatus}) = 'OPEN'`
      );

    const total    = rows.length;
    const open     = rows.filter((r) => (r.ncrStatus ?? '').toUpperCase() !== 'CLOSED').length + Number(openRecNcrRow.count ?? 0);
    const closed   = total - open;
    const critical = rows.filter((r) => r.severity === 'Critical').length;

    const now = Date.now();
    const openRows = rows.filter((r) => (r.ncrStatus ?? '').toUpperCase() !== 'CLOSED');
    const avgDaysOpen = openRows.length
      ? Math.round(openRows.reduce((sum, r) => {
          const created = r.createdAt ? new Date(r.createdAt).getTime() : now;
          return sum + (now - created) / 86_400_000;
        }, 0) / openRows.length)
      : 0;

    // ── Step distribution (open NCRs only) ───────────────────────────────────
    const stepCounts: Record<string, number> = {};
    for (const r of openRows) {
      const label = STEP_LABELS[r.currentStep ?? 1] ?? `Step ${r.currentStep}`;
      // eslint-disable-next-line security/detect-object-injection
      stepCounts[label] = (stepCounts[label] ?? 0) + 1;
    }
    const stepDistribution = Object.entries(stepCounts)
      .map(([step, count]) => ({ step, count }))
      .sort((a, b) => {
        const aNum = parseInt(a.step.match(/\d+/)?.[0] ?? '0');
        const bNum = parseInt(b.step.match(/\d+/)?.[0] ?? '0');
        return aNum - bNum;
      });

    // ── Severity distribution ─────────────────────────────────────────────────
    const severityCounts: Record<string, number> = {};
    for (const r of rows) {
      const sev = r.severity ?? 'Unknown';
      // eslint-disable-next-line security/detect-object-injection
      severityCounts[sev] = (severityCounts[sev] ?? 0) + 1;
    }

    // ── Table rows ────────────────────────────────────────────────────────────
    const countStepsSigned = (r: typeof rows[0]) => {
      let count = 0;
      if (r.step1SignedAt) count++;
      if (r.step2SignedAt) count++;
      if (r.step3SignedAt) count++;
      if (r.step4SignedAt) count++;
      if (r.step5SignedAt) count++;
      if (r.step6SignedAt) count++;
      return count;
    };

    const tableRows = rows.map((r) => ({
      id:               r.id,
      ncrNumber:        r.ncrNumber,
      aircraftSN:       r.aircraftSN,
      taskNumber:       r.taskNumber ?? '—',
      workOrder:        r.workOrder ?? null,
      initiatedBy:      r.initiatedBy,
      ncType:           r.ncType ?? null,
      severity:         r.severity ?? null,
      disposition:      r.disposition ?? null,
      dispositionNotes: r.dispositionNotes ?? null,
      ncDescription:    r.ncDescription ?? null,
      correctiveAction: r.correctiveAction ?? null,
      stepStatus:       (r.ncrStatus ?? '').toUpperCase() === 'CLOSED'
                          ? 'Closed'
                          : STEP_LABELS[r.currentStep ?? 1] ?? `Step ${r.currentStep}`,
      ncrStatus:        r.ncrStatus,
      currentStep:      r.currentStep ?? 1,
      stepsSigned:      countStepsSigned(r),
      supersedes:       r.supersedes ?? null,
      supersededBy:     r.supersededBy ?? null,
      createdAt:        r.createdAt,
    }));

    // ── Unique NCR statuses from live data ───────────────────────────────────
    const uniqueStatuses = [...new Set(
      rows.map((r) => (r.ncrStatus ?? 'OPEN').toUpperCase()).filter(Boolean)
    )].sort();

    res.json({
      kpis: { total, open, closed, critical, avgDaysOpen },
      stepDistribution,
      severityCounts,
      rows: tableRows,
      uniqueSns,
      uniqueStatuses,
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch NCR dashboard', message: String(error) });
  }
}
