/**
 * POST /api/admin/import/employee-training
 *
 * Bulk upsert employee_training rows.
 * Upsert on trainingId (unique key). Existing rows are updated.
 *
 * Body: { rows: Array<{ trainingId, employeeName, badgeNumber, trainingType,
 *                       taskNumber?, mfgWo?, department?, courseName?, completionDate?,
 *                       expiryDate?, instructor?, email? }> }
 * Returns: { inserted, updated, skipped, errors, results }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { employeeTraining } from '../../../db/schema.js';
import { and, eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { logAudit } from '../../../lib/audit.js';

const MAX_ROWS = 1000;

interface TrainingRow {
  trainingId:      string;
  employeeName:    string;
  badgeNumber:     string;
  trainingType:    string;
  taskNumber?:     string;
  mfgWo?:          string;
  department?:     string;
  courseName?:     string;
  completionDate?: string;
  expiryDate?:     string;
  instructor?:     string;
  email?:          string;
}

interface RowResult {
  trainingId: string;
  status:     'inserted' | 'updated' | 'skipped' | 'error';
  message?:   string;
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { rows } = req.body as { rows: TrainingRow[] };

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'rows array required' });
    }
    if (rows.length > MAX_ROWS) {
      return res.status(400).json({ error: `Max ${MAX_ROWS} rows per import call` });
    }

    const results: RowResult[] = [];
    let inserted = 0, updated = 0, skipped = 0, errors = 0;

    for (const raw of rows) {
      const trainingId     = raw.trainingId?.toString().trim();
      const employeeName   = raw.employeeName?.toString().trim();
      const badgeNumber    = raw.badgeNumber?.toString().trim();
      const trainingType   = raw.trainingType?.toString().trim();
      const taskNumber     = raw.taskNumber?.toString().trim()     || null;
      const mfgWo          = raw.mfgWo?.toString().trim()          || null;
      const department     = raw.department?.toString().trim()     || null;
      const courseName     = raw.courseName?.toString().trim()     || null;
      const completionDate = raw.completionDate?.toString().trim() || null;
      const expiryDate     = raw.expiryDate?.toString().trim()     || null;
      const instructor     = raw.instructor?.toString().trim()     || null;
      const email          = raw.email?.toString().trim()          || null;

      // All training fields are optional — skip rows that have no meaningful data
      // rather than erroring, so a data sheet without training info imports cleanly.
      if (!trainingId && !employeeName && !badgeNumber && !trainingType) {
        skipped++;
        results.push({ trainingId: '(blank)', status: 'skipped', message: 'No training data — row skipped' });
        continue;
      }
      // If a row has some but not all required fields, skip with a soft warning
      if (!trainingId || !employeeName || !badgeNumber || !trainingType) {
        skipped++;
        results.push({ trainingId: trainingId || '(blank)', status: 'skipped', message: 'Incomplete training row — skipped (trainingId, employeeName, badgeNumber, trainingType all needed to import)' });
        continue;
      }

      try {
        const existing = await db
          .select({ id: employeeTraining.id })
          .from(employeeTraining)
          .where(and(
            eq(employeeTraining.tenantId, tenant.id),
            eq(employeeTraining.trainingId, trainingId),
          ));

        const payload = {
          tenantId:       tenant.id,
          trainingId,
          employeeName,
          badgeNumber,
          trainingType,
          taskNumber:     taskNumber     ?? undefined,
          mfgWo:          mfgWo          ?? undefined,
          department:     department     ?? undefined,
          courseName:     courseName     ?? undefined,
          completionDate: completionDate ?? undefined,
          expiryDate:     expiryDate     ?? undefined,
          instructor:     instructor     ?? undefined,
          email:          email          ?? undefined,
        };

        if (existing.length === 0) {
          await db.insert(employeeTraining).values(payload);
          results.push({ trainingId, status: 'inserted' });
          inserted++;
        } else {
          const { tenantId: _tid, trainingId: _tid2, ...updatePayload } = payload;
          await db.update(employeeTraining)
            .set(updatePayload)
            .where(and(
              eq(employeeTraining.tenantId, tenant.id),
              eq(employeeTraining.trainingId, trainingId),
            ));
          results.push({ trainingId, status: 'updated' });
          updated++;
        }
      } catch (rowErr) {
        results.push({ trainingId, status: 'error', message: String(rowErr) });
        errors++;
      }
    }

    logAudit(req, res, {
      action:     'BULK_IMPORT_EMPLOYEE_TRAINING',
      entityType: 'employee_training',
      entityId:   'bulk',
      newValue:   { inserted, updated, skipped, errors, total: rows.length },
    });

    res.json({ inserted, updated, skipped, errors, results });
  } catch (err) {
    res.status(500).json({ error: 'Bulk employee-training import failed', message: String(err) });
  }
}
