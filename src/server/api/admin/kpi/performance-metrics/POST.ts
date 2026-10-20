/**
 * POST /api/admin/kpi/performance-metrics
 * Upsert a single performance_metrics row by metricKey.
 * Body: { metricKey, actual, target, trend }
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { performanceMetrics } from '../../../../db/schema.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../../middleware/tenant.js';

const VALID_KEYS = new Set([
  'on_time_delivery',
  'schedule_adherence',
  'mro_cycle_time',
  'customer_satisfaction',
]);

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { metricKey, actual = '', target = '', trend = '' } = req.body as {
      metricKey?: string; actual?: string; target?: string; trend?: string;
    };

    if (!metricKey || !VALID_KEYS.has(metricKey)) {
      return res.status(400).json({ error: 'Invalid or missing metricKey.' });
    }

    // MySQL INSERT … ON DUPLICATE KEY UPDATE (upsert by unique key tenant_id + metric_key)
    await db.execute(sql`
      INSERT INTO performance_metrics (tenant_id, metric_key, actual, target, trend)
      VALUES (${tenant.id}, ${metricKey}, ${actual.trim()}, ${target.trim()}, ${trend.trim()})
      ON DUPLICATE KEY UPDATE
        actual     = VALUES(actual),
        target     = VALUES(target),
        trend      = VALUES(trend),
        updated_at = CURRENT_TIMESTAMP
    `);

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save performance metric', message: String(err) });
  }
}
