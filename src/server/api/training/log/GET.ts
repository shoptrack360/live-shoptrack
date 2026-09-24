/**
 * GET /api/training/log
 * Returns all training records, newest first.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { employeeTraining } from '../../../db/schema.js';
import { desc } from 'drizzle-orm';

export default async function handler(_req: Request, res: Response) {
  try {
    const rows = await db
      .select()
      .from(employeeTraining)
      .orderBy(desc(employeeTraining.createdAt));
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch training log', message: String(err) });
  }
}
