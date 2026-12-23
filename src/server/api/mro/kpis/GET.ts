/**
 * GET /api/mro/kpis
 * KPI summary cards for the MRO WO Dashboard.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { woTemplates } from '../../../db/schema.js';
import { eq, and, gte } from 'drizzle-orm';
import { workOrders } from '../../../db/schema.js';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    const rows = await db
      .select({
        woStatus:      woTemplates.woStatus,
        step5SignedBy: woTemplates.step5SignedBy,
        step7SignedAt: woTemplates.step7SignedAt,
      })
      .from(woTemplates)
      .where(
        and(
          eq(woTemplates.tenantId, tenant.id),
          eq(woTemplates.woType, 'mro'),
        )
      );

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    let open = 0;
    let inProgress = 0;
    let qaPending = 0;
    let closedThisMonth = 0;

    for (const r of rows) {
      const status = r.woStatus ?? 'OPEN';
      if (status === 'OPEN') open++;
      else if (status === 'PLANNING' || status === 'RELEASED') inProgress++;
      else if (status === 'CLOSED') {
        // Use step7SignedAt (actual close date) for "Closed This Month"
        if (r.step7SignedAt && new Date(r.step7SignedAt) >= monthStart) closedThisMonth++;
      }
      // QA pending = RELEASED WOs where step5 (QA inspection) not yet signed
      if (status === 'RELEASED' && !r.step5SignedBy) qaPending++;
    }

    // Count client MRP WOs separately
    const clientRows = await db
      .select({ id: workOrders.id })
      .from(workOrders)
      .where(eq(workOrders.tenantId, tenant.id));

    return res.json({ open, inProgress, qaPending, closedThisMonth, total: rows.length, clientTotal: clientRows.length });
  } catch (err) {
    console.error('[mro/kpis GET]', String(err));
    return res.status(500).json({ error: 'Failed to fetch KPIs', message: String(err) });
  }
}
