import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { employeeTraining } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    if (!tenant) return res.status(401).json({ error: 'Unauthorized' });
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid ID' });
    const [row] = await db.select({ id: employeeTraining.id, trainingId: employeeTraining.trainingId, employeeName: employeeTraining.employeeName }).from(employeeTraining).where(and(eq(employeeTraining.id, id), eq(employeeTraining.tenantId, tenant.id))).limit(1);
    if (!row) return res.status(404).json({ error: 'Training record not found' });
    await db.delete(employeeTraining).where(and(eq(employeeTraining.id, id), eq(employeeTraining.tenantId, tenant.id)));
    res.json({ ok: true, deleted: `${row.employeeName} (${row.trainingId})` });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete training record', message: String(err) });
  }
}
