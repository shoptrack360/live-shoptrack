/**
 * POST /api/qa/inspect
 * Submit a QA inspection result (APPROVED or REJECTED).
 * Updates qa_status on the source record and writes a qa_inspections row.
 *
 * Body:
 *   inspectorName    string
 *   inspectorStamp   string
 *   inspectionType   'TASK' | 'WO_STEP' | 'NCR' | 'REC_NCR'
 *   sourceId         number  (id of the source table row)
 *   result           'APPROVED' | 'REJECTED'
 *   ncrRequired      boolean  (only relevant for TASK / WO_STEP)
 *   ncrType          'SHOP' | 'RECEIVING' | null
 *   notes            string (optional)
 *   photoUrl         string (optional) — URL from /api/qa/inspect/photo upload
 *
 * NCR / REC_NCR behaviour:
 *   APPROVED → signs Step 6, sets ncrStatus = 'CLOSED', fires closure email
 *   REJECTED → signs Step 6 with rejection note, sets ncrStatus = 'REJECTED'
 */
import type { Request, Response } from 'express';
import { validatePortalTokenAsync } from '../../../lib/portal-sessions.js';
import { db } from '../../../db/index.js';
import {
  taskTimesheets,
  woTracker,
  ncrWorkflow,
  recNcrForms,
  qaInspections,
  auditLog,
} from '../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { sendEmail } from '../../../email.js';
import { getComplianceRecipients } from '../../../lib/compliance-recipients.js';

function generateInspectionId(): string {
  const now = new Date();
  const ts = now.toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  const rand = Math.floor(Math.random() * 9000) + 1000;
  return `QA-${ts}-${rand}`;
}

