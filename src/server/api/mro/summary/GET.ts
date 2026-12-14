/**
 * GET /api/mro/summary
 * MRO Dashboard KPI summary — aggregated from live DB tables.
 * Returns:
 *   totalStepsLogged   — COUNT of wo_tracker rows (all time or period)
 *   firstPassYield     — % of qa_inspections with result = 'APPROVED' (WO_STEP type)
 *   reworkRate         — % of wo_tracker rows where rework = true
 *   activeHolds        — COUNT of ncr_workflow rows where ncrStatus NOT IN ('CLOSED','SUPERSEDED')
 *   period             — echoed back
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { woTracker, qaInspections, ncrWorkflow } from '../../../db/schema.js';
import { eq, and, gte, notInArray, SQL } from 'drizzle-orm';
import { getPeriodRange } from '../../../lib/periodRange.js';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { period } = req.query as Record<string, string | undefined>;
    const range = getPeriodRange(period);

    // ── WO Tracker rows ──────────────────────────────────────────────────────
    const woConditions: SQL[] = [eq(woTracker.tenantId, tenant.id) as SQL];
    if (range) woConditions.push(gte(woTracker.dateTimeIn, range.from) as SQL);

    const woRows = await db
      .select({ rework: woTracker.rework })
      .from(woTracker)
      .where(and(...woConditions));

    const totalStepsLogged = woRows.length;
    const reworkCount = woRows.filter((r) => r.rework).length;
    const reworkRate = totalStepsLogged > 0
      ? parseFloat(((reworkCount / totalStepsLogged) * 100).toFixed(1))
      : 0;

    // ── QA Inspections (WO_STEP) ─────────────────────────────────────────────
    const qaConditions: SQL[] = [
      eq(qaInspections.tenantId, tenant.id) as SQL,
      eq(qaInspections.inspectionType, 'WO_STEP') as SQL,
    ];
    if (range) qaConditions.push(gte(qaInspections.createdAt, range.from) as SQL);

    const qaRows = await db
      .select({ result: qaInspections.result })
      .from(qaInspections)
      .where(and(...qaConditions));

    const totalInspections = qaRows.length;
    const approvedCount = qaRows.filter((r) =>
      (r.result ?? '').toUpperCase() === 'APPROVED'
    ).length;
    const firstPassYield = totalInspections > 0
      ? parseFloat(((approvedCount / totalInspections) * 100).toFixed(1))
      : null;

    // ── Active NCR holds — open/pending rows in the live NCR workflow ────────
    // ncrWorkflow is the authoritative source; ncrLog is a legacy table.
    const ncrRows = await db
      .select({ id: ncrWorkflow.id })
      .from(ncrWorkflow)
      .where(
        and(
          eq(ncrWorkflow.tenantId, tenant.id) as SQL,
          notInArray(ncrWorkflow.ncrStatus, ['CLOSED', 'SUPERSEDED']) as SQL,
        )
      );

    const activeHolds = ncrRows.length;

    res.json({
      totalStepsLogged,
      firstPassYield,
      reworkRate,
      activeHolds,
      totalInspections,
      approvedCount,
      reworkCount,
      period: period ?? 'all',
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load MRO summary', message: String(err) });
  }
}
