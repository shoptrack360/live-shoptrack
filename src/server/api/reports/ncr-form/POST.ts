import type { Request, Response } from 'express';
import { db } from '../../../db/client.js';
import { ncrForms } from '../../../db/schema.js';

export default async function handler(req: Request, res: Response) {
  try {
    const {
      ncrNumber, date, aircraftSN, taskNumber, workOrder, initiatedBy,
      ncDescription, ncType, severity,
      disposition, mrbEngineer, dispositionNotes,
      rootCauseCategory, rootCauseDescription,
      correctiveAction, responsibleParty, dueDate, completionDate,
      techStamp, qaApprovalStamp, approvalDate, ncrStatus,
    } = req.body as Record<string, string>;

    if (!ncrNumber || !aircraftSN || !initiatedBy) {
      return res.status(400).json({ error: 'NCR #, Aircraft S/N, and Initiated By are required.' });
    }

    await db.insert(ncrForms).values({
      ncrNumber: ncrNumber.trim().toUpperCase(),
      date: date || null,
      aircraftSN: aircraftSN.trim().toUpperCase(),
      taskNumber: taskNumber?.trim().toUpperCase() || null,
      workOrder: workOrder?.trim().toUpperCase() || null,
      initiatedBy: initiatedBy.trim(),
      ncDescription: ncDescription?.trim() || null,
      ncType: ncType || null,
      severity: severity || null,
      disposition: disposition || null,
      mrbEngineer: mrbEngineer?.trim() || null,
      dispositionNotes: dispositionNotes?.trim() || null,
      rootCauseCategory: rootCauseCategory || null,
      rootCauseDescription: rootCauseDescription?.trim() || null,
      correctiveAction: correctiveAction?.trim() || null,
      responsibleParty: responsibleParty?.trim() || null,
      dueDate: dueDate || null,
      completionDate: completionDate || null,
      techStamp: techStamp?.trim() || null,
      qaApprovalStamp: qaApprovalStamp?.trim() || null,
      approvalDate: approvalDate || null,
      ncrStatus: ncrStatus || 'Open',
      createdAt: new Date(),
    });

    return res.status(201).json({ ok: true });
  } catch (err) {
    console.error('[POST /api/reports/ncr-form]', err);
    return res.status(500).json({ error: 'Failed to submit NCR form.', detail: String(err) });
  }
}
