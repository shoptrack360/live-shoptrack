/**
 * POST /api/ncr/workflow/:id/email
 *
 * Sends an on-demand NCR summary email to compliance recipients.
 * Body: { type: 'shop'|'rec', mode: 'step4'|'step6' }
 *
 * mode 'step4' — Sections 1–4 summary (manufacturing plan complete, pending tech/QA)
 * mode 'step6' — Full closed NCR summary (all 6 steps complete)
 *
 * Recipients come from getComplianceRecipients() in compliance-recipients.ts.
 * Non-fatal: returns 500 on email failure but does not affect NCR record state.
 */
import type { Request, Response } from 'express';
import { db } from '../../../../../db/index.js';
import { ncrWorkflow, recNcrForms } from '../../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { sendEmail } from '../../../../../email.js';
import { getComplianceRecipients } from '../../../../../lib/compliance-recipients.js';

export default async function handler(req: Request, res: Response) {
  try {
    const id = Number(req.params.id);
    const { type, mode } = req.body as {
      type?: 'shop' | 'rec';
      mode?: 'step4' | 'step6';
    };

    if (!id || !type || !mode) {
      return res.status(400).json({ error: 'id, type, and mode are required' });
    }
    if (!['shop', 'rec'].includes(type)) {
      return res.status(400).json({ error: 'type must be shop or rec' });
    }
    if (!['step4', 'step6'].includes(mode)) {
      return res.status(400).json({ error: 'mode must be step4 or step6' });
    }

    const recipients = getComplianceRecipients();
    if (!recipients.length) {
      return res.status(500).json({ error: 'No compliance recipients configured' });
    }

    let ncrNum = '';
    let summaryLines: string[] = [];
    let statusNote = '';

    if (type === 'rec') {
      const rows = await db.select().from(recNcrForms).where(eq(recNcrForms.id, id)).limit(1);
      if (!rows.length) return res.status(404).json({ error: 'NCR not found' });
      const r = rows[0];
      ncrNum = r.recNcrNumber;

      summaryLines = [
        `RNCR #:              ${r.recNcrNumber}`,
        `PO #:                ${r.poNumber}`,
        `Kit #:               ${r.kitNumber}`,
        `Part #:              ${r.partNumber}`,
        `Part Description:    ${r.partDescription ?? '—'}`,
        `NC Type:             ${r.ncType ?? '—'}`,
        `Severity:            ${r.severity ?? '—'}`,
        `Disposition:         ${r.disposition ?? '—'}`,
        `Root Cause:          ${r.rootCauseCategory ?? '—'}`,
        `Initiated By:        ${r.initiatedBy}`,
      ];

      if (mode === 'step4') {
        summaryLines.push(
          `Step 1 (Inspector):  ${r.step1SignedBy ?? '—'}${r.step1SignedAt ? ` — ${new Date(r.step1SignedAt).toLocaleString('en-US')}` : ''}`,
          `Step 2 (Mfg Eng):    ${r.step2SignedBy ?? '—'}${r.step2SignedAt ? ` — ${new Date(r.step2SignedAt).toLocaleString('en-US')}` : ''}`,
          `Step 3 (MRB Eng):    ${r.step3SignedBy ?? '—'}${r.step3SignedAt ? ` — ${new Date(r.step3SignedAt).toLocaleString('en-US')}` : ''}`,
          `Step 4 (Mfg Plan):   ${r.step4SignedBy ?? '—'}${r.step4SignedAt ? ` — ${new Date(r.step4SignedAt).toLocaleString('en-US')}` : ''}`,
        );
        statusNote = 'Manufacturing plan complete — pending Tech sign-off (Step 5) and QA approval (Step 6).';
      } else {
        summaryLines.push(
          `Step 1 (Inspector):  ${r.step1SignedBy ?? '—'}${r.step1SignedAt ? ` — ${new Date(r.step1SignedAt).toLocaleString('en-US')}` : ''}`,
          `Step 2 (Mfg Eng):    ${r.step2SignedBy ?? '—'}${r.step2SignedAt ? ` — ${new Date(r.step2SignedAt).toLocaleString('en-US')}` : ''}`,
          `Step 3 (MRB Eng):    ${r.step3SignedBy ?? '—'}${r.step3SignedAt ? ` — ${new Date(r.step3SignedAt).toLocaleString('en-US')}` : ''}`,
          `Step 4 (Mfg Plan):   ${r.step4SignedBy ?? '—'}${r.step4SignedAt ? ` — ${new Date(r.step4SignedAt).toLocaleString('en-US')}` : ''}`,
          `Step 5 (Tech):       ${r.step5SignedBy ?? '—'}${r.step5SignedAt ? ` — ${new Date(r.step5SignedAt).toLocaleString('en-US')}` : ''}`,
          `Step 6 (QA):         ${r.step6SignedBy ?? '—'}${r.step6SignedAt ? ` — ${new Date(r.step6SignedAt).toLocaleString('en-US')}` : ''}`,
          `Status:              CLOSED`,
        );
        statusNote = 'All 6 workflow steps complete. This NCR is now CLOSED.';
      }
    } else {
      const rows = await db.select().from(ncrWorkflow).where(eq(ncrWorkflow.id, id)).limit(1);
      if (!rows.length) return res.status(404).json({ error: 'NCR not found' });
      const r = rows[0];
      ncrNum = r.ncrNumber;

      summaryLines = [
        `NCR #:               ${r.ncrNumber}`,
        `Aircraft S/N:        ${r.aircraftSN}`,
        `Task #:              ${r.taskNumber ?? '—'}`,
        `Work Order:          ${r.workOrder ?? '—'}`,
        `NC Type:             ${r.ncType ?? '—'}`,
        `Severity:            ${r.severity ?? '—'}`,
        `Disposition:         ${r.disposition ?? '—'}`,
        `Root Cause:          ${r.rootCauseCategory ?? '—'}`,
        `Corrective Action:   ${r.correctiveAction ? r.correctiveAction.slice(0, 160) + (r.correctiveAction.length > 160 ? '…' : '') : '—'}`,
        `Initiated By:        ${r.initiatedBy}`,
      ];

      if (mode === 'step4') {
        summaryLines.push(
          `Step 1 (Inspector):  ${r.step1SignedBy ?? '—'}${r.step1SignedAt ? ` — ${new Date(r.step1SignedAt).toLocaleString('en-US')}` : ''}`,
          `Step 2 (Mfg Eng):    ${r.step2SignedBy ?? '—'}${r.step2SignedAt ? ` — ${new Date(r.step2SignedAt).toLocaleString('en-US')}` : ''}`,
          `Step 3 (MRB Eng):    ${r.step3SignedBy ?? '—'}${r.step3SignedAt ? ` — ${new Date(r.step3SignedAt).toLocaleString('en-US')}` : ''}`,
          `Step 4 (Mfg Plan):   ${r.step4SignedBy ?? '—'}${r.step4SignedAt ? ` — ${new Date(r.step4SignedAt).toLocaleString('en-US')}` : ''}`,
        );
        statusNote = 'Manufacturing plan complete — pending Tech sign-off (Step 5) and QA approval (Step 6).';
      } else {
        summaryLines.push(
          `Step 1 (Inspector):  ${r.step1SignedBy ?? '—'}${r.step1SignedAt ? ` — ${new Date(r.step1SignedAt).toLocaleString('en-US')}` : ''}`,
          `Step 2 (Mfg Eng):    ${r.step2SignedBy ?? '—'}${r.step2SignedAt ? ` — ${new Date(r.step2SignedAt).toLocaleString('en-US')}` : ''}`,
          `Step 3 (MRB Eng):    ${r.step3SignedBy ?? '—'}${r.step3SignedAt ? ` — ${new Date(r.step3SignedAt).toLocaleString('en-US')}` : ''}`,
          `Step 4 (Mfg Plan):   ${r.step4SignedBy ?? '—'}${r.step4SignedAt ? ` — ${new Date(r.step4SignedAt).toLocaleString('en-US')}` : ''}`,
          `Step 5 (Tech):       ${r.step5SignedBy ?? '—'}${r.step5SignedAt ? ` — ${new Date(r.step5SignedAt).toLocaleString('en-US')}` : ''}`,
          `Step 6 (QA):         ${r.step6SignedBy ?? '—'}${r.step6SignedAt ? ` — ${new Date(r.step6SignedAt).toLocaleString('en-US')}` : ''}`,
          `Status:              CLOSED`,
        );
        statusNote = 'All 6 workflow steps complete. This NCR is now CLOSED.';
      }
    }

    const label = type === 'rec' ? 'Rec-NCR' : 'NCR';
    const modeLabel = mode === 'step4' ? 'Sections 1–4 (Mfg Plan Complete)' : 'Full Record (CLOSED)';
    const subject = `[ShopTrack 360] ${label} ${ncrNum || `ID #${id}`} — ${modeLabel}`;

    const summaryHtml = summaryLines
      .map(l => {
        const colonIdx = l.indexOf(':');
        const labelPart = colonIdx >= 0 ? l.slice(0, colonIdx) : l;
        const valuePart = colonIdx >= 0 ? l.slice(colonIdx + 1).trim() : '';
        return `<tr>
          <td style="padding:3px 14px 3px 0;color:#888;font-size:11px;white-space:nowrap;vertical-align:top;">${labelPart}:</td>
          <td style="padding:3px 0;font-size:12px;color:#111;">${valuePart || '—'}</td>
        </tr>`;
      })
      .join('');

    await sendEmail({
      to: recipients,
      subject,
      fromName: 'ShopTrack 360 Compliance',
      sameDomainFallback: true,
      html: `
        <div style="font-family:monospace;font-size:13px;color:#111;max-width:600px;">
          <p style="margin:0 0 10px;">
            <strong>ShopTrack 360 — ${label} Report</strong>
          </p>
          <p style="margin:0 0 16px;font-size:12px;color:#444;">${statusNote}</p>
          <table style="border-collapse:collapse;width:100%;margin-bottom:16px;">
            ${summaryHtml}
          </table>
          <hr style="border:none;border-top:1px solid #ddd;margin:16px 0;" />
          <p style="font-size:11px;color:#888;">
            Sent on demand from the ShopTrack 360 NCR workflow — ${new Date().toLocaleString('en-US')}.
          </p>
        </div>
      `,
      text: [
        `ShopTrack 360 — ${label} Report`,
        ``,
        statusNote,
        ``,
        ...summaryLines,
        ``,
        `Sent on demand from the ShopTrack 360 NCR workflow — ${new Date().toLocaleString('en-US')}.`,
      ].join('\n'),
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('[ncr/email] Send failed:', String(err));
    res.status(500).json({ error: 'Email send failed', message: String(err) });
  }
}
