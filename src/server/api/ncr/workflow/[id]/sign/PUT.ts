/**
 * PUT /api/ncr/workflow/:id/sign
 *
 * Signs a specific step on an NCR. Locks that section permanently.
 * Body: { type: 'shop'|'rec', step: 1|2|3|4|5|6, signedBy: string,
 *         stampNumber?: string, fields?: Record<string,unknown> }
 *
 * Step 4 sign also sets ncrStatus = 'STEP4_SIGNED' (triggers blue in log).
 * Step 6 sign sets ncrStatus = 'CLOSED' and fires a closure email to
 * compliance recipients (see src/server/lib/compliance-recipients.ts).
 */
import type { Request, Response } from 'express';
import { db } from '../../../../../db/client.js';
import { ncrWorkflow, recNcrForms } from '../../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { sendEmail } from '../../../../../email.js';
import { getComplianceRecipients } from '../../../../../lib/compliance-recipients.js';

async function sendNcrClosureEmail(
  type: 'shop' | 'rec',
  id: number,
  signedBy: string,
  stampNumber: string | undefined,
  closedAt: Date,
) {
  try {
    const recipients = getComplianceRecipients();

    // Fetch the full record for context
    let ncrNum = '';
    let summaryLines: string[] = [];

    if (type === 'rec') {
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
          `QA Sign-Off By:  ${signedBy}${stampNumber ? ` (Stamp: ${stampNumber})` : ''}`,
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
          `QA Sign-Off By:  ${signedBy}${stampNumber ? ` (Stamp: ${stampNumber})` : ''}`,
          `Closed At:       ${closedAt.toISOString()}`,
        ];
      }
    }

    const label = type === 'rec' ? 'Rec-NCR' : 'NCR';
    const dateStr = closedAt.toLocaleDateString('en-US', {
      month: 'long', day: 'numeric', year: 'numeric',
    });

    const summaryHtml = summaryLines
      .map(l => `<tr><td style="padding:3px 12px 3px 0;color:#888;font-size:11px;white-space:nowrap;">${l.split(':')[0]}:</td><td style="padding:3px 0;font-size:12px;color:#111;">${l.split(':').slice(1).join(':').trim()}</td></tr>`)
      .join('');

    await sendEmail({
      to: recipients,
      subject: `[Live-ShopTrack] ${label} CLOSED — ${ncrNum || `ID #${id}`} — ${dateStr}`,
      fromName: 'Live-ShopTrack Compliance',
      sameDomainFallback: true,
      html: `
        <div style="font-family:monospace;font-size:13px;color:#111;max-width:560px;">
          <p style="margin:0 0 12px;">
            <strong>Live-ShopTrack — ${label} Closed</strong>
          </p>
          <p style="margin:0 0 16px;font-size:12px;color:#444;">
            The following ${label} has completed all workflow steps and has been
            <strong>CLOSED</strong> by QA sign-off.
          </p>
          <table style="border-collapse:collapse;width:100%;margin-bottom:16px;">
            ${summaryHtml}
          </table>
          <hr style="border:none;border-top:1px solid #ddd;margin:16px 0;" />
          <p style="font-size:11px;color:#888;">
            This notification was sent automatically when Step 6 (QA Sign-Off) was
            completed in the Live-ShopTrack portal.
          </p>
        </div>
      `,
      text: [
        `Live-ShopTrack — ${label} CLOSED`,
        ``,
        ...summaryLines,
        ``,
        `This notification was sent automatically when Step 6 (QA Sign-Off) was completed.`,
      ].join('\n'),
    });
  } catch (emailErr) {
    // Non-fatal — log but don't fail the sign request
    console.error('[ncr/sign] Closure email failed:', String(emailErr));
  }
}

export default async function handler(req: Request, res: Response) {
  try {
    const id = Number(req.params.id);
    const { type, step, signedBy, stampNumber, fields } = req.body as {
      type: 'shop' | 'rec';
      step: number;
      signedBy: string;
      stampNumber?: string;
      fields?: Record<string, unknown>;
    };

    if (!id || !step || !signedBy) {
      return res.status(400).json({ error: 'id, step, and signedBy are required' });
    }

    const now = new Date();
    const table = type === 'rec' ? recNcrForms : ncrWorkflow;

    // Build the update payload
    const update: Record<string, unknown> = {
      currentStep: step + 1,
      ...fields,
    };

    switch (step) {
      case 1:
        update.step1SignedBy = signedBy;
        update.step1SignedAt = now;
        break;
      case 2:
        update.step2SignedBy = signedBy;
        update.step2SignedAt = now;
        break;
      case 3:
        update.step3SignedBy = signedBy;
        update.step3SignedAt = now;
        break;
      case 4:
        update.step4SignedBy = signedBy;
        update.step4SignedAt = now;
        update.ncrStatus = 'STEP4_SIGNED'; // triggers blue highlight in log
        break;
      case 5:
        update.step5SignedBy = signedBy;
        update.step5SignedAt = now;
        if (stampNumber) update.techStamp = stampNumber;
        break;
      case 6:
        update.step6SignedBy = signedBy;
        update.step6SignedAt = now;
        if (stampNumber) update.qaApprovalStamp = stampNumber;
        update.ncrStatus = 'CLOSED';
        break;
      default:
        return res.status(400).json({ error: 'Invalid step number' });
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (db.update(table) as any).set(update).where(eq(table.id, id));

    // ── Step 6: fire closure email (non-blocking) ────────────────────────────
    if (step === 6) {
      void sendNcrClosureEmail(type, id, signedBy, stampNumber, now);
    }

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to sign step', message: String(err) });
  }
}
