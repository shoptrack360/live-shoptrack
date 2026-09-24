/**
 * GET /api/training/log
 * Returns all training records, newest first.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { employeeTraining } from '../../../db/schema.js';
import { desc, eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const rows = await db
      .select()
      .from(employeeTraining)
      .where(eq(employeeTraining.tenantId, tenant.id))
      .orderBy(desc(employeeTraining.createdAt));
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch training log', message: String(err) });
  }
}
