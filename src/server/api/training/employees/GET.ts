/**
 * GET /api/training/employees
 * Returns distinct employees with their stamp number and course count.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { employeeTraining } from '../../../db/schema.js';
import { sql, asc, eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const rows = await db
      .select({
        employeeName: employeeTraining.employeeName,
        badgeNumber:  employeeTraining.badgeNumber,
        email:        employeeTraining.email,
        courseCount:  sql<number>`COUNT(*)`.as('course_count'),
      })
      .from(employeeTraining)
      .where(eq(employeeTraining.tenantId, tenant.id))
      .groupBy(employeeTraining.employeeName, employeeTraining.badgeNumber, employeeTraining.email)
      .orderBy(asc(employeeTraining.employeeName));

    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch employees', message: String(err) });
  }
}
