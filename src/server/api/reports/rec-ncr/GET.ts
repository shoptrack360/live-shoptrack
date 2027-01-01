/**
 * GET /api/reports/rec-ncr
 *
 * Receiving NCR log — tenant-scoped, period-filterable.
 * Reads from rec_ncr_forms (the live Receiving NCR table written by /api/receiving/rncr).
 *
 * Query params:
 *   period — daily | weekly | cum-monthly | cum-yearly (optional; omit = all time)
 *   po     — comma-separated PO numbers to filter by (optional)
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { recNcrForms } from '../../../db/schema.js';
import { desc, inArray, and, gte, eq } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';
import { getTenant } from '../../../middleware/tenant.js';
import type { SQL } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { po, period } = req.query as Record<string, string | undefined>;
    const poList: string[] = po ? po.split(',').map((v) => v.trim()).filter(Boolean) : [];

    const range = getPeriodRange(period);
    const conditions: SQL[] = [eq(recNcrForms.tenantId, tenant.id) as SQL];
    if (poList.length) conditions.push(inArray(recNcrForms.poNumber, poList) as SQL);
    if (range) conditions.push(gte(recNcrForms.createdAt, range.from) as SQL);

    const rows = await db
      .select({
        id:            recNcrForms.id,
        recNcrNumber:  recNcrForms.recNcrNumber,
        poNumber:      recNcrForms.poNumber,
        recPath:       recNcrForms.recPath,
        kitNumber:     recNcrForms.kitNumber,
        partNumber:    recNcrForms.partNumber,
        partDescription: recNcrForms.partDescription,
        lotNumber:     recNcrForms.lotNumber,
        serialNumber:  recNcrForms.serialNumber,
        quantity:      recNcrForms.quantity,
        initiatedBy:   recNcrForms.initiatedBy,
        ncType:        recNcrForms.ncType,
        severity:      recNcrForms.severity,
        ncDescription: recNcrForms.ncDescription,
        disposition:   recNcrForms.disposition,
        ncrStatus:     recNcrForms.ncrStatus,
        currentStep:   recNcrForms.currentStep,
        supersedes:    recNcrForms.supersedes,
        supersededBy:  recNcrForms.supersededBy,
        step6SignedBy: recNcrForms.step6SignedBy,
        step6SignedAt: recNcrForms.step6SignedAt,
        createdAt:     recNcrForms.createdAt,
      })
      .from(recNcrForms)
      .where(and(...conditions))
      .orderBy(desc(recNcrForms.createdAt))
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
      id:              r.id,
      recNcrNumber:    r.recNcrNumber,
      poNumber:        r.poNumber,
      recPath:         r.recPath,
      kitNumber:       r.kitNumber ?? null,
      partNumber:      r.partNumber ?? null,
      partDescription: r.partDescription ?? null,
      lotNumber:       r.lotNumber ?? null,
      serialNumber:    r.serialNumber ?? null,
      quantity:        r.quantity,
      initiatedBy:     r.initiatedBy,
      ncType:          r.ncType ?? null,
      severity:        r.severity ?? null,
      ncDescription:   r.ncDescription ?? null,
      disposition:     r.disposition ?? null,
      ncrStatus:       r.ncrStatus,
      stepStatus:      (r.ncrStatus ?? '').toUpperCase() === 'CLOSED'
                         ? 'Closed'
                         : STEP_LABELS[r.currentStep ?? 1] ?? `Step ${r.currentStep}`,
      supersedes:      r.supersedes ?? null,
      supersededBy:    r.supersededBy ?? null,
      discrepancy:     r.ncDescription ?? null,
      qaClosingSign:   r.step6SignedBy ?? null,
      dateClosed:      r.step6SignedAt ?? null,
      createdAt:       r.createdAt,
    })));
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch Rec NCR log', message: String(error) });
  }
}
