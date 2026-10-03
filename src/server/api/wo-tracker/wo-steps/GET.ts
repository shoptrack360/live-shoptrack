import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { woTemplates, woTracker } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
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

    // 1. Fetch the WO template to get plannedSteps JSON
    const [wo] = await db
      .select({ plannedSteps: woTemplates.plannedSteps })
      .from(woTemplates)
      .where(
        and(
          eq(woTemplates.tenantId, tenant.id),
          eq(woTemplates.workOrderNumber, workOrder),
        ),
      )
      .limit(1);

    if (!wo) {
      // WO exists in work_orders but has no template yet — return empty
      return res.json({ steps: [] });
    }

    let allSteps: PlannedStep[] = [];
    try {
      allSteps = JSON.parse(wo.plannedSteps ?? '[]') as PlannedStep[];
    } catch {
      allSteps = [];
    }

    if (allSteps.length === 0) {
      return res.json({ steps: [] });
    }

    // 2. Find steps already APPROVED for this WO (QA approved = qaStatus 'APPROVED')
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

    // 3. Return steps not yet fully approved, in seq order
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
