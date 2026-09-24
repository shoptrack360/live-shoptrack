/**
 * GET /api/training/employees/:name/records
 * Returns all training records for a specific employee.
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/client.js';
import { employeeTraining } from '../../../../db/schema.js';
import { eq, desc } from 'drizzle-orm';

export default async function handler(req: Request, res: Response) {
  try {
    const name = decodeURIComponent(String(req.params.name));
    const rows = await db
      .select()
      .from(employeeTraining)
      .where(eq(employeeTraining.employeeName, name))
      .orderBy(desc(employeeTraining.createdAt));
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch employee records', message: String(err) });
  }
}
