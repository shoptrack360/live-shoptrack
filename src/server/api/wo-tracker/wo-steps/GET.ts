import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { woTemplates, woSteps, woTracker } from '../../../db/schema.js';
import { eq, and, or, asc } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

interface PlannedStep {
  seq: number;
  description: string;
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const workOrder = (req.query.workOrder as string | undefined)?.trim();

    if (!workOrder) {
      return res.status(400).json({ error: 'workOrder query param required' });
    }

    // Match by woNumber (MRO-xxxx) OR workOrderNumber (production WOs)
    const [wo] = await db
      .select({ plannedSteps: woTemplates.plannedSteps, woNumber: woTemplates.woNumber, id: woTemplates.id })
      .from(woTemplates)
      .where(
        and(
          eq(woTemplates.tenantId, tenant.id),
          or(
            eq(woTemplates.woNumber, workOrder),
            eq(woTemplates.workOrderNumber, workOrder),
          ),
        ),
      )
      .limit(1);

    if (!wo) {
      return res.json({ steps: [] });
    }

    // Try plannedSteps JSON first; fall back to wo_steps table (newer system)
    let allSteps: PlannedStep[] = [];
    try {
      allSteps = JSON.parse(wo.plannedSteps ?? '[]') as PlannedStep[];
    } catch {
      allSteps = [];
    }

    if (allSteps.length === 0) {
      // Fall back to wo_steps table rows for this WO
      const woStepRows = await db
        .select({ stepNumber: woSteps.stepNumber, description: woSteps.description })
        .from(woSteps)
        .where(and(eq(woSteps.tenantId, tenant.id), eq(woSteps.woId, wo.id)))
        .orderBy(asc(woSteps.stepNumber));

      allSteps = woStepRows.map(r => ({ seq: r.stepNumber, description: r.description ?? '' }));
    }

    if (allSteps.length === 0) {
      return res.json({ steps: [] });
    }

    // Find steps already APPROVED for this WO
    const approvedRows = await db
      .select({ stepNumber: woTracker.stepNumber })
      .from(woTracker)
      .where(
        and(
          eq(woTracker.tenantId, tenant.id),
          eq(woTracker.workOrderNumber, workOrder),
          eq(woTracker.qaStatus, 'APPROVED'),
        ),
      );

    const approvedSteps = new Set(approvedRows.map(r => r.stepNumber));

    const available = allSteps
      .filter(s => !approvedSteps.has(String(s.seq)))
      .map(s => ({
        seq: s.seq,
        label: `Step ${s.seq}${s.description ? ` — ${s.description}` : ''}`,
        value: String(s.seq),
      }));

    return res.json({ steps: available });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch WO steps', message: String(err) });
  }
}
