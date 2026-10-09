/**
 * GET /api/qa/search
 * Search COMPLETE records by:
 *   type=TASK      — aircraftSN and/or taskNumber
 *   type=WO_STEP   — workOrderNumber and/or stepNumber
 *   type=REC_NCR   — poNumber and/or kitNumber and/or partNumber
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets, woTracker, recNcrForms } from '../../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { type, aircraftSN, taskNumber, workOrderNumber, stepNumber, poNumber, kitNumber, partNumber } =
      req.query as Record<string, string>;

    if (type === 'TASK') {
      if (!aircraftSN && !taskNumber) {
        return res.status(400).json({ error: 'Provide aircraftSN and/or taskNumber' });
      }
      const conditions = [eq(taskTimesheets.tenantId, tenant.id), eq(taskTimesheets.status, 'COMPLETE')];
      if (aircraftSN) conditions.push(eq(taskTimesheets.aircraftNumber, aircraftSN.trim()));
      if (taskNumber) conditions.push(eq(taskTimesheets.taskNumber, taskNumber.trim()));

      const rows = await db
        .select()
        .from(taskTimesheets)
        .where(and(...conditions))
        .orderBy(taskTimesheets.dateTimeOut);

      return res.json(rows.map((r) => ({
        source: 'TASK' as const,
        id: r.id, logId: r.logId, name: r.name, stampNumber: r.stampNumber,
        aircraftSN: r.aircraftNumber, taskNumber: r.taskNumber,
        workOrderNumber: r.workOrder ?? null, stepNumber: null, ncrNumber: null,
        rework: r.rework, dateTimeIn: r.dateTimeIn, dateTimeOut: r.dateTimeOut,
        totalHours: r.totalHours, qaStatus: r.qaStatus,
      })));
    }

    if (type === 'WO_STEP') {
      if (!workOrderNumber && !stepNumber) {
        return res.status(400).json({ error: 'Provide workOrderNumber and/or stepNumber' });
      }
      const conditions = [eq(woTracker.tenantId, tenant.id), eq(woTracker.status, 'COMPLETE')];
      if (workOrderNumber) conditions.push(eq(woTracker.workOrderNumber, workOrderNumber.trim()));
      if (stepNumber) conditions.push(eq(woTracker.stepNumber, stepNumber.trim()));

      const rows = await db
        .select()
        .from(woTracker)
        .where(and(...conditions))
        .orderBy(woTracker.dateTimeOut);

      return res.json(rows.map((r) => ({
        source: 'WO_STEP' as const,
        id: r.id, logId: r.logId, name: r.name, stampNumber: r.stampNumber,
        aircraftSN: r.aircraftSN ?? null, taskNumber: null, ncrNumber: null,
        workOrderNumber: r.workOrderNumber, stepNumber: r.stepNumber,
        rework: r.rework, dateTimeIn: r.dateTimeIn, dateTimeOut: r.dateTimeOut,
        totalHours: r.totalHours, qaStatus: r.qaStatus,
      })));
    }

    if (type === 'REC_NCR') {
      if (!poNumber && !kitNumber && !partNumber) {
        return res.status(400).json({ error: 'Provide at least one of: poNumber, kitNumber, partNumber' });
      }
      const conditions = [eq(recNcrForms.tenantId, tenant.id)];
      if (poNumber) conditions.push(eq(recNcrForms.poNumber, poNumber.trim()));
      if (kitNumber) conditions.push(eq(recNcrForms.kitNumber, kitNumber.trim()));
      if (partNumber) conditions.push(eq(recNcrForms.partNumber, partNumber.trim()));

      const rows = await db
        .select()
        .from(recNcrForms)
        .where(and(...conditions))
        .orderBy(recNcrForms.createdAt);

      return res.json(rows.map((r) => ({
        source: 'REC_NCR' as const,
        id: r.id,
        logId: r.recNcrNumber,
        name: r.initiatedBy,
        stampNumber: r.techStamp ?? '',
        aircraftSN: null,
        taskNumber: null,
        workOrderNumber: r.poNumber,
        stepNumber: String(r.currentStep),
        ncrNumber: r.recNcrNumber,
        rework: false,
        dateTimeIn: r.createdAt,
        dateTimeOut: r.step5SignedAt ?? null,
        totalHours: null,
        qaStatus: r.ncrStatus,
        // Rec NCR specific fields surfaced for the modal
        poNumber: r.poNumber,
        kitNumber: r.kitNumber,
        partNumber: r.partNumber,
        partDescription: r.partDescription ?? null,
        ncType: r.ncType ?? null,
        severity: r.severity ?? null,
        disposition: r.disposition ?? null,
      })));
    }

    return res.status(400).json({ error: 'type must be TASK, WO_STEP, or REC_NCR' });
  } catch (err) {
    return res.status(500).json({ error: 'Search failed', message: String(err) });
  }
}
