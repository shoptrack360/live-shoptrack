/**
 * POST /api/admin/import/task-planning
 *
 * Bulk upsert task planning baselines (G-Dash + Pulse-Dash source).
 * Client supplies the planned hours and targets per aircraft × task × team.
 * Actual hours, productivity, status, and QA fields are system-managed.
 *
 * Body: { rows: Array<{ aircraftNumber, taskNumber, team, plannedHours, target, plannedProductivity? }> }
 *
 * Behaviour per row:
 *   - If aircraft × task combination does NOT exist → INSERT with system defaults for actuals.
 *   - If aircraft × task combination ALREADY exists → UPDATE planning fields only
 *     (plannedHours, target, plannedProductivity, team). Never overwrites actuals.
 *
 * Returns: { inserted, updated, skipped, errors, results }
 *
 * Max 2 000 rows per call.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { taskPlanning } from '../../../db/schema.js';
import { and, eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { logAudit } from '../../../lib/audit.js';

const MAX_ROWS = 2000;

interface TaskPlanningImportRow {
  aircraftNumber:      string;
  taskNumber:          string;
  team:                string;
  plannedHours:        string;   // HH:MM:SS  e.g. "120:00:00"
  target:              string;   // e.g. "90.00%" or "90"
  plannedProductivity?: string;  // e.g. "85.00%" or "85"
}

interface RowResult {
  key:    string; // "aircraftNumber|taskNumber"
  status: 'inserted' | 'updated' | 'skipped' | 'error';
  message?: string;
}

/** Normalise target/productivity values → always stored with % suffix */
function normalisePct(raw: string | undefined): string | null {
  if (!raw?.trim()) return null;
  const s = raw.trim();
  return s.endsWith('%') ? s : `${s}%`;
}

/** Validate HH:MM:SS — accepts bare numbers too (treated as hours) */
function normaliseHours(raw: string): string {
  const s = raw.trim();
  if (!s) return '0:00:00';
  // Already HH:MM:SS
  if (/^\d+:\d{2}:\d{2}$/.test(s)) return s;
  // Bare number → treat as whole hours
  if (/^\d+(\.\d+)?$/.test(s)) {
    const h = Math.floor(parseFloat(s));
    return `${h}:00:00`;
  }
  return s; // pass through — DB will store as-is
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { rows } = req.body as { rows: TaskPlanningImportRow[] };

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'rows array required' });
    }
    if (rows.length > MAX_ROWS) {
      return res.status(400).json({ error: `Max ${MAX_ROWS} rows per import call` });
    }

    const results: RowResult[] = [];
    let inserted = 0, updated = 0, skipped = 0, errors = 0;

    for (const raw of rows) {
      const aircraftNumber = raw.aircraftNumber?.toString().trim();
      const taskNumber     = raw.taskNumber?.toString().trim();
      const team           = raw.team?.toString().trim() || null;
      const plannedHours   = normaliseHours(raw.plannedHours?.toString() ?? '');
      const target         = normalisePct(raw.target?.toString()) ?? '90.00%';
      const plannedProd    = normalisePct(raw.plannedProductivity?.toString()) ?? null;
      const key            = `${aircraftNumber}|${taskNumber}`;

      if (!aircraftNumber) {
        results.push({ key, status: 'error', message: 'aircraftNumber is required' });
        errors++; continue;
      }
      if (!taskNumber) {
        results.push({ key, status: 'error', message: 'taskNumber is required' });
        errors++; continue;
      }

      try {
        const existing = await db
          .select({ id: taskPlanning.id })
          .from(taskPlanning)
          .where(and(
            eq(taskPlanning.tenantId, tenant.id),
            eq(taskPlanning.aircraftNumber, aircraftNumber),
            eq(taskPlanning.taskNumber, taskNumber),
          ));

        if (existing.length === 0) {
          await db.insert(taskPlanning).values({
            tenantId:            tenant.id,
            aircraftNumber,
            taskNumber,
            team:                team ?? undefined,
            plannedHours,
            target,
            plannedProductivity: plannedProd ?? undefined,
            // Actuals default to system values — never set by import
          });
          results.push({ key, status: 'inserted' });
          inserted++;
        } else {
          await db
            .update(taskPlanning)
            .set({
              team:                team ?? undefined,
              plannedHours,
              target,
              plannedProductivity: plannedProd ?? undefined,
            })
            .where(and(
              eq(taskPlanning.tenantId, tenant.id),
              eq(taskPlanning.aircraftNumber, aircraftNumber),
              eq(taskPlanning.taskNumber, taskNumber),
            ));
          results.push({ key, status: 'updated' });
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
    res.status(500).json({ error: 'Bulk task planning import failed', message: String(err) });
  }
}
