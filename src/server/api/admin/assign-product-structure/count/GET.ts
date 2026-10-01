/**
 * GET /api/admin/assign-product-structure/count
 *
 * Returns the count of valid product structure template rows
 * (aircraftNumber = '' AND taskNumber non-blank) for this tenant,
 * plus the count of DISTINCT task numbers among them.
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/client.js';
import { taskPlanning } from '../../../../db/schema.js';
import { and, eq, ne, sql } from 'drizzle-orm';
import { getTenant } from '../../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // All template rows (aircraftNumber='', non-blank taskNumber)
    const rows = await db
      .select({ taskNumber: taskPlanning.taskNumber })
      .from(taskPlanning)
      .where(
        and(
          eq(taskPlanning.tenantId,       tenant.id),
          eq(taskPlanning.aircraftNumber, ''),
          ne(taskPlanning.taskNumber,     ''),
        )
      );

    const totalRows     = rows.length;
    const distinctTasks = new Set(rows.map((r) => r.taskNumber?.trim()).filter(Boolean)).size;

    // Also get a sample of the distinct task numbers (up to 30) for the UI
    const [distinctSample] = await db.execute(
      sql`SELECT DISTINCT task_number FROM task_planning
          WHERE tenant_id = ${tenant.id}
            AND aircraft_number = ''
            AND task_number IS NOT NULL
            AND task_number != ''
          ORDER BY task_number
          LIMIT 30`
    ) as unknown as [{ task_number: string }[]];

    res.json({
      templateRows:   totalRows,
      distinctTasks,
      hasDuplicates:  totalRows !== distinctTasks,
      sampleTasks:    Array.isArray(distinctSample) ? distinctSample.map((r) => r.task_number) : [],
    });
  } catch (err) {
    res.status(500).json({ error: 'Count failed', message: String(err) });
  }
}
