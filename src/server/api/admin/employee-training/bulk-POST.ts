import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { employeeTraining } from '../../../db/schema.js';
import { desc } from 'drizzle-orm';
import { recordHistory } from '../planning-history.js';

interface BulkRow {
  taskNumber: string;
}

export default async function handler(req: Request, res: Response) {
  try {
    const {
      rows, employeeName, badgeNumber, trainingType,
      mfgWo, completionDate, expiryDate, instructor, changedBy,
    } = req.body as {
      rows: BulkRow[];
      employeeName: string;
      badgeNumber: string;
      trainingType: string;
      mfgWo?: string;
      completionDate?: string;
      expiryDate?: string;
      instructor?: string;
      changedBy?: string;
    };

    if (!Array.isArray(rows) || rows.length === 0)
      return res.status(400).json({ error: 'rows array is required' });
    if (!employeeName?.trim()) return res.status(400).json({ error: 'Employee name is required' });
    if (!badgeNumber?.trim())  return res.status(400).json({ error: 'Badge number is required' });
    if (!trainingType?.trim()) return res.status(400).json({ error: 'Training type is required' });

    // Find current max sequence for TRN- prefix (one scan before any inserts)
    const prefix = 'TRN';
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

    // Insert sequentially to avoid unique-constraint races
    let okCount = 0;
    let failCount = 0;

    for (let i = 0; i < rows.length; i++) {
      const taskNumber = rows[i].taskNumber;
      const trainingId = `${prefix}-${String(maxSeq + i + 1).padStart(4, '0')}`;
      try {
        const [row] = await db.insert(employeeTraining).values({
          trainingId,
          employeeName: employeeName.trim().toLowerCase(),
          badgeNumber:  badgeNumber.trim(),
          trainingType: trainingType.trim(),
          taskNumber:   taskNumber?.trim() || null,
          mfgWo:        mfgWo?.trim() || null,
          completionDate: completionDate?.trim() || null,
          expiryDate:   expiryDate?.trim() || null,
          instructor:   instructor?.trim() || null,
          active:       1 as unknown as boolean,
        }).$returningId();

        await recordHistory({
          entityType: 'task',
          entityId:   row.id,
          entityRef:  trainingId,
          action:     'added',
          newValue:   [trainingId, employeeName.trim(), trainingType.trim()].join(' | '),
          changedBy:  changedBy ?? null,
        });

        okCount++;
      } catch {
        failCount++;
      }
    }

    res.status(201).json({ ok: okCount, fail: failCount });
  } catch (err: unknown) {
    res.status(500).json({ error: 'Bulk insert failed', message: String(err) });
  }
}
