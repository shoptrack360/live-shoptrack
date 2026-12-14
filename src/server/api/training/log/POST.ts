/**
 * POST /api/training/log
 * Adds a new training record. Auto-generates trainingId.
 */
import { randomInt } from 'crypto';
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { employeeTraining } from '../../../db/schema.js';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const {
      employeeName, badgeNumber, email, trainingType,
      department, taskNumber, courseName, completionDate, expiryDate,
    } = req.body as {
      employeeName: string;
      badgeNumber: string;
      email?: string;
      trainingType: string;
      department?: string;
      taskNumber?: string;
      courseName?: string;
      completionDate?: string;
      expiryDate?: string;
    };

    if (!employeeName?.trim())   return res.status(400).json({ error: 'Employee name is required' });
    if (!badgeNumber?.trim())    return res.status(400).json({ error: 'Stamp # is required' });
    if (!trainingType?.trim())   return res.status(400).json({ error: 'Training type is required' });
    if (!taskNumber?.trim())     return res.status(400).json({ error: 'Task is required' });
    if (!completionDate?.trim()) return res.status(400).json({ error: 'Date is required' });

    // Auto-generate trainingId: TRN-YYYYMMDD-HHMMSS-rand
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const datePart = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
    const timePart = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const rand = randomInt(1000, 10000);
    const trainingId = `TRN-${datePart}-${timePart}-${rand}`;

    const [row] = await db.insert(employeeTraining).values({
      tenantId:       tenant.id,
      trainingId,
      employeeName:   employeeName.trim(),
      badgeNumber:    badgeNumber.trim(),
      email:          email?.trim() || null,
      trainingType:   trainingType.trim(),
      department:     department?.trim() || null,
      taskNumber:     taskNumber?.trim() || null,
      courseName:     courseName?.trim() || null,
      completionDate: completionDate.trim(),
      expiryDate:     expiryDate?.trim() || null,
      active:         1 as unknown as boolean,
    }).$returningId();

    const { eq } = await import('drizzle-orm');
    const inserted = await db.select().from(employeeTraining).where(eq(employeeTraining.id, row.id));
    res.status(201).json(inserted[0]);
  } catch (err) {
    res.status(500).json({ error: 'Failed to add training record', message: String(err) });
  }
}
