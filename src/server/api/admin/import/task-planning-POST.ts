/**
 * POST /api/admin/import/task-planning
 *
 * Bulk upsert task_planning baseline rows.
 * Each row MUST include aircraftNumber + taskNumber — the composite key.
 * The same taskNumber can exist under multiple aircraft (e.g. T-5001 on 1050 AND 1055).
 * Only writes planning fields (plannedHours, target, plannedProductivity, team).
 * Never touches actualHours, reworkHours, nonReworkHours, status, qaStatus, qaState,
 * or productivity — those are owned by the live tracker.
 *
 * Body: { rows: Array<{ aircraftNumber, taskNumber, team?, plannedHours?, target?, plannedProductivity? }> }
 * Returns: { inserted, updated, skipped, errors, results }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskPlanning } from '../../../db/schema.js';
import { and, eq, sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { logAudit } from '../../../lib/audit.js';

const MAX_ROWS = 2000;

interface PlanningRow {
  aircraftNumber?:      string; // optional — omit for template rows (aircraftNumber='')
  taskNumber:           string;
  revLevel?:            string; // per-aircraft rev override (e.g. "Rev B")
  team?:                string;
  plannedHours?:        string;
  target?:              string;
  plannedProductivity?: string;
  productLine?:         string; // e.g. "TF-200" — optional, null = unassigned
  estimatedHours?:      string | number; // optional decimal — dashboard use only
}

interface RowResult {
  key:      string;
  team?:    string | null;
  status:   'inserted' | 'updated' | 'skipped' | 'error';
  message?: string;
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { rows } = req.body as { rows: PlanningRow[] };

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'rows array required' });
    }
    if (rows.length > MAX_ROWS) {
      return res.status(400).json({ error: `Max ${MAX_ROWS} rows per import call` });
    }

    const results: RowResult[] = [];
    let inserted = 0, updated = 0, skipped = 0, errors = 0;

    for (const raw of rows) {
      // aircraftNumber is optional — blank means template row; stamped to aircraft later via Assign Product Structure
      const aircraftNumber      = raw.aircraftNumber?.toString().trim() || '';
      const taskNumber          = raw.taskNumber?.toString().trim();
      const revLevel            = raw.revLevel?.toString().trim() || null;
      const team                = raw.team?.toString().trim() || null;
      const plannedHours        = raw.plannedHours?.toString().trim() || '0:00:00';
      const target              = raw.target?.toString().trim() || '90.00%';
      const plannedProductivity = raw.plannedProductivity?.toString().trim() || null;
      const productLine         = raw.productLine?.toString().trim().toUpperCase() || null;
      const estimatedHoursRaw   = raw.estimatedHours != null ? String(raw.estimatedHours).trim() : null;
      const estimatedHours      = estimatedHoursRaw && !isNaN(parseFloat(estimatedHoursRaw))
        ? String(parseFloat(estimatedHoursRaw))
        : null;
      const key                 = `${aircraftNumber || '(template)'}::${taskNumber || '(blank)'}`;

      if (!taskNumber) {
        results.push({ key, status: 'error', message: 'taskNumber is required' });
        errors++;
        continue;
      }

      try {
        // Upsert on unique key (tenant_id, aircraft_number, task_number).
        // onDuplicateKeyUpdate is atomic — no SELECT+INSERT race condition.
        // Only planning fields are written; live tracker fields are never touched.
        const existing = await db
          .select({ id: taskPlanning.id })
          .from(taskPlanning)
          .where(and(
            eq(taskPlanning.tenantId,       tenant.id),
            eq(taskPlanning.aircraftNumber, aircraftNumber),
            eq(taskPlanning.taskNumber,     taskNumber),
          ));

        if (existing.length === 0) {
          await db.insert(taskPlanning).values({
            tenantId:            tenant.id,
            aircraftNumber,
            taskNumber,
            revLevel:            revLevel ?? null,
            team:                team ?? null,
            productLine:         productLine ?? null,
            plannedHours,
            target,
            plannedProductivity: plannedProductivity ?? null,
            estimatedHours:      estimatedHours as unknown as null,
          }).onDuplicateKeyUpdate({
            set: {
              revLevel:            sql`VALUES(rev_level)`,
              team:                sql`VALUES(team)`,
              productLine:         sql`VALUES(product_line)`,
              plannedHours:        sql`VALUES(planned_hours)`,
              target:              sql`VALUES(target)`,
              plannedProductivity: sql`VALUES(planned_productivity)`,
              estimatedHours:      sql`VALUES(estimated_hours)`,
            },
          });
          results.push({ key, team, status: 'inserted' });
          inserted++;
        } else {
          await db.update(taskPlanning)
            .set({
              revLevel:            revLevel ?? null,
              team:                team ?? null,
              productLine:         productLine ?? null,
              plannedHours,
              target,
              plannedProductivity: plannedProductivity ?? null,
              estimatedHours:      estimatedHours as unknown as null,
            })
            .where(and(
              eq(taskPlanning.tenantId,       tenant.id),
              eq(taskPlanning.aircraftNumber, aircraftNumber),
              eq(taskPlanning.taskNumber,     taskNumber),
            ));
          results.push({ key, team, status: 'updated' });
          updated++;
        }
      } catch (rowErr) {
        results.push({ key, status: 'error', message: String(rowErr) });
        errors++;
      }
    }

    logAudit(req, res, {
      action:     'BULK_IMPORT_TASK_PLANNING',
      entityType: 'task_planning',
      entityId:   'bulk',
      newValue:   { inserted, updated, skipped, errors, total: rows.length },
    });

    res.json({ inserted, updated, skipped, errors, results });
  } catch (err) {
    res.status(500).json({ error: 'Bulk task-planning import failed', message: String(err) });
  }
}
