import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { woTemplates, woSteps, qaInspections } from '../../../db/schema.js';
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
    // mode=all: return ALL steps with their approval status (used by WO Tracker for MFG WOs)
    // mode=next (default): return only the next available step (sequential gate)
    const mode = (req.query.mode as string | undefined) ?? 'next';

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

    // Find steps already QA-APPROVED for this WO.
    // Source of truth: qaInspections with result='APPROVED' and inspectionType='WO_STEP'.
    // This covers ALL three approval paths:
    //   1. QA Tracker INSPECT button → writes qaInspections directly
    //   2. WO Planning page Section 5/6 sign-off → writes qaInspections (see sign PUT)
    //   3. Legacy: woTracker.qaStatus (kept for backward compat but not the primary source)
    const approvedRows = await db
      .select({ stepNumber: qaInspections.stepNumber })
      .from(qaInspections)
      .where(
        and(
          eq(qaInspections.tenantId, tenant.id),
          eq(qaInspections.inspectionType, 'WO_STEP'),
          eq(qaInspections.workOrderNumber, workOrder),
          eq(qaInspections.result, 'APPROVED'),
        ),
      );

    const approvedSteps = new Set(
      approvedRows.map(r => r.stepNumber).filter((v): v is string => !!v)
    );

    // Sequencing rule: a step is only available if ALL prior steps are approved.
    // Step 1 is always available (no prior steps).
    // Step N is available only if steps 1…N-1 are all in approvedSteps.
    // Steps that are already approved are excluded (they drop off the dropdown).
    const sortedSteps = [...allSteps].sort((a, b) => a.seq - b.seq);

    if (mode === 'all') {
      // Return ALL steps with approval status AND sequential availability.
      // A step is "available" (clickable for tech stamp) only when ALL prior steps
      // are QA-approved — same gate as mode=next, but we return every step so the
      // grid can show approved (✓), available (clickable), and locked (greyed) states.
      const allAvailable = sortedSteps.map(s => {
        const isApproved = approvedSteps.has(String(s.seq));
        const priorSteps = sortedSteps.filter(p => p.seq < s.seq);
        const allPriorApproved = priorSteps.every(p => approvedSteps.has(String(p.seq)));
        // Step 1 is always available (no prior steps). Others need all prior approved.
        const isAvailable = !isApproved && allPriorApproved;
        return {
          seq: s.seq,
          label: `Step ${s.seq}${s.description ? ` — ${s.description}` : ''}`,
          value: String(s.seq),
          approved: isApproved,
          available: isAvailable,
        };
      });
      return res.json({ steps: allAvailable });
    }

    const available: { seq: number; label: string; value: string }[] = [];
    for (const s of sortedSteps) {
      if (approvedSteps.has(String(s.seq))) continue; // already approved — drop off

      // Check all prior steps are approved
      const priorSteps = sortedSteps.filter(p => p.seq < s.seq);
      const allPriorApproved = priorSteps.every(p => approvedSteps.has(String(p.seq)));

      if (allPriorApproved) {
        available.push({
          seq: s.seq,
          label: `Step ${s.seq}${s.description ? ` — ${s.description}` : ''}`,
          value: String(s.seq),
        });
        // Only expose the NEXT open step — stop after the first unapproved step
        // so techs cannot jump ahead in sequence.
        break;
      }
    }

    return res.json({ steps: available });
  } catch (err) {
    return res.status(500).json({ error: 'Failed to fetch WO steps', message: String(err) });
  }
}
