/**
 * POST /api/admin/backfill-task-status
 *
 * One-time backfill: for every aircraftNumber + taskNumber combination that has
 * at least one COMPLETE row in task_timesheets, set task_planning.status = 'Completed'.
 *
 * Safe to run multiple times — only updates rows that are not already 'Completed'.
 * NCR-mode rows (blank aircraftNumber or taskNumber) are skipped — they have no
 * corresponding task_planning row.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets, taskPlanning } from '../../../db/schema.js';
import { and, eq, ne, sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    // Find all distinct aircraftNumber + taskNumber pairs that have a COMPLETE timesheet
    // and a corresponding task_planning row not yet marked Completed.
    const completedPairs = await db
      .selectDistinct({
        aircraftNumber: taskTimesheets.aircraftNumber,
        taskNumber:     taskTimesheets.taskNumber,
      })
      .from(taskTimesheets)
      .where(
        sql`${taskTimesheets.tenantId} = ${tenant.id}
          AND ${taskTimesheets.status} = 'COMPLETE'
          AND ${taskTimesheets.aircraftNumber} IS NOT NULL
          AND ${taskTimesheets.aircraftNumber} != ''
          AND ${taskTimesheets.taskNumber} IS NOT NULL
          AND ${taskTimesheets.taskNumber} != ''`
      );

    let updated = 0;
    let skipped = 0;

    for (const pair of completedPairs) {
      if (!pair.aircraftNumber || !pair.taskNumber) { skipped++; continue; }

      // Check if a task_planning row exists and is not already Completed
      const [existing] = await db
        .select({ id: taskPlanning.id, status: taskPlanning.status })
        .from(taskPlanning)
        .where(
          and(
            eq(taskPlanning.tenantId, tenant.id),
            eq(taskPlanning.aircraftNumber, pair.aircraftNumber),
            eq(taskPlanning.taskNumber, pair.taskNumber),
            ne(taskPlanning.status, 'Completed'),
          )
        )
        .limit(1);

      if (!existing) { skipped++; continue; }

      await db
        .update(taskPlanning)
        .set({ status: 'Completed' })
        .where(
          and(
            eq(taskPlanning.tenantId, tenant.id),
            eq(taskPlanning.aircraftNumber, pair.aircraftNumber),
            eq(taskPlanning.taskNumber, pair.taskNumber),
          )
        );

      updated++;
    }

    return res.json({
      ok: true,
      message: `Backfill complete — ${updated} task_planning rows updated to Completed, ${skipped} skipped (already correct or no planning row).`,
      updated,
      skipped,
      totalPairs: completedPairs.length,
    });
  } catch (err) {
    return res.status(500).json({ error: 'Backfill failed', message: String(err) });
  }
}
