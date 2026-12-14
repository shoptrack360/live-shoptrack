import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { ncrWorkflow, aircraft } from '../../../db/schema.js';
import { desc, and, eq, sql, SQL } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { sn, line, period } = req.query as Record<string, string | undefined>;
    const snList:  string[] = sn   ? sn.split(',').map((v) => v.trim()).filter(Boolean) : [];
    const lineVal  = line?.trim() ?? '';

    const range = getPeriodRange(period);

    // ── Resolve S/Ns for line (Model) filter ────────────────────────────────
    let effectiveSnList = snList;
    if (lineVal) {
      const lineAircraft = await db
        .select({ sn: aircraft.serialNumber })
        .from(aircraft)
        .where(and(
          eq(aircraft.tenantId, tenant.id),
          sql`TRIM(${aircraft.productLine}) = TRIM(${lineVal})` as unknown as SQL,
        ));
      const lineSns = lineAircraft.map((r) => r.sn);
      effectiveSnList = snList.length
        ? snList.filter((s) => lineSns.includes(s))
        : lineSns;
      if (effectiveSnList.length === 0) { res.json([]); return; }
    }

    const conditions: SQL[] = [
      eq(ncrWorkflow.tenantId, tenant.id) as SQL,
      // Exclude receiving NCRs — this report is shop NCRs only
      eq(ncrWorkflow.source, 'shop') as SQL,
    ];

    if (effectiveSnList.length) {
      const snPh = sql.join(effectiveSnList.map((s) => sql`${s}`), sql`, `);
      conditions.push(sql`TRIM(${ncrWorkflow.aircraftSN}) IN (${snPh})` as unknown as SQL);
    }
    // Period filter gates on approval date (step6SignedAt) so recently closed NCRs
    // appear under Daily/Last 7 Days even when they were created earlier.
    if (range) conditions.push(
      sql`(${ncrWorkflow.step6SignedAt} IS NOT NULL AND ${ncrWorkflow.step6SignedAt} >= ${range.from})
          OR (${ncrWorkflow.step6SignedAt} IS NULL AND ${ncrWorkflow.createdAt} >= ${range.from})` as unknown as SQL,
    );

    const rows = await db
      .select({
        id:              ncrWorkflow.id,
        aircraftNumber:  ncrWorkflow.aircraftSN,
        ncrNumber:       ncrWorkflow.ncrNumber,
        taskNumber:      ncrWorkflow.taskNumber,
        workOrder:       ncrWorkflow.workOrder,
        ncType:          ncrWorkflow.ncType,
        severity:        ncrWorkflow.severity,
        disposition:     ncrWorkflow.disposition,
        techStamp:       ncrWorkflow.techStamp,
        qaApprovalStamp: ncrWorkflow.qaApprovalStamp,
        status:          ncrWorkflow.ncrStatus,
        currentStep:     ncrWorkflow.currentStep,
        initiatedBy:     ncrWorkflow.initiatedBy,
        supersedes:      ncrWorkflow.supersedes,
        supersededBy:    ncrWorkflow.supersededBy,
        step1SignedBy:   ncrWorkflow.step1SignedBy,
        step6SignedAt:   ncrWorkflow.step6SignedAt,
        createdAt:       ncrWorkflow.createdAt,
      })
      .from(ncrWorkflow)
      .where(and(...conditions))
      .orderBy(desc(ncrWorkflow.createdAt))
      .limit(500);

    // Build a human-readable Step/Status label matching the NCR module log
    const STEP_LABELS: Record<number, string> = {
      1: 'Step 1 — Description',
      2: 'Step 2 — Mfg Eng',
      3: 'Step 3 — MRB Eng',
      4: 'Step 4 — Mfg Plan',
      5: 'Step 5 — Correction',
      6: 'Step 6 — QA Appr',
      7: 'Closed',
    };

    res.json(rows.map((r) => ({
      id:             r.id,
      aircraftNumber: r.aircraftNumber,
      ncrNumber:      r.ncrNumber,
      taskNumber:     r.taskNumber ?? '—',
      workOrder:      r.workOrder ?? null,
      initiatedBy:    r.initiatedBy,
      ncType:         r.ncType ?? null,
      severity:       r.severity ?? null,
      disposition:    r.disposition ?? null,
      stepStatus:     (r.status ?? '').toUpperCase() === 'CLOSED'
                        ? 'Closed'
                        : STEP_LABELS[r.currentStep ?? 1] ?? `Step ${r.currentStep}`,
      ncrStatus:      r.status,
      supersedes:     r.supersedes ?? null,
      supersededBy:   r.supersededBy ?? null,
      createdAt:      r.createdAt,
    })));
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch NCR log', message: String(error) });
  }
}
