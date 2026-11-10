/**
 * GET /api/reports/sn-list
 *
 * Returns a sorted list of distinct aircraft S/Ns from the aircraft registry
 * for the current tenant. Uses `aircraft` as the authoritative source —
 * never derives S/Ns from timesheet data or string patterns.
 *
 * Optional query params:
 *   pl  — comma-separated product line names (e.g. "QD-400,TF-200")
 *         When present, restricts results to aircraft whose product_line
 *         matches one of the supplied values.
 *
 * Response: { sns: string[] }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // Optional product line filter — comma-separated list
    const plParam = (req.query.pl as string | undefined) ?? '';
    const plFilters = plParam
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    // Build optional product line clause
    const plClause = plFilters.length > 0
      ? sql`AND product_line IN (${sql.join(plFilters.map((s) => sql`${s}`), sql`, `)})`
      : sql``;

    // Query the aircraft registry directly — authoritative source for S/Ns.
    // No 90-day window: the registry is always current and client-imported.
    const result = await db.execute(sql`
      SELECT DISTINCT serial_number
      FROM aircraft
      WHERE tenant_id = ${tenant.id}
        ${plClause}
      ORDER BY serial_number ASC
    `);

    const rawRows = (result as unknown as { rows?: unknown[]; [key: number]: unknown[] })[0] as Array<{
      serial_number: string;
    }> ?? [];

    const sns = rawRows
      .map((r) => r.serial_number)
      .filter((s): s is string => !!s && s.trim() !== '');

    return res.json({ sns });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load S/N list', message: String(err) });
  }
}
