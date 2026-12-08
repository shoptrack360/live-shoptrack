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
        id:             ncrWorkflow.id,
        aircraftNumber: ncrWorkflow.aircraftSN,
        ncrNumber:      ncrWorkflow.ncrNumber,
        taskNumber:     ncrWorkflow.taskNumber,
        workOrder:      ncrWorkflow.workOrder,
        disposition:    ncrWorkflow.disposition,
        techStamp:      ncrWorkflow.techStamp,
        qaApprovalStamp: ncrWorkflow.qaApprovalStamp,
        status:         ncrWorkflow.ncrStatus,
        currentStep:    ncrWorkflow.currentStep,
        initiatedBy:    ncrWorkflow.initiatedBy,
        step6SignedAt:  ncrWorkflow.step6SignedAt,
        createdAt:      ncrWorkflow.createdAt,
      })
      .from(ncrWorkflow)
      .where(and(...conditions))
      .orderBy(desc(ncrWorkflow.createdAt))
      .limit(500);

    // Map to the shape the frontend NcrLogReport component expects
    res.json(rows.map((r) => ({
      id:             r.id,
      aircraftNumber: r.aircraftNumber,
      ncrNumber:      r.ncrNumber,
      taskNumber:     r.taskNumber ?? '—',
      rev:            null,
      team:           null,
      kitNumber:      null,
      actualHours:    null,
      status:         r.status,
      qaApproved:     r.qaApprovalStamp ?? null,
      disposition:    r.disposition ?? null,
      techStamp:      r.techStamp ?? null,
      workOrder:      r.workOrder ?? null,
      currentStep:    r.currentStep,
      initiatedBy:    r.initiatedBy,
      createdAt:      r.createdAt,
    })));
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch NCR log', message: String(error) });
  }
}
