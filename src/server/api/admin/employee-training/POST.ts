import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { employeeTraining } from '../../../db/schema.js';
import { eq, desc } from 'drizzle-orm';
import { recordHistory } from '../planning-history.js';

export default async function handler(req: Request, res: Response) {
  try {
    const {
      trainingId: rawTrainingId, employeeName, badgeNumber, email, trainingType,
      department, taskNumber, mfgWo, courseName, completionDate, expiryDate,
      instructor, changedBy,
    } = req.body as {
      trainingId?: string;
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
    if (!employeeName?.trim()) return res.status(400).json({ error: 'Employee name is required' });
    if (!badgeNumber?.trim())  return res.status(400).json({ error: 'Badge number is required' });
    if (!trainingType?.trim()) return res.status(400).json({ error: 'Training type is required' });

    // Auto-generate trainingId if not supplied by caller
    let trainingId = rawTrainingId?.trim();
    if (!trainingId) {
      const prefix = 'TRN';
      // Scan all existing IDs to find the highest sequence for this prefix
      const existing = await db
        .select({ trainingId: employeeTraining.trainingId })
        .from(employeeTraining)
        .orderBy(desc(employeeTraining.id));
      const pat = new RegExp(`^${prefix}-(\\d+)$`, 'i');
      let maxSeq = 0;
      for (const r of existing) {
        const m = r.trainingId?.match(pat);
        if (m) { const n = parseInt(m[1], 10); if (n > maxSeq) maxSeq = n; }
      }
      trainingId = `${prefix}-${String(maxSeq + 1).padStart(4, '0')}`;
    }

    const [row] = await db.insert(employeeTraining).values({
      trainingId:     trainingId,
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
      active:         1 as unknown as boolean,
    }).$returningId();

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
