/**
 * PUT /api/wo-template/:id/sign
 *
 * Signs a step on a WO Template. Locks that section permanently.
 * Body: { step: 1–7, signedBy: string, stampNumber?: string,
 *         fields?: Record<string, unknown> }
 *
 * Status transitions:
 *   Step 4 sign → STEP4_SIGNED
 *   Step 5 sign → QA1_PASSED | QA1_FAILED  (based on fields.qa1Result: APPROVED | REJECTED)
 *   Step 6 sign → FINAL_APPROVED | FINAL_REJECTED  (based on fields.qaFinalResult)
 *   Step 7 sign → CLOSED  + compliance email fires
 *
 * Print unlocks: steps 5, 6, 7 (frontend checks woStatus)
 */
import type { Request, Response } from 'express';
import { db } from '../../../../db/index.js';
import { woTemplates } from '../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { sendEmail } from '../../../../email.js';
import { getComplianceRecipients } from '../../../../lib/compliance-recipients.js';

async function sendWoClosureEmail(
  id: number,
  signedBy: string,
  stampNumber: string | undefined,
  closedAt: Date,
) {
  try {
    const recipients = getComplianceRecipients();
    const rows = await db.select().from(woTemplates).where(eq(woTemplates.id, id)).limit(1);
    if (!rows.length) return;
    const w = rows[0];

    const dateStr = closedAt.toLocaleDateString('en-US', {
      month: 'long', day: 'numeric', year: 'numeric',
    });

    const summaryLines = [
      `WO Template #:   ${w.woNumber}`,
      `Work Order #:    ${w.workOrderNumber}`,
      `Aircraft N#:     ${w.aircraftSN ?? '—'}`,
      `Task #:          ${w.taskNumber}`,
      `Rev Level:       ${w.revLevel ?? '—'}`,
      `Initiated By:    ${w.initiatedBy}`,
      `Est. Hours:      ${w.estimatedHours ?? '—'}`,
      `Actual Hours:    ${w.actualHours ?? '—'}`,
      `Tech Stamp:      ${w.techStamp ?? '—'}`,
      `QA1 Result:      ${w.qa1Result ?? '—'}`,
      `Final QA Result: ${w.qaFinalResult ?? '—'}`,
      `QA Final Stamp:  ${w.qaFinalStamp ?? '—'}`,
      `Closed By:       ${signedBy}${stampNumber ? ` (Stamp: ${stampNumber})` : ''}`,
      `Closed At:       ${closedAt.toISOString()}`,
    ];

    const summaryHtml = summaryLines
      .map(l => {
        const colonIdx = l.indexOf(':');
        const lbl = l.slice(0, colonIdx);
        const val = l.slice(colonIdx + 1).trim();
        return `<tr>
          <td style="padding:3px 12px 3px 0;color:#888;font-size:11px;white-space:nowrap;">${lbl}:</td>
          <td style="padding:3px 0;font-size:12px;color:#111;">${val}</td>
        </tr>`;
      })
      .join('');

    await sendEmail({
      to: recipients,
      subject: `[ShopTrack 360] WO Template CLOSED — ${w.woNumber} — ${dateStr}`,
      fromName: 'ShopTrack 360 Compliance',
      sameDomainFallback: true,
      html: `
        <div style="font-family:monospace;font-size:13px;color:#111;max-width:560px;">
          <p style="margin:0 0 12px;">
            <strong>ShopTrack 360 — Work Order Template Closed</strong>
          </p>
          <p style="margin:0 0 16px;font-size:12px;color:#444;">
            The following Work Order Template has completed all workflow steps and has been
            <strong>CLOSED</strong> by Supervisor sign-off.
          </p>
          <table style="border-collapse:collapse;width:100%;margin-bottom:16px;">
            ${summaryHtml}
          </table>
          <hr style="border:none;border-top:1px solid #ddd;margin:16px 0;" />
          <p style="font-size:11px;color:#888;">
            This notification was sent automatically when Step 7 (Supervisor Close-Out) was
            completed in the ShopTrack 360 portal.
          </p>
        </div>
      `,
      text: [
        `ShopTrack 360 — Work Order Template CLOSED`,
        ``,
        ...summaryLines,
        ``,
        `This notification was sent automatically when Step 7 (Supervisor Close-Out) was completed.`,
      ].join('\n'),
    });
  } catch (emailErr) {
    console.error('[wo-template/sign] Closure email failed:', String(emailErr));
  }
}

export default async function handler(req: Request, res: Response) {
  try {
    const id = Number(req.params.id);
    const { step, signedBy, stampNumber, fields } = req.body as {
      step: number;
      signedBy: string;
      stampNumber?: string;
      fields?: Record<string, unknown>;
    };

    if (!id || !step || !signedBy) {
      return res.status(400).json({ error: 'id, step, and signedBy are required' });
    }

    const now = new Date();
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
        if (stampNumber) update.techStamp = stampNumber;
        update.woStatus = 'STEP4_SIGNED';
        break;
      case 5: {
        update.step5SignedBy = signedBy;
        update.step5SignedAt = now;
        if (stampNumber) update.qa1Stamp = stampNumber;
        const qa1 = (fields?.qa1Result as string | undefined) ?? 'APPROVED';
        update.woStatus = qa1 === 'REJECTED' ? 'QA1_FAILED' : 'QA1_PASSED';
        break;
      }
      case 6: {
        update.step6SignedBy = signedBy;
        update.step6SignedAt = now;
        if (stampNumber) update.qaFinalStamp = stampNumber;
        const qaFinal = (fields?.qaFinalResult as string | undefined) ?? 'APPROVED';
        // For Mfg WOs (no step 7), step 6 sign-off closes the WO
        const woRows = await db.select({ woType: woTemplates.woType })
          .from(woTemplates).where(eq(woTemplates.id, id)).limit(1);
        const isMfg = woRows[0]?.woType === 'mfg';
        if (isMfg) {
          update.woStatus = qaFinal === 'REJECTED' ? 'FINAL_REJECTED' : 'CLOSED';
        } else {
          update.woStatus = qaFinal === 'REJECTED' ? 'FINAL_REJECTED' : 'FINAL_APPROVED';
        }
        break;
      }
      case 7:
        update.step7SignedBy = signedBy;
        update.step7SignedAt = now;
        if (stampNumber) update.supervisorStamp = stampNumber;
        update.woStatus = 'CLOSED';
        break;
      default:
        return res.status(400).json({ error: 'Invalid step number (1–7)' });
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (db.update(woTemplates) as any).set(update).where(eq(woTemplates.id, id));

    // Step 7 → fire closure email (non-blocking)
    if (step === 7) {
      void sendWoClosureEmail(id, signedBy, stampNumber, now);
    }

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to sign WO Template step', message: String(err) });
  }
}
