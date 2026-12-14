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
import { randomInt } from 'crypto';
import type { Request, Response } from 'express';
import { validatePortalTokenAsync } from '../../../lib/portal-sessions.js';
import { db } from '../../../db/index.js';
import {
  taskTimesheets,
  woTracker,
  woTemplates,
  woSteps,
  ncrWorkflow,
  recNcrForms,
  qaInspections,
  auditLog,
} from '../../../db/schema.js';
import { eq, and, asc, or } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { sendEmail } from '../../../email.js';
import { getComplianceRecipients } from '../../../lib/compliance-recipients.js';

function generateInspectionId(): string {
  const now = new Date();
  const ts = now.toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
  const rand = randomInt(1000, 10000);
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

    // Variables populated inside the transaction and read after it commits.
    let aircraftSN: string | null = null;
    let taskNumber: string | null = null;
    let workOrderNumber: string | null = null;
    let stepNumber: string | null = null;
    let ncrNumber: string | null = null;
    // Tracks which NCR closure email to fire after the transaction commits.
    let pendingClosureEmail: { type: 'NCR' | 'REC_NCR'; id: number } | null = null;
    const inspectionId = generateInspectionId();

    // ── Atomic transaction: source-row update + qa_inspections insert ─────────
    // Both writes succeed or both roll back together. The closure email is
    // intentionally deferred until after the transaction commits so it never
    // fires for a rolled-back inspection.
    await db.transaction(async (tx) => {

      if (inspectionType === 'TASK') {
        const [row] = await tx.select().from(taskTimesheets).where(eq(taskTimesheets.id, sourceId)).limit(1);
        if (!row) throw Object.assign(new Error('Task record not found'), { statusCode: 404 });
        aircraftSN = row.aircraftNumber;
        taskNumber = row.taskNumber;
        workOrderNumber = row.workOrder ?? null;
        await tx.update(taskTimesheets)
          .set({ qaStatus: result === 'APPROVED' ? 'APPROVED' : 'REJECTED' })
          .where(eq(taskTimesheets.id, sourceId));

      } else if (inspectionType === 'WO_STEP') {
        const [row] = await tx.select().from(woTracker).where(eq(woTracker.id, sourceId)).limit(1);
        if (!row) throw Object.assign(new Error('WO record not found'), { statusCode: 404 });
        aircraftSN = row.aircraftSN ?? null;
        workOrderNumber = row.workOrderNumber;
        stepNumber = row.stepNumber;
        await tx.update(woTracker)
          .set({ qaStatus: result === 'APPROVED' ? 'APPROVED' : 'REJECTED' })
          .where(eq(woTracker.id, sourceId));

      } else if (inspectionType === 'NCR') {
        const [row] = await tx.select().from(ncrWorkflow).where(eq(ncrWorkflow.id, sourceId)).limit(1);
        if (!row) throw Object.assign(new Error('NCR record not found'), { statusCode: 404 });
        if (row.currentStep !== 6) {
          throw Object.assign(new Error('NCR is not at Step 6 — cannot inspect'), { statusCode: 400 });
        }
        aircraftSN = row.aircraftSN;
        taskNumber = row.taskNumber;
        workOrderNumber = row.workOrder ?? null;
        stepNumber = '6';
        ncrNumber = row.ncrNumber;

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (tx.update(ncrWorkflow) as any).set({
          step6SignedBy: inspectorName,
          step6SignedAt: now,
          qaApprovalStamp: inspectorStamp,
          ncrStatus: result === 'APPROVED' ? 'CLOSED' : 'REJECTED',
          currentStep: 7, // past step 6 — workflow complete
        }).where(eq(ncrWorkflow.id, sourceId));

        // Schedule closure email — fires after transaction commits (see below).
        pendingClosureEmail = { type: 'NCR', id: sourceId };

      } else {
        // REC_NCR
        const [row] = await tx.select().from(recNcrForms).where(eq(recNcrForms.id, sourceId)).limit(1);
        if (!row) throw Object.assign(new Error('Rec NCR record not found'), { statusCode: 404 });
        if (row.currentStep !== 6) {
          throw Object.assign(new Error('Rec NCR is not at Step 6 — cannot inspect'), { statusCode: 400 });
        }
        workOrderNumber = row.poNumber; // PO # maps to workOrderNumber in the unified type
        ncrNumber = row.recNcrNumber;
        stepNumber = '6';

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (tx.update(recNcrForms) as any).set({
          step6SignedBy: inspectorName,
          step6SignedAt: now,
          qaApprovalStamp: inspectorStamp,
          ncrStatus: result === 'APPROVED' ? 'CLOSED' : 'REJECTED',
          currentStep: 7,
        }).where(eq(recNcrForms.id, sourceId));

        // Schedule closure email — fires after transaction commits (see below).
        pendingClosureEmail = { type: 'REC_NCR', id: sourceId };
      }

      // ── Write qa_inspections record (same transaction) ─────────────────────
      await tx.insert(qaInspections).values({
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

    }); // ── end db.transaction ─────────────────────────────────────────────────

    // ── NCR closure email — fires only after the transaction has committed ────
    // Using void so the async email send does not block the HTTP response.
    if (pendingClosureEmail) {
      const closure = pendingClosureEmail as { type: 'NCR' | 'REC_NCR'; id: number };
      void sendNcrClosureEmail(
        closure.type,
        closure.id,
        inspectorName,
        inspectorStamp,
        now,
        result,
      );
    }

    // ── Option B: auto-close WO template when all steps are QA-approved ──────
    // Runs only for WO_STEP APPROVED results. Non-fatal — never blocks the response.
    if (inspectionType === 'WO_STEP' && result === 'APPROVED' && workOrderNumber) {
      try {
        // Resolve the WO template by woNumber (e.g. "MFG-0006")
        const [woTpl] = await db
          .select({ id: woTemplates.id, woStatus: woTemplates.woStatus, plannedSteps: woTemplates.plannedSteps })
          .from(woTemplates)
          .where(and(
            eq(woTemplates.tenantId, tenant.id),
            or(
              eq(woTemplates.woNumber, workOrderNumber),
              eq(woTemplates.workOrderNumber, workOrderNumber),
            ),
          ))
          .limit(1);

        if (woTpl && woTpl.woStatus === 'OPEN') {
          // Get all defined steps (plannedSteps JSON → fall back to wo_steps table)
          interface PlannedStep { seq: number }
          let definedSteps: PlannedStep[] = [];
          try {
            definedSteps = JSON.parse(woTpl.plannedSteps ?? '[]') as PlannedStep[];
          } catch { definedSteps = []; }

          if (definedSteps.length === 0) {
            const woStepRows = await db
              .select({ stepNumber: woSteps.stepNumber })
              .from(woSteps)
              .where(and(eq(woSteps.tenantId, tenant.id), eq(woSteps.woId, woTpl.id)))
              .orderBy(asc(woSteps.stepNumber));
            definedSteps = woStepRows.map(r => ({ seq: r.stepNumber }));
          }

          if (definedSteps.length > 0) {
            // Get all approved steps for this WO (includes the row just inserted)
            const approvedRows = await db
              .select({ stepNumber: qaInspections.stepNumber })
              .from(qaInspections)
              .where(and(
                eq(qaInspections.tenantId, tenant.id),
                eq(qaInspections.inspectionType, 'WO_STEP'),
                eq(qaInspections.workOrderNumber, workOrderNumber),
                eq(qaInspections.result, 'APPROVED'),
              ));
            const approvedSet = new Set(approvedRows.map(r => r.stepNumber).filter((v): v is string => !!v));

            const allApproved = definedSteps.every(s => approvedSet.has(String(s.seq)));
            if (allApproved) {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              await (db.update(woTemplates) as any)
                .set({ woStatus: 'CLOSED' })
                .where(eq(woTemplates.id, woTpl.id));
              console.log(`[qa/inspect] WO template ${workOrderNumber} auto-closed — all ${definedSteps.length} steps approved`);
            }
          }
        }
      } catch (autoCloseErr) {
        // Non-fatal — log but never block the inspection response
        console.error('[qa/inspect] WO auto-close check failed:', String(autoCloseErr));
      }
    }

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
    // Errors thrown inside db.transaction() with a statusCode property are
    // domain errors (404 not found, 400 bad state) — surface them directly.
    const statusCode = (err as { statusCode?: number }).statusCode;
    if (statusCode === 404 || statusCode === 400) {
      return res.status(statusCode).json({ error: (err as Error).message });
    }
    return res.status(500).json({ error: 'Inspection submit failed', message: String(err) });
  }
}
