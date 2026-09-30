/**
 * POST /api/admin/import/employee-training
 *
 * Bulk upsert employee training records.
 * Client supplies their existing training/certification baseline.
 *
 * Body: { rows: Array<{ trainingId, employeeName, badgeNumber, trainingType,
 *                       taskNumber?, department?, courseName?,
 *                       completionDate?, expiryDate?, instructor?, email? }> }
 *
 * Behaviour per row:
 *   - If trainingId does NOT exist → INSERT.
 *   - If trainingId ALREADY exists → UPDATE all provided fields.
 *
 * Returns: { inserted, updated, skipped, errors, results }
 *
 * Max 1 000 rows per call.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { employeeTraining } from '../../../db/schema.js';
import { and, eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { logAudit } from '../../../lib/audit.js';

const MAX_ROWS = 1000;

interface EmployeeTrainingImportRow {
  trainingId:      string;
  employeeName:    string;
  badgeNumber:     string;
  trainingType:    string;
  taskNumber?:     string;
  department?:     string;
  courseName?:     string;
  completionDate?: string;
  expiryDate?:     string;
  instructor?:     string;
  email?:          string;
}

interface RowResult {
  trainingId: string;
  status: 'inserted' | 'updated' | 'skipped' | 'error';
  message?: string;
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { rows } = req.body as { rows: EmployeeTrainingImportRow[] };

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
      const department     = raw.department?.toString().trim()     || null;
      const courseName     = raw.courseName?.toString().trim()     || null;
      const completionDate = raw.completionDate?.toString().trim() || null;
      const expiryDate     = raw.expiryDate?.toString().trim()     || null;
      const instructor     = raw.instructor?.toString().trim()     || null;
      const email          = raw.email?.toString().trim()          || null;

      if (!trainingId) {
        results.push({ trainingId: '(blank)', status: 'error', message: 'trainingId is required' });
        errors++; continue;
      }
      if (!employeeName) {
        results.push({ trainingId, status: 'error', message: 'employeeName is required' });
        errors++; continue;
      }
      if (!badgeNumber) {
        results.push({ trainingId, status: 'error', message: 'badgeNumber is required' });
        errors++; continue;
      }
      if (!trainingType) {
        results.push({ trainingId, status: 'error', message: 'trainingType is required' });
        errors++; continue;
      }

      try {
        const existing = await db
          .select({ id: employeeTraining.id })
          .from(employeeTraining)
          .where(and(
            eq(employeeTraining.tenantId, tenant.id),
            eq(employeeTraining.trainingId, trainingId),
          ));

        if (existing.length === 0) {
          await db.insert(employeeTraining).values({
            tenantId: tenant.id,
            trainingId,
            employeeName,
            badgeNumber,
            trainingType,
            taskNumber,
            department,
            courseName,
            completionDate,
            expiryDate,
            instructor,
            email,
            active: true,
          });
          results.push({ trainingId, status: 'inserted' });
          inserted++;
        } else {
          await db
            .update(employeeTraining)
            .set({ employeeName, badgeNumber, trainingType, taskNumber, department,
                   courseName, completionDate, expiryDate, instructor, email })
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
    res.status(500).json({ error: 'Bulk employee training import failed', message: String(err) });
  }
}
