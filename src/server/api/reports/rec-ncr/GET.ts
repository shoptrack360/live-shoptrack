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
        id:           recNcrForms.id,
        recNcrNumber: recNcrForms.recNcrNumber,
        poNumber:     recNcrForms.poNumber,
        kitNumber:    recNcrForms.kitNumber,
        partNumber:   recNcrForms.partNumber,
        ncDescription: recNcrForms.ncDescription,
        ncrStatus:    recNcrForms.ncrStatus,
        currentStep:  recNcrForms.currentStep,
        initiatedBy:  recNcrForms.initiatedBy,
        createdAt:    recNcrForms.createdAt,
      })
      .from(recNcrForms)
      .where(and(...conditions))
      .orderBy(desc(recNcrForms.createdAt))
      .limit(500);

    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch Rec NCR log', message: String(error) });
  }
}
