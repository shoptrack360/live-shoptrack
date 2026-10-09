/**
 * GET /api/qa/queue
 *
 * Returns all records pending QA inspection across three sources:
 *  1. task_timesheets  — status=COMPLETE, qa_status=PENDING_QA
 *  2. wo_tracker       — status=COMPLETE, qa_status=PENDING_QA
 *  3. ncr_workflow     — currentStep=6, ncrStatus≠CLOSED (awaiting QA Step 6 sign-off)
 *  4. rec_ncr_forms    — currentStep=6, ncrStatus≠CLOSED (awaiting QA Step 6 sign-off)
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets, woTracker, ncrWorkflow, recNcrForms } from '../../../db/schema.js';
import { eq, and, ne } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(_req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    const [tasks, wos, ncrs, recNcrs] = await Promise.all([
      db
        .select()
        .from(taskTimesheets)
        .where(and(
          eq(taskTimesheets.tenantId, tenant.id),
          eq(taskTimesheets.status, 'COMPLETE'),
          eq(taskTimesheets.qaStatus, 'PENDING_QA'),
        ))
        .orderBy(taskTimesheets.dateTimeOut),

      db
        .select()
        .from(woTracker)
        .where(and(
          eq(woTracker.tenantId, tenant.id),
          eq(woTracker.status, 'COMPLETE'),
          eq(woTracker.qaStatus, 'PENDING_QA'),
        ))
        .orderBy(woTracker.dateTimeOut),

      db
        .select()
        .from(ncrWorkflow)
        .where(and(
          eq(ncrWorkflow.tenantId, tenant.id),
          eq(ncrWorkflow.currentStep, 6),
          ne(ncrWorkflow.ncrStatus, 'CLOSED'),
        ))
        .orderBy(ncrWorkflow.createdAt),

      db
        .select()
        .from(recNcrForms)
        .where(and(
          eq(recNcrForms.tenantId, tenant.id),
          eq(recNcrForms.currentStep, 6),
          ne(recNcrForms.ncrStatus, 'CLOSED'),
        ))
        .orderBy(recNcrForms.createdAt),
    ]);

    const taskItems = tasks.map((r) => ({
      source: 'TASK' as const,
      id: r.id,
      logId: r.logId,
      name: r.name,
      stampNumber: r.stampNumber,
      aircraftSN: r.aircraftNumber,
      taskNumber: r.taskNumber,
      workOrderNumber: r.workOrder ?? null,
      stepNumber: null,
      ncrNumber: null,
      rework: r.rework,
      dateTimeIn: r.dateTimeIn,
      dateTimeOut: r.dateTimeOut,
      totalHours: r.totalHours,
      qaStatus: r.qaStatus,
    }));

    const woItems = wos.map((r) => ({
      source: 'WO_STEP' as const,
      id: r.id,
      logId: r.logId,
      name: r.name,
      stampNumber: r.stampNumber,
      aircraftSN: r.aircraftSN ?? null,
      taskNumber: null,
      workOrderNumber: r.workOrderNumber,
      stepNumber: r.stepNumber,
      ncrNumber: null,
      rework: r.rework,
      dateTimeIn: r.dateTimeIn,
      dateTimeOut: r.dateTimeOut,
      totalHours: r.totalHours,
      qaStatus: r.qaStatus,
    }));

    const ncrItems = ncrs.map((r) => ({
      source: 'NCR' as const,
      id: r.id,
      logId: r.ncrNumber,
      name: r.initiatedBy,
      stampNumber: r.techStamp ?? '',
      aircraftSN: r.aircraftSN,
      taskNumber: r.taskNumber,
      workOrderNumber: r.workOrder ?? null,
      stepNumber: '6',
      ncrNumber: r.ncrNumber,
      rework: false,
      dateTimeIn: r.createdAt,
      dateTimeOut: r.step5SignedAt ?? null,
      totalHours: null,
      qaStatus: 'PENDING_QA',
    }));

    const recNcrItems = recNcrs.map((r) => ({
      source: 'REC_NCR' as const,
      id: r.id,
      logId: r.recNcrNumber,
      name: r.initiatedBy,
      stampNumber: r.techStamp ?? '',
      aircraftSN: null,
      taskNumber: null,
      workOrderNumber: r.poNumber,
      stepNumber: '6',
      ncrNumber: r.recNcrNumber,
      rework: false,
      dateTimeIn: r.createdAt,
      dateTimeOut: r.step5SignedAt ?? null,
      totalHours: null,
      qaStatus: 'PENDING_QA',
      // Rec NCR detail fields — needed by the inspection modal
      poNumber: r.poNumber,
      kitNumber: r.kitNumber,
      partNumber: r.partNumber,
      partDescription: r.partDescription ?? null,
      ncType: r.ncType ?? null,
      severity: r.severity ?? null,
      disposition: r.disposition ?? null,
    }));

    return res.json([...taskItems, ...woItems, ...ncrItems, ...recNcrItems]);
  } catch (err) {
    return res.status(500).json({ error: 'Queue fetch failed', message: String(err) });
  }
}
