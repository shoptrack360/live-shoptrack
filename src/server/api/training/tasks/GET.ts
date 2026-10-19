/**
 * GET /api/training/tasks
 * Returns all task numbers from the tasks table, with a count of
 * distinct employees trained on each task from employee_training.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { tasks, employeeTraining } from '../../../db/schema.js';
import { sql, asc, eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const allTasks = await db
      .select({ taskNumber: tasks.taskNumber })
      .from(tasks)
      .where(and(eq(tasks.tenantId, tenant.id), eq(tasks.active, 1 as unknown as boolean)))
      .orderBy(asc(tasks.taskNumber));

    const counts = await db
      .select({
        taskNumber:    employeeTraining.taskNumber,
        trainedCount:  sql<number>`COUNT(DISTINCT employee_name)`.as('trained_count'),
      })
      .from(employeeTraining)
      .where(eq(employeeTraining.tenantId, tenant.id))
      .groupBy(employeeTraining.taskNumber);

    const countMap = new Map(counts.map(r => [r.taskNumber, r.trainedCount]));

    const result = allTasks.map(t => ({
      taskNumber:   t.taskNumber,
      trainedCount: countMap.get(t.taskNumber) ?? 0,
    }));

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch tasks', message: String(err) });
  }
}
