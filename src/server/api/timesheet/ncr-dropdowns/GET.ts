/**
 * GET /api/timesheet/ncr-dropdowns
 *
 * Returns two lists for the NCR clock-in route selection:
 *   shopNcrs  — from ncr_workflow:  OPEN or STEP4_SIGNED, not superseded
 *   recNcrs   — from rec_ncr_forms: OPEN or STEP4_SIGNED, not superseded
 *
 * Shop NCR display: "NCR-26-0001 | S/N: 12345 | Task: 101-001"
 * Rec NCR display:  "RNCR-0001 | PO: PO-12345 | Part: ABC-123"
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { ncrWorkflow, recNcrForms } from '../../../db/schema.js';
import { eq, and, isNull, or } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export interface ShopNcrOption {
  ncrNumber: string;
  aircraftSN: string;
  taskNumber: string;
  display: string;
}

export interface RecNcrOption {
  recNcrNumber: string;
  poNumber: string;
  kitNumber: string;
  partNumber: string;
  display: string;
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // ── Shop NCRs ─────────────────────────────────────────────────────────────
    const shopRows = await db
      .select({
        ncrNumber:  ncrWorkflow.ncrNumber,
        aircraftSN: ncrWorkflow.aircraftSN,
        taskNumber: ncrWorkflow.taskNumber,
        ncrStatus:  ncrWorkflow.ncrStatus,
      })
      .from(ncrWorkflow)
      .where(
        and(
          eq(ncrWorkflow.tenantId, tenant.id),
          or(
            eq(ncrWorkflow.ncrStatus, 'OPEN'),
            eq(ncrWorkflow.ncrStatus, 'STEP4_SIGNED'),
          ),
          isNull(ncrWorkflow.supersededBy),
        )
      )
      .orderBy(ncrWorkflow.ncrNumber);

    const shopNcrs: ShopNcrOption[] = shopRows.map(r => ({
      ncrNumber:  r.ncrNumber,
      aircraftSN: r.aircraftSN,
      taskNumber: r.taskNumber ?? '',
      display:    `${r.ncrNumber} | S/N: ${r.aircraftSN} | Task: ${r.taskNumber}`,
    }));

    // ── Rec NCRs ──────────────────────────────────────────────────────────────
    const recRows = await db
      .select({
        recNcrNumber: recNcrForms.recNcrNumber,
        poNumber:     recNcrForms.poNumber,
        kitNumber:    recNcrForms.kitNumber,
        partNumber:   recNcrForms.partNumber,
        ncrStatus:    recNcrForms.ncrStatus,
      })
      .from(recNcrForms)
      .where(
        and(
          eq(recNcrForms.tenantId, tenant.id),
          or(
            eq(recNcrForms.ncrStatus, 'OPEN'),
            eq(recNcrForms.ncrStatus, 'STEP4_SIGNED'),
          ),
          isNull(recNcrForms.supersededBy),
        )
      )
      .orderBy(recNcrForms.recNcrNumber);

    const recNcrs: RecNcrOption[] = recRows.map(r => ({
      recNcrNumber: r.recNcrNumber,
      poNumber:     r.poNumber,
      kitNumber:    r.kitNumber ?? '',
      partNumber:   r.partNumber ?? '',
      display:      `${r.recNcrNumber} | PO: ${r.poNumber} | Part: ${r.partNumber ?? '—'}`,
    }));

    return res.json({ shopNcrs, recNcrs });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to load NCR dropdowns', message: String(error) });
  }
}
