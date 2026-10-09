import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskPlanning } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

/**
 * PATCH /api/admin/registry/task-planning/:id
 * Update team and/or revLevel on a single task_planning row.
 * Used by the Admin Registry inline edit — the only manual write path
 * for team after the initial CSV baseline import.
 */
export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    if (!tenant) return res.status(401).json({ error: 'Unauthorized' });

    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    const { team, revLevel } = req.body as { team?: string; revLevel?: string };

    // At least one field must be provided
    if (team === undefined && revLevel === undefined) {
      return res.status(400).json({ error: 'Provide team and/or revLevel to update' });
    }

    // Build update object — only include fields that were sent
    const update: Record<string, string | null> = {};
    if (team !== undefined) update.team = team.trim() || null;
    if (revLevel !== undefined) update.revLevel = revLevel.trim() || null;

    const result = await db
      .update(taskPlanning)
      .set(update)
      .where(and(eq(taskPlanning.id, id), eq(taskPlanning.tenantId, tenant.id)));

    // affectedRows = 0 means the row doesn't exist or belongs to another tenant
    const affected = (result as unknown as { affectedRows?: number })[0]
      ? (result as unknown as [{ affectedRows: number }])[0].affectedRows
      : 1; // drizzle mysql2 returns [{affectedRows}] — guard for shape variance

    if (affected === 0) {
      return res.status(404).json({ error: 'Row not found' });
    }

    res.json({ ok: true, updated: update });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update task planning row', message: String(err) });
  }
}
