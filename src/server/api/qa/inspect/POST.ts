/**
 * POST /api/qa/inspect
 * Submit a QA inspection result (APPROVED or REJECTED).
 * Updates qa_status on the source record and writes a qa_inspections row.
 *
 * Body:
 *   inspectorName    string
 *   inspectorStamp   string
 *   inspectionType   'TASK' | 'WO_STEP'
 *   sourceId         number  (id of the task_timesheets or wo_tracker row)
 *   result           'APPROVED' | 'REJECTED'
 *   ncrRequired      boolean
 *   ncrType          'SHOP' | 'RECEIVING' | null
 *   notes            string (optional)
 *   photoUrl         string (optional) — URL from /api/qa/inspect/photo upload
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { taskTimesheets, woTracker, qaInspections } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

function generateInspectionId(): string {
  const now = new Date();
  const ts = now.toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  const rand = Math.floor(Math.random() * 9000) + 1000;
  return `QA-${ts}-${rand}`;
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const {
      inspectorName,
      inspectorStamp,
      inspectionType,
      sourceId,
      result,
      ncrRequired,
      ncrType,
      notes,
      photoUrl,
    } = req.body as {
      inspectorName: string;
      inspectorStamp: string;
      inspectionType: 'TASK' | 'WO_STEP';
      sourceId: number;
      result: 'APPROVED' | 'REJECTED';
      ncrRequired: boolean;
      ncrType?: 'SHOP' | 'RECEIVING' | null;
      notes?: string;
      photoUrl?: string | null;
    };

    if (!inspectorName || !inspectorStamp || !inspectionType || !sourceId || !result) {
      return res.status(400).json({ error: 'Missing required fields' });
    }
    if (!['TASK', 'WO_STEP'].includes(inspectionType)) {
      return res.status(400).json({ error: 'inspectionType must be TASK or WO_STEP' });
    }
    if (!['APPROVED', 'REJECTED'].includes(result)) {
      return res.status(400).json({ error: 'result must be APPROVED or REJECTED' });
    }

    const newQaStatus = result === 'APPROVED' ? 'APPROVED' : 'REJECTED';

    // ── Fetch source row to capture identifiers for qa_inspections ─────────
    let aircraftSN: string | null = null;
    let taskNumber: string | null = null;
    let workOrderNumber: string | null = null;
    let stepNumber: string | null = null;

    if (inspectionType === 'TASK') {
      const [row] = await db.select().from(taskTimesheets).where(eq(taskTimesheets.id, sourceId)).limit(1);
      if (!row) return res.status(404).json({ error: 'Task record not found' });
      aircraftSN = row.aircraftNumber;
      taskNumber = row.taskNumber;
      workOrderNumber = row.workOrder ?? null;

      await db.update(taskTimesheets)
        .set({ qaStatus: newQaStatus })
        .where(eq(taskTimesheets.id, sourceId));
    } else {
      const [row] = await db.select().from(woTracker).where(eq(woTracker.id, sourceId)).limit(1);
      if (!row) return res.status(404).json({ error: 'WO record not found' });
      aircraftSN = row.aircraftSN ?? null;
      workOrderNumber = row.workOrderNumber;
      stepNumber = row.stepNumber;

      await db.update(woTracker)
        .set({ qaStatus: newQaStatus })
        .where(eq(woTracker.id, sourceId));
    }

    // ── Write qa_inspections record ────────────────────────────────────────
    const inspectionId = generateInspectionId();
    await db.insert(qaInspections).values({
      tenantId: tenant.id,
      inspectionId,
      inspectorName: String(inspectorName).trim(),
      inspectorStamp: String(inspectorStamp).trim(),
      inspectionType,
      aircraftSN,
      taskNumber,
      workOrderNumber,
      stepNumber,
      result,
      ncrRequired: Boolean(ncrRequired),
      ncrType: ncrRequired && ncrType ? ncrType : null,
      notes: notes ? String(notes).trim() : null,
      photoUrl: photoUrl ? String(photoUrl).trim() : null,
    });

    return res.status(201).json({
      ok: true,
      inspectionId,
      result,
      ncrRequired: Boolean(ncrRequired),
      ncrType: ncrRequired && ncrType ? ncrType : null,
    });
  } catch (err) {
    return res.status(500).json({ error: 'Inspection submit failed', message: String(err) });
  }
}
