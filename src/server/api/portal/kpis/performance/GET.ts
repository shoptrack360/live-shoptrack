/**
 * GET /api/portal/kpis/performance
 * Returns current performance_metrics rows for the tenant.
 * Used by the KPI dashboard to override static PERF_ROWS fallbacks.
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { performanceMetrics } from '../../../../db/schema.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const rows = await db
      .select()
      .from(performanceMetrics)
      .where(sql`${performanceMetrics.tenantId} = ${tenant.id}`);

    // Return as a keyed map for easy lookup on the frontend
    const result: Record<string, { actual: string; target: string; trend: string; updatedAt: Date }> = {};
    for (const r of rows) {
      result[r.metricKey] = {
        actual:    r.actual,
        target:    r.target,
        trend:     r.trend,
        updatedAt: r.updatedAt,
      };
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'Failed to load performance metrics', message: String(err) });
  }
}
