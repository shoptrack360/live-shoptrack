import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskPlanning } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

/**
 * PATCH /api/admin/registry/task-planning/:id
 *
 * Two modes:
 *
 * 1. Single-row correction (default)
 *    Body: { team?, revLevel? }
 *    Updates only the row with the given :id.
 *
 * 2. S/N-effect propagation
 *    Body: { team?, revLevel?, applyFromSn: true, taskNumber: string, fromSn: string }
 *    Updates every task_planning row for the given taskNumber where
 *    aircraftNumber >= fromSn (numeric comparison), scoped to the tenant.
 *    This is the correct implementation of the S/N effect rule:
 *    a sequence change at S/N X applies to X and every subsequent S/N
 *    until a new change is recorded.
 */
export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    if (!tenant) return res.status(401).json({ error: 'Unauthorized' });

    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    const { team, revLevel, applyFromSn, taskNumber, fromSn } = req.body as {
      team?: string;
      revLevel?: string;
      applyFromSn?: boolean;
      taskNumber?: string;
      fromSn?: string;
    };

    // At least one field must be provided
    if (team === undefined && revLevel === undefined) {
      return res.status(400).json({ error: 'Provide team and/or revLevel to update' });
    }

    // Build update object — only include fields that were sent
    const update: Record<string, string | null> = {};
    if (team !== undefined) update.team = team.trim() || null;
    if (revLevel !== undefined) update.revLevel = revLevel.trim() || null;

    // ── Mode 2: S/N-effect propagation ────────────────────────────────────────
    if (applyFromSn === true) {
      if (!taskNumber || !fromSn) {
        return res.status(400).json({ error: 'applyFromSn requires taskNumber and fromSn' });
      }

      const fromSnNum = parseFloat(fromSn);
      if (isNaN(fromSnNum)) {
        return res.status(400).json({ error: 'fromSn must be a numeric S/N value' });
      }

      // Fetch all rows for this task under this tenant so we can do
      // numeric comparison on aircraftNumber (stored as varchar).
      const allRows = await db
        .select({ id: taskPlanning.id, aircraftNumber: taskPlanning.aircraftNumber })
        .from(taskPlanning)
        .where(
          and(
            eq(taskPlanning.tenantId, tenant.id),
            eq(taskPlanning.taskNumber, taskNumber)
          )
        );

      // Filter to rows where aircraftNumber >= fromSn numerically
      const targetIds = allRows
        .filter((r) => {
          const n = parseFloat(r.aircraftNumber);
          return !isNaN(n) && n >= fromSnNum;
        })
        .map((r) => r.id);

      if (targetIds.length === 0) {
        return res.status(404).json({ error: 'No rows found at or after the specified S/N' });
      }

      // Update each qualifying row individually (Drizzle inArray guard)
      for (const rowId of targetIds) {
        await db
          .update(taskPlanning)
          .set(update)
          .where(and(eq(taskPlanning.id, rowId), eq(taskPlanning.tenantId, tenant.id)));
      }

      return res.json({ ok: true, updated: update, affectedRows: targetIds.length });
    }

    // ── Mode 1: Single-row correction ─────────────────────────────────────────
    await db
      .update(taskPlanning)
      .set(update)
      .where(and(eq(taskPlanning.id, id), eq(taskPlanning.tenantId, tenant.id)));

    res.json({ ok: true, updated: update, affectedRows: 1 });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update task planning row', message: String(err) });
  }
}
