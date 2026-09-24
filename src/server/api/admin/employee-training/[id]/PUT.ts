import type { Request, Response } from 'express';
import { db } from '../../../../db/client.js';
import { employeeTraining } from '../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { recordDiff } from '../../planning-history.js';

export default async function handler(req: Request, res: Response) {
  try {
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    const before = await db.select().from(employeeTraining).where(eq(employeeTraining.id, id));
    if (!before.length) return res.status(404).json({ error: 'Not found' });
    const prev = before[0];

    const { trainingId, employeeName, badgeNumber, trainingType, completionDate, expiryDate, instructor, active, changedBy } = req.body as {
      trainingId?: string;
      employeeName?: string;
      badgeNumber?: string;
      trainingType?: string;
      completionDate?: string;
      expiryDate?: string;
      instructor?: string;
      active?: boolean;
      changedBy?: string;
    };

    await db.update(employeeTraining).set({
      ...(trainingId !== undefined && { trainingId: trainingId.trim() }),
      ...(employeeName !== undefined && { employeeName: employeeName.trim() }),
      ...(badgeNumber !== undefined && { badgeNumber: badgeNumber.trim() }),
      ...(trainingType !== undefined && { trainingType: trainingType.trim() }),
      ...(completionDate !== undefined && { completionDate: completionDate.trim() || null }),
      ...(expiryDate !== undefined && { expiryDate: expiryDate.trim() || null }),
      ...(instructor !== undefined && { instructor: instructor.trim() || null }),
      ...(active !== undefined && { active }),
    }).where(eq(employeeTraining.id, id));

    const rows = await db.select().from(employeeTraining).where(eq(employeeTraining.id, id));
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    const updated = rows[0];

    await recordDiff(
      'task',
      id,
      updated.trainingId,
      { trainingId: prev.trainingId, employeeName: prev.employeeName, badgeNumber: prev.badgeNumber, trainingType: prev.trainingType, completionDate: prev.completionDate, expiryDate: prev.expiryDate, instructor: prev.instructor, active: prev.active },
      { trainingId: updated.trainingId, employeeName: updated.employeeName, badgeNumber: updated.badgeNumber, trainingType: updated.trainingType, completionDate: updated.completionDate, expiryDate: updated.expiryDate, instructor: updated.instructor, active: updated.active },
      ['trainingId', 'employeeName', 'badgeNumber', 'trainingType', 'completionDate', 'expiryDate', 'instructor', 'active'],
      changedBy ?? null,
    );

    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update employee training record', message: String(err) });
  }
}
