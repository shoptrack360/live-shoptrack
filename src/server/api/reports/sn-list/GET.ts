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
 * The 90-day activity window ensures only aircraft with recent COMPLETE
 * timesheet activity appear, keeping the list relevant without growing
 * unbounded over time.
 *
 * Response: { sns: string[] }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { aircraft, taskTimesheets } from '../../../db/schema.js';
import { eq, and, inArray, sql } from 'drizzle-orm';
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

    // 90-day activity window — dateTimeOut is stored as ISO varchar
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 90);
    const cutoffStr = cutoff.toISOString().slice(0, 10); // YYYY-MM-DD prefix is enough for varchar comparison

    // Step 1: find S/Ns with COMPLETE timesheet activity in the last 90 days
    const activeSnRows = await db
      .selectDistinct({ sn: taskTimesheets.aircraftNumber })
      .from(taskTimesheets)
      .where(
        and(
          eq(taskTimesheets.tenantId, tenant.id),
          eq(taskTimesheets.status, 'COMPLETE'),
          sql`${taskTimesheets.dateTimeOut} >= ${cutoffStr}`,
        ),
      );

    const activeSns = activeSnRows
      .map((r) => r.sn)
      .filter((s): s is string => !!s && s.trim() !== '');

    if (activeSns.length === 0) {
      return res.json({ sns: [] });
    }

    // Step 2: look up those S/Ns in the aircraft registry to validate them
    // and apply the optional product line filter
    const conditions = [
      eq(aircraft.tenantId, tenant.id),
      inArray(aircraft.serialNumber, activeSns),
      // Only active aircraft
      eq(aircraft.active, 1 as unknown as boolean),
    ];

    if (plFilters.length > 0) {
      conditions.push(inArray(sql`${aircraft.productLine}`, plFilters));
    }

    const rows = await db
      .selectDistinct({ serialNumber: aircraft.serialNumber })
      .from(aircraft)
      .where(and(...conditions))
      .orderBy(sql`${aircraft.serialNumber} ASC`);

    const sns = rows
      .map((r) => r.serialNumber)
      .filter((s): s is string => !!s && s.trim() !== '');

    return res.json({ sns });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to load S/N list', message: String(err) });
  }
}