async function sendNcrClosureEmail(
  type: 'NCR' | 'REC_NCR',
  id: number,
  inspectorName: string,
  inspectorStamp: string,
  closedAt: Date,
  result: 'APPROVED' | 'REJECTED',
) {
  try {
    const recipients = getComplianceRecipients();
    const label = type === 'REC_NCR' ? 'Rec-NCR' : 'NCR';
    const statusLabel = result === 'APPROVED' ? 'CLOSED' : 'REJECTED';
    let ncrNum = '';
    let summaryLines: string[] = [];

    if (type === 'REC_NCR') {
      const rows = await db.select().from(recNcrForms).where(eq(recNcrForms.id, id)).limit(1);
      if (rows.length) {
        const r = rows[0];
        ncrNum = r.recNcrNumber;
        summaryLines = [
          `RNCR #:          ${r.recNcrNumber}`,
          `PO #:            ${r.poNumber}`,
          `Kit #:           ${r.kitNumber}`,
          `Part #:          ${r.partNumber}`,
          `Part Desc:       ${r.partDescription ?? '—'}`,
          `NC Type:         ${r.ncType ?? '—'}`,
          `Severity:        ${r.severity ?? '—'}`,
          `Disposition:     ${r.disposition ?? '—'}`,
          `Root Cause:      ${r.rootCauseCategory ?? '—'}`,
          `Initiated By:    ${r.initiatedBy}`,
          `QA Inspector:    ${inspectorName} (Stamp: ${inspectorStamp})`,
          `Result:          ${statusLabel}`,
          `Closed At:       ${closedAt.toISOString()}`,
        ];
      }
    } else {
      const rows = await db.select().from(ncrWorkflow).where(eq(ncrWorkflow.id, id)).limit(1);
      if (rows.length) {
        const r = rows[0];
        ncrNum = r.ncrNumber;
        summaryLines = [
          `NCR #:           ${r.ncrNumber}`,
          `Aircraft S/N:    ${r.aircraftSN}`,
          `Task #:          ${r.taskNumber}`,
          `Work Order:      ${r.workOrder ?? '—'}`,
          `NC Type:         ${r.ncType ?? '—'}`,
          `Severity:        ${r.severity ?? '—'}`,
          `Disposition:     ${r.disposition ?? '—'}`,
          `Root Cause:      ${r.rootCauseCategory ?? '—'}`,
          `Corrective Act:  ${r.correctiveAction ? r.correctiveAction.slice(0, 120) + (r.correctiveAction.length > 120 ? '…' : '') : '—'}`,
          `Initiated By:    ${r.initiatedBy}`,
          `QA Inspector:    ${inspectorName} (Stamp: ${inspectorStamp})`,
          `Result:          ${statusLabel}`,
          `Closed At:       ${closedAt.toISOString()}`,
        ];
      }
    }

    const dateStr = closedAt.toLocaleDateString('en-US', {
      month: 'long', day: 'numeric', year: 'numeric',
    });
    const summaryHtml = summaryLines
      .map(l => {
        const colonIdx = l.indexOf(':');
        const key = l.slice(0, colonIdx);
        const val = l.slice(colonIdx + 1).trim();
        return `<tr><td style="padding:3px 12px 3px 0;color:#888;font-size:11px;white-space:nowrap;">${key}:</td><td style="padding:3px 0;font-size:12px;color:#111;">${val}</td></tr>`;
      })
      .join('');

    await sendEmail({
      to: recipients,
      subject: `[ShopTrack 360] ${label} ${statusLabel} — ${ncrNum || `ID #${id}`} — ${dateStr}`,
      fromName: 'ShopTrack 360 Compliance',
      sameDomainFallback: true,
      html: `
        <div style="font-family:monospace;font-size:13px;color:#111;max-width:560px;">
          <p style="margin:0 0 12px;">
            <strong>ShopTrack 360 — ${label} ${statusLabel}</strong>
          </p>
          <p style="margin:0 0 16px;font-size:12px;color:#444;">
            The following ${label} has been <strong>${statusLabel}</strong> by QA inspection.
          </p>
          <table style="border-collapse:collapse;width:100%;margin-bottom:16px;">
            ${summaryHtml}
          </table>
          <hr style="border:none;border-top:1px solid #ddd;margin:16px 0;" />
          <p style="font-size:11px;color:#888;">
            This notification was sent automatically when the QA inspection was
            completed in the ShopTrack 360 portal.
          </p>
        </div>
      `,
      text: [
        `ShopTrack 360 — ${label} ${statusLabel}`,
        ``,
        ...summaryLines,
        ``,
        `This notification was sent automatically when the QA inspection was completed.`,
      ].join('\n'),
    });
  } catch (emailErr) {
    // Non-fatal — log but don't fail the inspection request
    console.error('[qa/inspect] Closure email failed:', String(emailErr));
  }
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);

    const portalToken = req.headers['x-portal-token'] as string | undefined;
    // Async variant guarantees the in-memory cache is fully loaded (or falls
    // back to DB) before checking, preventing the race condition where cache
    // hasn't finished loading after a server restart, which caused isAdminRole
    // to resolve false and blocked admin QA submissions with "Missing required fields."
    const session = portalToken ? await validatePortalTokenAsync(portalToken) : null;
    const isAdminRole = session ? ['admin', 'system', 'owner'].includes(session.role.toLowerCase()) : false;

    const {
      inspectorName,
      inspectorStamp,
      inspectionType,
      sourceId,
      result: rawResult,
      ncrRequired,
      ncrType,
      notes,
      photoUrl,
    } = req.body as {
      inspectorName: string;
      inspectorStamp: string;
      inspectionType: 'TASK' | 'WO_STEP' | 'NCR' | 'REC_NCR';
      sourceId: number;
      result: 'APPROVED' | 'REJECTED' | '';
      ncrRequired: boolean;
      ncrType?: 'SHOP' | 'RECEIVING' | null;
      notes?: string;
      photoUrl?: string | null;
    };

    // Admin/system/owner bypass: stamp and result are not required
    const result: 'APPROVED' | 'REJECTED' = (rawResult as 'APPROVED' | 'REJECTED') || (isAdminRole ? 'APPROVED' : '' as 'APPROVED' | 'REJECTED');

    if (!inspectorName || (!isAdminRole && !inspectorStamp) || !inspectionType || !sourceId || (!isAdminRole && !result)) {
      return res.status(400).json({ error: 'Missing required fields' });
    }
    if (!['TASK', 'WO_STEP', 'NCR', 'REC_NCR'].includes(inspectionType)) {
      return res.status(400).json({ error: 'inspectionType must be TASK, WO_STEP, NCR, or REC_NCR' });
    }
    if (!isAdminRole && !['APPROVED', 'REJECTED'].includes(result)) {
      return res.status(400).json({ error: 'result must be APPROVED or REJECTED' });
    }

    const now = new Date();
    let aircraftSN: string | null = null;
    let taskNumber: string | null = null;
    let workOrderNumber: string | null = null;
    let stepNumber: string | null = null;
    let ncrNumber: string | null = null;

    // ── Handle each source type ────────────────────────────────────────────────

    if (inspectionType === 'TASK') {
      const [row] = await db.select().from(taskTimesheets).where(eq(taskTimesheets.id, sourceId)).limit(1);
      if (!row) return res.status(404).json({ error: 'Task record not found' });
      aircraftSN = row.aircraftNumber;
      taskNumber = row.taskNumber;
      workOrderNumber = row.workOrder ?? null;
      await db.update(taskTimesheets)
        .set({ qaStatus: result === 'APPROVED' ? 'APPROVED' : 'REJECTED' })
        .where(eq(taskTimesheets.id, sourceId));

    } else if (inspectionType === 'WO_STEP') {
      const [row] = await db.select().from(woTracker).where(eq(woTracker.id, sourceId)).limit(1);
      if (!row) return res.status(404).json({ error: 'WO record not found' });
      aircraftSN = row.aircraftSN ?? null;
      workOrderNumber = row.workOrderNumber;
      stepNumber = row.stepNumber;
      await db.update(woTracker)
        .set({ qaStatus: result === 'APPROVED' ? 'APPROVED' : 'REJECTED' })
        .where(eq(woTracker.id, sourceId));

    } else if (inspectionType === 'NCR') {
      const [row] = await db.select().from(ncrWorkflow).where(eq(ncrWorkflow.id, sourceId)).limit(1);
      if (!row) return res.status(404).json({ error: 'NCR record not found' });
      if (row.currentStep !== 6) {
        return res.status(400).json({ error: 'NCR is not at Step 6 — cannot inspect' });
      }
      aircraftSN = row.aircraftSN;
      taskNumber = row.taskNumber;
      workOrderNumber = row.workOrder ?? null;
      stepNumber = '6';
      ncrNumber = row.ncrNumber;

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (db.update(ncrWorkflow) as any).set({
        step6SignedBy: inspectorName,
        step6SignedAt: now,
        qaApprovalStamp: inspectorStamp,
        ncrStatus: result === 'APPROVED' ? 'CLOSED' : 'REJECTED',
        currentStep: 7, // past step 6 — workflow complete
      }).where(eq(ncrWorkflow.id, sourceId));

      void sendNcrClosureEmail('NCR', sourceId, inspectorName, inspectorStamp, now, result);

    } else {
      // REC_NCR
      const [row] = await db.select().from(recNcrForms).where(eq(recNcrForms.id, sourceId)).limit(1);
      if (!row) return res.status(404).json({ error: 'Rec NCR record not found' });
      if (row.currentStep !== 6) {
        return res.status(400).json({ error: 'Rec NCR is not at Step 6 — cannot inspect' });
      }
      workOrderNumber = row.poNumber; // PO # maps to workOrderNumber in the unified type
      ncrNumber = row.recNcrNumber;
      stepNumber = '6';

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (db.update(recNcrForms) as any).set({
        step6SignedBy: inspectorName,
        step6SignedAt: now,
        qaApprovalStamp: inspectorStamp,
        ncrStatus: result === 'APPROVED' ? 'CLOSED' : 'REJECTED',
        currentStep: 7,
      }).where(eq(recNcrForms.id, sourceId));

      void sendNcrClosureEmail('REC_NCR', sourceId, inspectorName, inspectorStamp, now, result);
    }

    // ── Write qa_inspections record ────────────────────────────────────────────
    const inspectionId = generateInspectionId();
    await db.insert(qaInspections).values({
      tenantId: tenant.id,
      inspectionId,
      inspectorName: String(inspectorName).trim(),
      inspectorStamp: String(inspectorStamp).trim(),
      inspectionType,
      aircraftSN,
      taskNumber,
      workOrderNumber: workOrderNumber ?? (ncrNumber ?? null),
      stepNumber,
      result,
      ncrRequired: inspectionType === 'TASK' || inspectionType === 'WO_STEP' ? Boolean(ncrRequired) : false,
      ncrType: (inspectionType === 'TASK' || inspectionType === 'WO_STEP') && ncrRequired && ncrType ? ncrType : null,
      notes: notes ? String(notes).trim() : null,
      photoUrl: photoUrl ? String(photoUrl).trim() : null,
    });

    // ── Audit log — QA inspection event ─────────────────────────────────────
    try {
      await db.insert(auditLog).values({
        tenantId:   tenant.id,
        username:   String(inspectorName).trim(),
        action:     'QA_INSPECT',
        entityType: inspectionType === 'TASK' ? 'task_timesheets'
                  : inspectionType === 'WO_STEP' ? 'wo_tracker'
                  : inspectionType === 'NCR' ? 'ncr_workflow'
                  : 'rec_ncr_forms',
        entityId:   String(sourceId),
        newValue:   JSON.stringify({
          inspectionId,
          result,
          inspectionType,
          aircraftSN,
          taskNumber,
          workOrderNumber,
          ncrNumber,
          notes: notes ?? null,
        }),
        ipAddress:  req.ip ?? null,
        userAgent:  req.headers['user-agent']?.slice(0, 512) ?? null,
      });
    } catch { /* non-fatal */ }

    return res.status(201).json({
      ok: true,
      inspectionId,
      result,
      ncrRequired: (inspectionType === 'TASK' || inspectionType === 'WO_STEP') ? Boolean(ncrRequired) : false,
      ncrType: (inspectionType === 'TASK' || inspectionType === 'WO_STEP') && ncrRequired && ncrType ? ncrType : null,
    });
  } catch (err) {
    return res.status(500).json({ error: 'Inspection submit failed', message: String(err) });
  }
}
