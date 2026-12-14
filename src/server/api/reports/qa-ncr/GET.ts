import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { ncrWorkflow, aircraft } from '../../../db/schema.js';
import { desc, and, eq, sql, SQL } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { sn, task, line, period } = req.query as Record<string, string | undefined>;
    const snList:   string[] = sn   ? sn.split(',').map((v) => v.trim()).filter(Boolean) : [];
    const taskList: string[] = task ? task.split(',').map((v) => v.trim()).filter(Boolean) : [];
    const lineVal   = line?.trim() ?? '';

    const range = getPeriodRange(period);

    // ── Resolve S/Ns for line (Model) filter ────────────────────────────────
    let effectiveSnList = snList;
    if (lineVal) {
      const lineAircraft = await db
        .select({ sn: aircraft.serialNumber })
        .from(aircraft)
        .where(and(
          eq(aircraft.tenantId, tenant.id),
          sql`TRIM(${aircraft.model}) = TRIM(${lineVal})` as unknown as SQL,
        ));
      const lineSns = lineAircraft.map((r) => r.sn);
      effectiveSnList = snList.length
        ? snList.filter((s) => lineSns.includes(s))
        : lineSns;
      if (effectiveSnList.length === 0) { res.json([]); return; }
    }

    // ── Scope to tenant aircraft when no explicit S/N filter ─────────────────
    if (!effectiveSnList.length) {
      const tenantAircraft = await db
        .select({ sn: aircraft.serialNumber })
        .from(aircraft)
        .where(and(
          eq(aircraft.tenantId, tenant.id),
          eq(aircraft.active, 1 as unknown as boolean),
        ));
      effectiveSnList = tenantAircraft.map((r) => r.sn);
      if (effectiveSnList.length === 0) { res.json([]); return; }
    }

    const conditions: SQL[] = [
      eq(ncrWorkflow.tenantId, tenant.id) as SQL,
      eq(ncrWorkflow.source, 'shop') as SQL,
    ];

    if (effectiveSnList.length) {
      // ncr_workflow.aircraft_sn stores "S/N QF-2001"; aircraft.serial_number stores "QF-2001"
      // Strip the "S/N " prefix before comparing
      const snPh = sql.join(effectiveSnList.map((s) => sql`${s}`), sql`, `);
      conditions.push(
        sql`TRIM(REPLACE(REPLACE(${ncrWorkflow.aircraftSN}, 'S/N ', ''), 'S/N', '')) IN (${snPh})` as unknown as SQL,
      );
    }
    if (taskList.length) {
      const taskPh = sql.join(taskList.map((t) => sql`${t}`), sql`, `);
      conditions.push(sql`TRIM(${ncrWorkflow.taskNumber}) IN (${taskPh})` as unknown as SQL);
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
        ncrNumber:       ncrWorkflow.ncrNumber,
        aircraftSN:      ncrWorkflow.aircraftSN,
        taskNumber:      ncrWorkflow.taskNumber,
        workOrder:       ncrWorkflow.workOrder,
        ncDescription:   ncrWorkflow.ncDescription,
        ncType:          ncrWorkflow.ncType,
        severity:        ncrWorkflow.severity,
        disposition:     ncrWorkflow.disposition,
        step2SignedBy:   ncrWorkflow.step2SignedBy,   // MRB engineer
        techStamp:       ncrWorkflow.techStamp,
        qaApprovalStamp: ncrWorkflow.qaApprovalStamp,
        step6SignedAt:   ncrWorkflow.step6SignedAt,   // approval date
        status:          ncrWorkflow.ncrStatus,
        currentStep:     ncrWorkflow.currentStep,
        initiatedBy:     ncrWorkflow.initiatedBy,
        supersedes:      ncrWorkflow.supersedes,
        supersededBy:    ncrWorkflow.supersededBy,
        createdAt:       ncrWorkflow.createdAt,
      })
      .from(ncrWorkflow)
      .where(and(...conditions))
      .orderBy(desc(ncrWorkflow.createdAt))
      .limit(500);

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
      id:               r.id,
      ncrNumber:        r.ncrNumber,
      aircraftNumber:   r.aircraftSN,
      taskNumber:       r.taskNumber ?? '—',
      workOrder:        r.workOrder ?? null,
      ncDescription:    r.ncDescription ?? null,
      ncType:           r.ncType ?? null,
      severity:         r.severity ?? null,
      disposition:      r.disposition ?? null,
      mrbEngineer:      r.step2SignedBy ?? null,
      techStamp:        r.techStamp ?? null,
      qaApprovalStamp:  r.qaApprovalStamp ?? null,
      approvalDate:     r.step6SignedAt ?? null,
      ncrStatus:        r.status,
      stepStatus:       (r.status ?? '').toUpperCase() === 'CLOSED'
                          ? 'Closed'
                          : STEP_LABELS[r.currentStep ?? 1] ?? `Step ${r.currentStep}`,
      initiatedBy:      r.initiatedBy,
      supersedes:       r.supersedes ?? null,
      supersededBy:     r.supersededBy ?? null,
      reportedDate:     r.createdAt,
      createdAt:        r.createdAt,
    })));
  } catch (error) {
    console.error('[qa-ncr] Unhandled error:', String(error));
    res.status(500).json({ error: 'Failed to fetch QA NCR reports', message: String(error) });
  }
}
