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
 * Max 2 000 rows per call.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { tasks, taskRevHistory } from '../../../db/schema.js';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { logAudit } from '../../../lib/audit.js';

const MAX_ROWS = 2000;

interface TaskImportRow {
  taskNumber:   string;
  revLevel?:    string;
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

    // ── Normalise incoming rows ──────────────────────────────────────────────
    const normalised = rows
      .map((raw) => ({
        taskNumber:  raw.taskNumber?.toString().trim(),
        revLevel:    raw.revLevel?.toString().trim() || 'Rev A',
        description: raw.description?.toString().trim() || null,
      }))
      .filter((r) => !!r.taskNumber);

    const invalidCount = rows.length - normalised.length;

    // ── Fetch all existing tasks in ONE query ────────────────────────────────
    const taskNumbers = normalised.map((r) => r.taskNumber);
    const existing = taskNumbers.length > 0
      ? await db
          .select({ taskNumber: tasks.taskNumber, revLevel: tasks.revLevel })
          .from(tasks)
          .where(and(eq(tasks.tenantId, tenant.id), inArray(tasks.taskNumber, taskNumbers)))
      : [];

    const existingMap = new Map(existing.map((e) => [e.taskNumber, e.revLevel]));

    const toInsert = normalised.filter((r) => !existingMap.has(r.taskNumber));
    const toUpdate = normalised.filter((r) =>  existingMap.has(r.taskNumber));

    const results: RowResult[] = [];
    let inserted = 0, updated = 0, errors = 0;

    // ── Batch INSERT new tasks ───────────────────────────────────────────────
    if (toInsert.length > 0) {
      try {
        await db.insert(tasks).values(
          toInsert.map((r) => ({
            tenantId:    tenant.id,
            taskNumber:  r.taskNumber,
            revLevel:    r.revLevel,
            description: r.description,
            active:      1 as unknown as boolean,
          }))
        ).onDuplicateKeyUpdate({
          set: { revLevel: sql`VALUES(rev_level)`, description: sql`VALUES(description)` },
        });

        // Seed rev history for all new tasks in one batch
        await db.insert(taskRevHistory).values(
          toInsert.map((r) => ({
            tenantId:        tenant.id,
            taskNumber:      r.taskNumber,
            revLevel:        r.revLevel,
            effectiveFromSn: '0',
            changedBy:       'bulk-import',
          }))
        );

        for (const r of toInsert) {
          results.push({ taskNumber: r.taskNumber, status: 'inserted' });
          inserted++;
        }
      } catch (batchErr) {
        // Fall back to row-by-row so partial success is preserved
        for (const r of toInsert) {
          try {
            await db.insert(tasks).values({
              tenantId: tenant.id, taskNumber: r.taskNumber,
              revLevel: r.revLevel, description: r.description, active: 1 as unknown as boolean,
            }).onDuplicateKeyUpdate({
              set: { revLevel: sql`VALUES(rev_level)`, description: sql`VALUES(description)` },
            });
            await db.insert(taskRevHistory).values({
              tenantId: tenant.id, taskNumber: r.taskNumber,
              revLevel: r.revLevel, effectiveFromSn: '0', changedBy: 'bulk-import',
            });
            results.push({ taskNumber: r.taskNumber, status: 'inserted' });
            inserted++;
          } catch (rowErr) {
            results.push({ taskNumber: r.taskNumber, status: 'error', message: String(rowErr) });
            errors++;
          }
        }
      }
    }

    // ── UPDATE existing tasks (batch via individual updates) ─────────────────
    // Updates must be per-row because each may have a different revLevel/description.
    // We parallelise them to avoid sequential round-trips.
    const updatePromises = toUpdate.map(async (r) => {
      try {
        const prevRev = existingMap.get(r.taskNumber)!;
        await db
          .update(tasks)
          .set({ revLevel: r.revLevel, ...(r.description !== null ? { description: r.description } : {}) })
          .where(and(eq(tasks.tenantId, tenant.id), eq(tasks.taskNumber, r.taskNumber)));

        if (prevRev !== r.revLevel) {
          await db.insert(taskRevHistory).values({
            tenantId: tenant.id, taskNumber: r.taskNumber,
            revLevel: r.revLevel, effectiveFromSn: '0', changedBy: 'bulk-import',
          });
        }
        results.push({ taskNumber: r.taskNumber, status: 'updated' });
        updated++;
      } catch (rowErr) {
        results.push({ taskNumber: r.taskNumber, status: 'error', message: String(rowErr) });
        errors++;
      }
    });

    await Promise.all(updatePromises);

    // ── Invalid rows ─────────────────────────────────────────────────────────
    for (let i = 0; i < invalidCount; i++) {
      results.push({ taskNumber: '(blank)', status: 'error', message: 'taskNumber is required' });
      errors++;
    }

    logAudit(req, res, {
      action:     'BULK_IMPORT_TASKS',
      entityType: 'task',
      entityId:   'bulk',
      newValue:   { inserted, updated, errors, total: rows.length },
    });

    return res.json({ inserted, updated, skipped: 0, errors, results });
  } catch (err) {
    console.error('[import/tasks] Fatal:', err);
    return res.status(500).json({ error: 'Bulk task import failed', message: String(err) });
  }
}
