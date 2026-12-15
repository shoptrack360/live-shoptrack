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
import { and, eq, desc } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { logAudit } from '../../../lib/audit.js';

/**
 * Scan existing training IDs for the tenant and return the next sequence
 * number for the given prefix (e.g. "TRN" → finds max TRN-NNNN → returns N+1).
 */
async function getNextSeq(tenantId: number, prefix: string): Promise<number> {
  const rows = await db
    .select({ trainingId: employeeTraining.trainingId })
    .from(employeeTraining)
    .where(eq(employeeTraining.tenantId, tenantId))
    .orderBy(desc(employeeTraining.id));

  // eslint-disable-next-line security/detect-non-literal-regexp
  const pattern = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(\\d+)$`, 'i');
  let max = 0;
  for (const r of rows) {
    const m = r.trainingId?.match(pattern);
    if (m) { const n = parseInt(m[1], 10); if (n > max) max = n; }
  }
  return max + 1;
}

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

    // Pre-compute the next auto-ID sequence once for this import batch,
    // then increment in-memory for each row that needs a generated ID.
    const AUTO_PREFIX = 'TRN';
    let autoSeq = await getNextSeq(tenant.id, AUTO_PREFIX);

    for (const raw of rows) {
      let trainingId       = raw.trainingId?.toString().trim();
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

      // Skip completely blank rows
      if (!trainingId && !employeeName && !badgeNumber && !trainingType) {
        skipped++;
        results.push({ trainingId: '(blank)', status: 'skipped', message: 'No training data — row skipped' });
        continue;
      }
      // Skip rows missing required employee fields (name, badge, type)
      if (!employeeName || !badgeNumber || !trainingType) {
        skipped++;
        results.push({ trainingId: trainingId || '(blank)', status: 'skipped', message: 'Incomplete row — employeeName, badgeNumber, trainingType are required' });
        continue;
      }
      // Auto-generate Training ID if the client left it blank
      if (!trainingId) {
        trainingId = `${AUTO_PREFIX}-${String(autoSeq).padStart(4, '0')}`;
        autoSeq++;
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
