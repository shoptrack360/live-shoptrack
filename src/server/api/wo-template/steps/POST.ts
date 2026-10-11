/**
 * POST /api/wo-template/steps
 * Adds a new planning step to a WO. Auto-assigns stepNumber as MAX+1.
 * Body: { woId, title, description?, team?, estimatedHours?, assignedTo?, notes? }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { woSteps } from '../../../db/schema.js';
import { eq, and, max } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    const { woId, title, description, team, estimatedHours, assignedTo, notes } = req.body as {
      woId: number;
      title: string;
      description?: string;
      team?: string;
      estimatedHours?: number;
      assignedTo?: string;
      notes?: string;
    };

    if (!woId || !title?.trim()) {
      return res.status(400).json({ error: 'woId and title are required' });
    }

    const maxResult = await db
      .select({ maxStep: max(woSteps.stepNumber) })
      .from(woSteps)
      .where(and(eq(woSteps.woId, woId), eq(woSteps.tenantId, tenant.id)));

    const nextStep = (maxResult[0]?.maxStep ?? 0) + 1;

    await db.insert(woSteps).values({
      woId,
      stepNumber: nextStep,
      title: title.trim(),
      description: description?.trim() || null,
      team: team?.trim() || null,
      estimatedHours: estimatedHours ?? null,
      status: 'planned',
      assignedTo: assignedTo?.trim() || null,
      notes: notes?.trim() || null,
      tenantId: tenant.id,
    });

    const rows = await db
      .select()
      .from(woSteps)
      .where(and(eq(woSteps.woId, woId), eq(woSteps.tenantId, tenant.id), eq(woSteps.stepNumber, nextStep)));

    return res.status(201).json({ record: rows[0] ?? null });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to add WO step', message: String(err) });
  }
}
