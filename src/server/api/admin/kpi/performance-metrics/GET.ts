/**
 * GET /api/admin/kpi/performance-metrics
 * Returns all performance_metrics rows for the tenant.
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
      .where(sql`${performanceMetrics.tenantId} = ${tenant.id}`)
      .orderBy(performanceMetrics.metricKey);
    res.json(rows.map(r => ({
      id:        r.id,
      metricKey: r.metricKey,
      actual:    r.actual,
      target:    r.target,
      trend:     r.trend,
      updatedAt: r.updatedAt,
    })));
  } catch (err) {
    res.status(500).json({ error: 'Failed to load performance metrics', message: String(err) });
  }
}
