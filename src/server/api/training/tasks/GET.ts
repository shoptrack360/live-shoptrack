/**
 * GET /api/training/tasks
 * Returns all task numbers from the tasks table, with a count of
 * distinct employees trained on each task from employee_training.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { tasks, employeeTraining } from '../../../db/schema.js';
import { sql, asc, eq } from 'drizzle-orm';

export default async function handler(_req: Request, res: Response) {
  try {
    // All tasks
    const allTasks = await db
      .select({ taskNumber: tasks.taskNumber })
      .from(tasks)
      .where(eq(tasks.active, true))
      .orderBy(asc(tasks.taskNumber));

    // Trained counts per task
    const counts = await db
      .select({
        taskNumber:    employeeTraining.taskNumber,
        trainedCount:  sql<number>`COUNT(DISTINCT employee_name)`.as('trained_count'),
      })
      .from(employeeTraining)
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
