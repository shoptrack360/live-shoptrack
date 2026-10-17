import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { employeeTraining } from '../../../db/schema.js';
import { recordHistory } from '../planning-history.js';

export default async function handler(req: Request, res: Response) {
  try {
    const {
      trainingId, employeeName, badgeNumber, email, trainingType,
      department, taskNumber, mfgWo, courseName, completionDate, expiryDate,
      instructor, changedBy,
    } = req.body as {
      trainingId: string;
      employeeName: string;
      badgeNumber: string;
      email?: string;
      trainingType: string;
      department?: string;
      taskNumber?: string;
      mfgWo?: string;
      courseName?: string;
      completionDate?: string;
      expiryDate?: string;
      instructor?: string;
      changedBy?: string;
    };
    if (!trainingId?.trim())   return res.status(400).json({ error: 'Training ID is required' });
    if (!employeeName?.trim()) return res.status(400).json({ error: 'Employee name is required' });
    if (!badgeNumber?.trim())  return res.status(400).json({ error: 'Badge number is required' });
    if (!trainingType?.trim()) return res.status(400).json({ error: 'Training type is required' });

    const [row] = await db.insert(employeeTraining).values({
      trainingId:     trainingId.trim(),
      employeeName:   employeeName.trim().toLowerCase(),
      badgeNumber:    badgeNumber.trim(),
      email:          email?.trim() || null,
      trainingType:   trainingType.trim(),
      department:     department?.trim() || null,
      taskNumber:     taskNumber?.trim() || null,
      mfgWo:          mfgWo?.trim() || null,
      courseName:     courseName?.trim() || null,
      completionDate: completionDate?.trim() || null,
      expiryDate:     expiryDate?.trim() || null,
      instructor:     instructor?.trim() || null,
      active:         true,
    }).$returningId();

    const { eq } = await import('drizzle-orm');
    const inserted = await db.select().from(employeeTraining).where(eq(employeeTraining.id, row.id));
    const record = inserted[0];

    await recordHistory({
      entityType: 'task',
      entityId:   record.id,
      entityRef:  record.trainingId,
      action:     'added',
      newValue:   [record.trainingId, record.employeeName, record.trainingType].join(' | '),
      changedBy:  changedBy ?? null,
    });

    res.status(201).json(record);
  } catch (err: unknown) {
    const msg = String(err);
    if (msg.includes('Duplicate') || msg.includes('unique')) {
      return res.status(409).json({ error: 'Training ID already exists' });
    }
    res.status(500).json({ error: 'Failed to add employee training record', message: msg });
  }
}
