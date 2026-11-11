import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { employeeTraining } from '../../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { recordDiff } from '../../planning-history.js';
import { getTenant } from '../../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    const before = await db.select().from(employeeTraining)
      .where(and(eq(employeeTraining.id, id), eq(employeeTraining.tenantId, tenant.id)));
    if (!before.length) return res.status(404).json({ error: 'Not found' });
    const prev = before[0];

    const {
      trainingId, employeeName, badgeNumber, email, trainingType,
      department, taskNumber, mfgWo, courseName, completionDate, expiryDate,
      instructor, active, changedBy,
    } = req.body as {
      trainingId?: string;
      employeeName?: string;
      badgeNumber?: string;
      email?: string;
      trainingType?: string;
      department?: string;
      taskNumber?: string;
      mfgWo?: string;
      courseName?: string;
      completionDate?: string;
      expiryDate?: string;
      instructor?: string;
      active?: boolean;
      changedBy?: string;
    };

    await db.update(employeeTraining).set({
      ...(trainingId    !== undefined && { trainingId:     trainingId.trim() }),
      ...(employeeName  !== undefined && { employeeName:   employeeName.trim().toLowerCase() }),
      ...(badgeNumber   !== undefined && { badgeNumber:    badgeNumber.trim() }),
      ...(email         !== undefined && { email:          email.trim() || null }),
      ...(trainingType  !== undefined && { trainingType:   trainingType.trim() }),
      ...(department    !== undefined && { department:     department.trim() || null }),
      ...(taskNumber    !== undefined && { taskNumber:     taskNumber.trim() || null }),
      ...(mfgWo         !== undefined && { mfgWo:          mfgWo.trim() || null }),
      ...(courseName    !== undefined && { courseName:     courseName.trim() || null }),
      ...(completionDate !== undefined && { completionDate: completionDate.trim() || null }),
      ...(expiryDate    !== undefined && { expiryDate:     expiryDate.trim() || null }),
      ...(instructor    !== undefined && { instructor:     instructor.trim() || null }),
      ...(active        !== undefined && { active: (active ? 1 : 0) as unknown as boolean }),
    }).where(and(eq(employeeTraining.id, id), eq(employeeTraining.tenantId, tenant.id)));

    const rows = await db.select().from(employeeTraining)
      .where(and(eq(employeeTraining.id, id), eq(employeeTraining.tenantId, tenant.id)));
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    const updated = rows[0];

    await recordDiff(
      'task', id, updated.trainingId,
      { trainingId: prev.trainingId, employeeName: prev.employeeName, badgeNumber: prev.badgeNumber, trainingType: prev.trainingType, completionDate: prev.completionDate, expiryDate: prev.expiryDate, active: prev.active },
      { trainingId: updated.trainingId, employeeName: updated.employeeName, badgeNumber: updated.badgeNumber, trainingType: updated.trainingType, completionDate: updated.completionDate, expiryDate: updated.expiryDate, active: updated.active },
      ['trainingId', 'employeeName', 'badgeNumber', 'trainingType', 'completionDate', 'expiryDate', 'active'],
      changedBy ?? null,
    );

    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update employee training record', message: String(err) });
  }
}
