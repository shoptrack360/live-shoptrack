/**
 * GET /api/training/tasks/:taskNumber/records
 * Returns all training records for a specific task number.
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/client.js';
import { employeeTraining } from '../../../../db/schema.js';
import { eq, desc } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const taskNumber = decodeURIComponent(String(req.params.taskNumber));
    const rows = await db
      .select()
      .from(employeeTraining)
      .where(eq(employeeTraining.taskNumber, taskNumber))
      .orderBy(desc(employeeTraining.createdAt));
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch task records', message: String(err) });
  }
}
