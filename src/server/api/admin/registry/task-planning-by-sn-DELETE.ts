/**
 * DELETE /api/admin/registry/task-planning/by-sn/:sn
 *
 * Deletes ALL task_planning rows for a given aircraft S/N within the tenant.
 * Used to cleanly remove test/demo S/Ns before re-importing real data.
 */

import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { taskPlanning } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    if (!tenant) return res.status(401).json({ error: 'Unauthorized' });

    // Allow empty string to target template rows (aircraftNumber = '')
    const sn = req.params.sn === '__blank__' ? '' : String(req.params.sn || '').trim();

    // Count first so we can report how many rows were removed
    const existing = await db
      .select({ id: taskPlanning.id })
      .from(taskPlanning)
      .where(and(eq(taskPlanning.tenantId, tenant.id), eq(taskPlanning.aircraftNumber, sn)));

    if (existing.length === 0) {
      return res.status(404).json({ error: `No task planning rows found for S/N ${sn}` });
    }

    await db
      .delete(taskPlanning)
      .where(and(eq(taskPlanning.tenantId, tenant.id), eq(taskPlanning.aircraftNumber, sn)));

    res.json({ ok: true, deleted: existing.length, aircraftNumber: sn });
  } catch (err) {
    console.error('[task-planning-by-sn-DELETE] Error:', err);
    res.status(500).json({ error: 'Failed to delete task planning rows', message: String(err) });
  }
}
