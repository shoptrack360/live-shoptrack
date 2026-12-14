/**
 * GET /api/portal/delivery-events
 *
 * Returns delivery stamp and missed-delivery records for the KPI dashboard.
 * Includes: actual delivery dates, missed deliveries, and on-time rate.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { validatePortalTokenAsync } from '../../../lib/portal-sessions.js';

function extractRows(result: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(result) && Array.isArray(result[0])) return result[0] as Array<Record<string, unknown>>;
  if (Array.isArray(result)) return result as Array<Record<string, unknown>>;
  return ((result as { rows?: unknown[] }).rows ?? []) as Array<Record<string, unknown>>;
}

export default async function handler(req: Request, res: Response) {
  try {
    const token = (req.headers['x-portal-token'] as string | undefined) ?? '';
    const session = await validatePortalTokenAsync(token);
    if (!session) return res.status(401).json({ error: 'UNAUTHORIZED' });

    const tenant = getTenant(res);

    const rows = extractRows(await db.execute(sql.raw(`
      SELECT
        de.aircraft_sn        AS aircraftSn,
        de.scheduled_date     AS scheduledDate,
        de.actual_delivery_date AS actualDeliveryDate,
        de.missed_delivery    AS missedDelivery,
        de.missed_date        AS missedDate,
        a.model               AS model,
        a.product_line        AS productLine
      FROM delivery_events de
      LEFT JOIN aircraft a ON a.serial_number = de.aircraft_sn AND a.tenant_id = de.tenant_id
      WHERE de.tenant_id = ${tenant.id}
      ORDER BY de.scheduled_date ASC
    `)));

    const delivered    = rows.filter(r => r.actualDeliveryDate);
    const missed       = rows.filter(r => Number(r.missedDelivery) === 1);
    const onTime       = delivered.filter(r => Number(r.missedDelivery) === 0);
    const onTimeRate   = delivered.length > 0 ? Math.round((onTime.length / delivered.length) * 100) : null;

    res.json({
      events:      rows,
      summary: {
        total:       rows.length,
        delivered:   delivered.length,
        missed:      missed.length,
        onTime:      onTime.length,
        onTimeRate,
      },
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load delivery events', message: String(err) });
  }
}
