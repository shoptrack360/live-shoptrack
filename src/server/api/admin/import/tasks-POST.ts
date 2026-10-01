/**
 * POST /api/admin/import/tasks
 *
 * Bulk upsert tasks + seed rev history in one shot.
 *
 * Body: { rows: Array<{ taskNumber, revLevel?, description? }> }
 *
 * Behaviour per row:
 *   - If the task does NOT exist → INSERT task + INSERT rev history seed row.
 *   - If the task ALREADY exists → UPDATE description/revLevel + INSERT a new
 *     rev history row only when the incoming revLevel differs from the stored one.
 *
 * Returns:
 *   { inserted, updated, skipped, errors, results: RowResult[] }
 *
 * Max 1 000 rows per call (client should chunk larger sets).
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { tasks, taskRevHistory } from '../../../db/schema.js';
import { and, eq, sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { logAudit } from '../../../lib/audit.js';

const MAX_ROWS = 1000;

interface TaskImportRow {
  taskNumber:  string;
  revLevel?:   string;
  description?: string;
}

interface RowResult {
  taskNumber: string;
  status: 'inserted' | 'updated' | 'skipped' | 'error';
  message?: string;
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { rows } = req.body as { rows: TaskImportRow[] };

    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ error: 'rows array required' });
    }
    if (rows.length > MAX_ROWS) {
      return res.status(400).json({ error: `Max ${MAX_ROWS} rows per import call` });
    }

    const results: RowResult[] = [];
    let inserted = 0, updated = 0, skipped = 0, errors = 0;

    for (const raw of rows) {
      const taskNumber  = raw.taskNumber?.toString().trim();
      const revLevel    = raw.revLevel?.toString().trim()    || 'Rev A';
      const description = raw.description?.toString().trim() || null;

      if (!taskNumber) {
        results.push({ taskNumber: '(blank)', status: 'error', message: 'taskNumber is required' });
        errors++;
        continue;
      }

      try {
        // Fetch existing row (if any) to detect rev change for history
        const existing = await db
          .select({ id: tasks.id, revLevel: tasks.revLevel })
          .from(tasks)
          .where(and(eq(tasks.tenantId, tenant.id), eq(tasks.taskNumber, taskNumber)));

        if (existing.length === 0) {
          // ── INSERT (upsert — unique constraint prevents duplicates) ──────────
          await db.insert(tasks).values({
            tenantId:    tenant.id,
            taskNumber,
            revLevel,
            description,
            active: true,
          }).onDuplicateKeyUpdate({
            set: { revLevel: sql`VALUES(rev_level)`, description: sql`VALUES(description)` },
          });

          // Seed rev history baseline row
          await db.insert(taskRevHistory).values({
            tenantId:        tenant.id,
            taskNumber,
            revLevel,
            effectiveFromSn: '0',
            changedBy:       'bulk-import',
          });

          results.push({ taskNumber, status: 'inserted' });
          inserted++;
        } else {
          // ── UPDATE ──────────────────────────────────────────────────────────
          const prevRev = existing[0].revLevel;
          await db
            .update(tasks)
            .set({ revLevel, description: description ?? undefined })
            .where(and(eq(tasks.tenantId, tenant.id), eq(tasks.taskNumber, taskNumber)));

          // Only add a rev history row if the rev actually changed
          if (prevRev !== revLevel) {
            await db.insert(taskRevHistory).values({
              tenantId:        tenant.id,
              taskNumber,
              revLevel,
              effectiveFromSn: '0',
              changedBy:       'bulk-import',
            });
          }

          results.push({ taskNumber, status: 'updated' });
          updated++;
        }
      } catch (rowErr) {
        results.push({ taskNumber, status: 'error', message: String(rowErr) });
        errors++;
      }
    }

    logAudit(req, res, {
      action:     'BULK_IMPORT_TASKS',
      entityType: 'task',
      entityId:   'bulk',
      newValue:   { inserted, updated, skipped, errors, total: rows.length },
    });

    res.json({ inserted, updated, skipped, errors, results });
  } catch (err) {
    res.status(500).json({ error: 'Bulk task import failed', message: String(err) });
  }
}
