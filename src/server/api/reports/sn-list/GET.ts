/**
 * GET /api/reports/sn-list
 *
 * Returns a sorted list of distinct aircraft S/Ns from COMPLETE task_timesheets
 * for the current tenant. Used to populate the Aircraft S/N chip-input suggestions
 * on the Team Hours Rollup report.
 *
 * Response: { sns: string[] }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets } from '../../../db/schema.js';
import { eq, and, isNotNull, ne } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    const rows = await db
      .selectDistinct({ aircraftNumber: taskTimesheets.aircraftNumber })
      .from(taskTimesheets)
      .where(
        and(
          eq(taskTimesheets.tenantId, tenant.id),
          eq(taskTimesheets.status, 'COMPLETE'),
          isNotNull(taskTimesheets.aircraftNumber),
          ne(taskTimesheets.aircraftNumber, ''),
        ),
      )
      .orderBy(taskTimesheets.aircraftNumber);

    const sns = rows
      .map((r) => r.aircraftNumber ?? '')
      .filter(Boolean);

    res.json({ sns });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load S/N list', message: String(err) });
  }
}
