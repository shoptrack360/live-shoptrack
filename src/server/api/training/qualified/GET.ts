/**
 * GET /api/training/qualified?name=&taskNumber=
 * Returns { qualified: boolean } — true if the employee has at least one
 * active training record for the given task number.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { employeeTraining } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const name       = String(req.query.name       ?? '').trim();
    const taskNumber = String(req.query.taskNumber ?? '').trim();

    if (!name || !taskNumber) {
      return res.status(400).json({ error: 'name and taskNumber are required' });
    }

    const rows = await db
      .select({ id: employeeTraining.id })
      .from(employeeTraining)
      .where(
        and(
          eq(employeeTraining.tenantId, tenant.id),
          eq(employeeTraining.employeeName, name),
          eq(employeeTraining.taskNumber, taskNumber),
          eq(employeeTraining.active, true),
        )
      )
      .limit(1);

    res.json({ qualified: rows.length > 0 });
  } catch (err) {
    res.status(500).json({ error: 'Qualification check failed', message: String(err) });
  }
}
