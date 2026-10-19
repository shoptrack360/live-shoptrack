import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { employeeTraining } from '../../../db/schema.js';
import { eq, and, sql } from 'drizzle-orm';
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
          sql`LOWER(${employeeTraining.employeeName}) = LOWER(${name})`,
          eq(employeeTraining.taskNumber, taskNumber),
          eq(employeeTraining.active, 1 as unknown as boolean),
        )
      )
      .limit(1);

    res.json({ qualified: rows.length > 0 });
  } catch (err) {
    res.status(500).json({ error: 'Qualification check failed', message: String(err) });
  }
}
