/**
 * PATCH /api/wo-template/steps/:id
 * Updates any subset of fields on a wo_steps row.
 * Body: { title?, description?, team?, estimatedHours?, status?, assignedTo?, notes?, stepNumber? }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { woSteps } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    const id = Number(req.params.id);
    if (!id) return res.status(400).json({ error: 'Step id is required' });

    const { title, description, team, estimatedHours, status, assignedTo, notes, stepNumber } = req.body as {
      title?: string;
      description?: string;
      team?: string;
      estimatedHours?: number;
      status?: string;
      assignedTo?: string;
      notes?: string;
      stepNumber?: number;
    };

    const update: Record<string, unknown> = { updatedAt: new Date() };
    if (title !== undefined)          update.title = title.trim();
    if (description !== undefined)    update.description = description?.trim() || null;
    if (team !== undefined)           update.team = team?.trim() || null;
    if (estimatedHours !== undefined) update.estimatedHours = estimatedHours;
    if (status !== undefined)         update.status = status;
    if (assignedTo !== undefined)     update.assignedTo = assignedTo?.trim() || null;
    if (notes !== undefined)          update.notes = notes?.trim() || null;
    if (stepNumber !== undefined)     update.stepNumber = stepNumber;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (db.update(woSteps) as any).set(update).where(eq(woSteps.id, id));

    // Audit log (non-fatal)
    try {
      const { sql } = await import('drizzle-orm');
      await db.execute(
        sql`INSERT INTO audit_log (tenant_id, username, action, entity_type, entity_id, new_value)
            VALUES (${tenant.id}, ${'system'}, ${'WO_STEP_UPDATE'}, ${'wo_steps'}, ${String(id)}, ${JSON.stringify(update)})`
      );
    } catch { /* non-fatal */ }

    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to update WO step', message: String(err) });
  }
}
