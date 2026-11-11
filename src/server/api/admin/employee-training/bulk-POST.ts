/**
 * POST /api/admin/employee-training/bulk
 *
 * Inserts one training record per task in rows[], all sharing the same
 * employee / training metadata. Generates sequential TRN-XXXX IDs without
 * races by scanning the current max once and incrementing in-process.
 *
 * Returns { ok: number, fail: number } — never 500s on partial failure so
 * the frontend can show a partial-success result.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { employeeTraining } from '../../../db/schema.js';
import { desc } from 'drizzle-orm';
import { recordHistory } from '../planning-history.js';

export default async function handler(req: Request, res: Response) {
  try {
    const {
      rows,
      employeeName, badgeNumber, trainingType,
      email, department, mfgWo, courseName,
      completionDate, expiryDate, instructor,
      changedBy,
    } = req.body as {
      rows: { taskNumber?: string }[];
      employeeName: string;
      badgeNumber: string;
      trainingType: string;
      email?: string;
      department?: string;
      mfgWo?: string;
      courseName?: string;
      completionDate?: string;
      expiryDate?: string;
      instructor?: string;
      changedBy?: string;
    };

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'rows array is required' });
    }
    if (!employeeName?.trim()) return res.status(400).json({ error: 'Employee name is required' });
    if (!badgeNumber?.trim())  return res.status(400).json({ error: 'Badge number is required' });
    if (!trainingType?.trim()) return res.status(400).json({ error: 'Training type is required' });

    // Scan current max TRN sequence once — then increment in-process for each row.
    // This avoids N round-trips and prevents ID races within the batch.
    const existing = await db
      .select({ trainingId: employeeTraining.trainingId })
      .from(employeeTraining)
      .orderBy(desc(employeeTraining.id));

    const pat = /^TRN-(\d+)$/i;
    let maxSeq = 0;
    for (const r of existing) {
      const m = r.trainingId?.match(pat);
      if (m) { const n = parseInt(m[1], 10); if (n > maxSeq) maxSeq = n; }
    }

    let ok = 0;
    let fail = 0;

    for (const row of rows) {
      maxSeq += 1;
      const trainingId = `TRN-${String(maxSeq).padStart(4, '0')}`;
      try {
        const [inserted] = await db.insert(employeeTraining).values({
          trainingId,
          employeeName:   employeeName.trim().toLowerCase(),
          badgeNumber:    badgeNumber.trim(),
          email:          email?.trim() || null,
          trainingType:   trainingType.trim(),
          department:     department?.trim() || null,
          taskNumber:     row.taskNumber?.trim() || null,
          mfgWo:          mfgWo?.trim() || null,
          courseName:     courseName?.trim() || null,
          completionDate: completionDate?.trim() || null,
          expiryDate:     expiryDate?.trim() || null,
          instructor:     instructor?.trim() || null,
          active:         1 as unknown as boolean,
        }).$returningId();

        await recordHistory({
          entityType: 'task',
          entityId:   inserted.id,
          entityRef:  trainingId,
          action:     'added',
          newValue:   [trainingId, employeeName.trim(), trainingType.trim(), row.taskNumber ?? ''].join(' | '),
          changedBy:  changedBy ?? null,
        });

        ok += 1;
      } catch {
        // Duplicate ID or constraint violation — count as fail, keep going.
        // Roll back the sequence increment so the next ID does not skip.
        fail += 1;
        maxSeq -= 1;
      }
    }

    res.status(200).json({ ok, fail });
  } catch (err) {
    res.status(500).json({ error: 'Bulk insert failed', message: String(err) });
  }
}
