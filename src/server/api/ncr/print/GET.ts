/**
 * GET /api/ncr/print?ncrNumber=NCR-26-0001&source=shop|rec
 *
 * Returns a print-ready HTML page for a single NCR or Rec-NCR.
 * No auth required — the NCR number itself is the access token for printing.
 * Designed to be opened in a new tab; browser print dialog handles the rest.
 *
 * source=shop  → queries ncr_workflow by ncrNumber
 * source=rec   → queries rec_ncr_forms by recNcrNumber
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { ncrWorkflow, recNcrForms } from '../../../db/schema.js';
import { eq } from 'drizzle-orm';

function fmt(val: unknown): string {
  if (val === null || val === undefined || val === '') return '—';
  if (val instanceof Date) {
    return val.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  }
  return String(val);
}

function fmtDateTime(val: unknown): string {
  if (val === null || val === undefined) return '—';
  if (val instanceof Date) {
    return val.toLocaleString('en-US', {
      year: 'numeric', month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  }
  return String(val);
}

function stepRow(
  stepNum: number,
  label: string,
  signedBy: unknown,
  signedAt: unknown,
  stamp?: unknown,
): string {
  const signed = signedBy && String(signedBy).trim() !== '';
  const statusBadge = signed
    ? `<span class="badge badge-signed">SIGNED</span>`
    : `<span class="badge badge-pending">PENDING</span>`;

  return `
    <tr class="step-row ${signed ? 'step-signed' : 'step-pending'}">
      <td class="step-num">Step ${stepNum}</td>
      <td class="step-label">${label}</td>
      <td class="step-status">${statusBadge}</td>
      <td class="step-signer">${fmt(signedBy)}</td>
      ${stamp !== undefined ? `<td class="step-stamp">${fmt(stamp)}</td>` : ''}
      <td class="step-date">${fmtDateTime(signedAt)}</td>
    </tr>`;
}

function fieldRow(label: string, value: unknown, wide = false): string {
  return `
    <tr>
      <td class="field-label">${label}</td>
      <td class="field-value${wide ? ' field-wide' : ''}">${fmt(value)}</td>
    </tr>`;
}

function buildShopHtml(r: typeof ncrWorkflow.$inferSelect): string {
  const statusClass =
    r.ncrStatus === 'CLOSED' ? 'status-closed'
    : r.ncrStatus === 'STEP4_SIGNED' ? 'status-step4'
    : r.supersededBy ? 'status-superseded'
    : 'status-open';

  const supersededBanner = r.supersededBy
    ? `<div class="supersede-banner">⚠ This NCR has been superseded by <strong>${r.supersededBy}</strong></div>`
    : '';
  const supersedesBanner = r.supersedes
    ? `<div class="supersedes-banner">↩ This NCR supersedes <strong>${r.supersedes}</strong></div>`
    : '';

  return `
    ${supersededBanner}${supersedesBanner}
    <div class="doc-header">
      <div class="doc-title-block">
        <div class="doc-type">NON-CONFORMANCE REPORT</div>
        <div class="doc-number">${r.ncrNumber}</div>
      </div>
      <div class="doc-meta-block">
        <div class="doc-status ${statusClass}">${r.ncrStatus}</div>
        <div class="doc-date">Initiated: ${fmt(r.createdAt)}</div>
      </div>
    </div>

    <section class="form-section">
      <div class="section-title">Section 1 — Identification</div>
      <table class="field-table">
        ${fieldRow('Aircraft S/N', r.aircraftSN)}
        ${fieldRow('Task Number', r.taskNumber)}
        ${fieldRow('Work Order', r.workOrder)}
        ${fieldRow('NC Type', r.ncType)}
        ${fieldRow('Severity', r.severity)}
        ${fieldRow('Initiated By', r.initiatedBy)}
        ${fieldRow('NC Description', r.ncDescription, true)}
      </table>
    </section>

    <section class="form-section">
      <div class="section-title">Section 2 — Detailed Description</div>
      <table class="field-table">
        ${fieldRow('Detailed Description', r.ncDetailedDesc, true)}
      </table>
    </section>

    <section class="form-section">
      <div class="section-title">Section 3 — Disposition</div>
      <table class="field-table">
        ${fieldRow('Disposition', r.disposition)}
        ${fieldRow('Disposition Notes', r.dispositionNotes, true)}
        ${fieldRow('Root Cause Category', r.rootCauseCategory)}
        ${fieldRow('Root Cause Description', r.rootCauseDescription, true)}
      </table>
    </section>

    <section class="form-section">
      <div class="section-title">Section 4 — Corrective Action</div>
      <table class="field-table">
        ${fieldRow('Corrective Action', r.correctiveAction, true)}
        ${fieldRow('Responsible Party', r.responsibleParty)}
        ${fieldRow('Due Date', r.dueDate)}
      </table>
    </section>

    <section class="form-section">
      <div class="section-title">Workflow Sign-Off Summary</div>
      <table class="step-table">
        <thead>
          <tr>
            <th>Step</th>
            <th>Description</th>
            <th>Status</th>
            <th>Signed By</th>
            <th>Stamp</th>
            <th>Date / Time</th>
          </tr>
        </thead>
        <tbody>
          ${stepRow(1, 'Inspector — Initial Write-Up', r.step1SignedBy, r.step1SignedAt)}
          ${stepRow(2, 'MRB Engineer — Detailed Description', r.step2SignedBy, r.step2SignedAt)}
          ${stepRow(3, 'MRB Engineer — Disposition & Root Cause', r.step3SignedBy, r.step3SignedAt)}
          ${stepRow(4, 'Manufacturing Engineer — Corrective Action', r.step4SignedBy, r.step4SignedAt)}
          ${stepRow(5, 'Technician — Implementation Verification', r.step5SignedBy, r.step5SignedAt, r.techStamp)}
          ${stepRow(6, 'QA — Final Sign-Off & Closure', r.step6SignedBy, r.step6SignedAt, r.qaApprovalStamp)}
        </tbody>
      </table>
    </section>`;
}

function buildRecHtml(r: typeof recNcrForms.$inferSelect): string {
  const statusClass =
    r.ncrStatus === 'CLOSED' ? 'status-closed'
    : r.ncrStatus === 'STEP4_SIGNED' ? 'status-step4'
    : r.supersededBy ? 'status-superseded'
    : 'status-open';

  const supersededBanner = r.supersededBy
    ? `<div class="supersede-banner">⚠ This RNCR has been superseded by <strong>${r.supersededBy}</strong></div>`
    : '';
  const supersedesBanner = r.supersedes
    ? `<div class="supersedes-banner">↩ This RNCR supersedes <strong>${r.supersedes}</strong></div>`
    : '';

  return `
    ${supersededBanner}${supersedesBanner}
    <div class="doc-header">
      <div class="doc-title-block">
        <div class="doc-type">RECEIVING NON-CONFORMANCE REPORT</div>
        <div class="doc-number">${r.recNcrNumber}</div>
      </div>
      <div class="doc-meta-block">
        <div class="doc-status ${statusClass}">${r.ncrStatus}</div>
        <div class="doc-date">Initiated: ${fmt(r.createdAt)}</div>
      </div>
    </div>

    <section class="form-section">
      <div class="section-title">Section 1 — Receiving Identification</div>
      <table class="field-table">
        ${fieldRow('PO Number', r.poNumber)}
        ${fieldRow('Kit Number', r.kitNumber)}
        ${fieldRow('Part Number', r.partNumber)}
        ${fieldRow('Part Description', r.partDescription)}
        ${fieldRow('Lot Number', r.lotNumber)}
        ${fieldRow('Serial Number', r.serialNumber)}
        ${fieldRow('Quantity', r.quantity)}
        ${fieldRow('NC Type', r.ncType)}
        ${fieldRow('Severity', r.severity)}
        ${fieldRow('Initiated By', r.initiatedBy)}
        ${fieldRow('NC Description', r.ncDescription, true)}
      </table>
    </section>

    <section class="form-section">
      <div class="section-title">Section 2 — Detailed Description</div>
      <table class="field-table">
        ${fieldRow('Detailed Description', r.ncDetailedDesc, true)}
      </table>
    </section>

    <section class="form-section">
      <div class="section-title">Section 3 — Disposition</div>
      <table class="field-table">
        ${fieldRow('Disposition', r.disposition)}
        ${fieldRow('Disposition Notes', r.dispositionNotes, true)}
        ${fieldRow('Root Cause Category', r.rootCauseCategory)}
        ${fieldRow('Root Cause Description', r.rootCauseDescription, true)}
      </table>
    </section>

    <section class="form-section">
      <div class="section-title">Section 4 — Corrective Action</div>
      <table class="field-table">
        ${fieldRow('Corrective Action', r.correctiveAction, true)}
        ${fieldRow('Responsible Party', r.responsibleParty)}
        ${fieldRow('Due Date', r.dueDate)}
      </table>
    </section>

    <section class="form-section">
      <div class="section-title">Workflow Sign-Off Summary</div>
      <table class="step-table">
        <thead>
          <tr>
            <th>Step</th>
            <th>Description</th>
            <th>Status</th>
            <th>Signed By</th>
            <th>Stamp</th>
            <th>Date / Time</th>
          </tr>
        </thead>
        <tbody>
          ${stepRow(1, 'Inspector — Initial Write-Up', r.step1SignedBy, r.step1SignedAt)}
          ${stepRow(2, 'MRB Engineer — Detailed Description', r.step2SignedBy, r.step2SignedAt)}
          ${stepRow(3, 'MRB Engineer — Disposition & Root Cause', r.step3SignedBy, r.step3SignedAt)}
          ${stepRow(4, 'Manufacturing Engineer — Corrective Action', r.step4SignedBy, r.step4SignedAt)}
          ${stepRow(5, 'Technician — Implementation Verification', r.step5SignedBy, r.step5SignedAt, r.techStamp)}
          ${stepRow(6, 'QA — Final Sign-Off & Closure', r.step6SignedBy, r.step6SignedAt, r.qaApprovalStamp)}
        </tbody>
      </table>
    </section>`;
}

const CSS = `
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  body {
    font-family: 'Segoe UI', Arial, sans-serif;
    font-size: 11px;
    color: #111;
    background: #fff;
    padding: 24px 32px;
    max-width: 900px;
    margin: 0 auto;
  }

  /* ── Page header ── */
  .page-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    border-bottom: 2px solid #111;
    padding-bottom: 10px;
    margin-bottom: 16px;
  }
  .company-name {
    font-size: 15px;
    font-weight: 700;
    letter-spacing: 0.04em;
    color: #111;
  }
  .company-sub {
    font-size: 10px;
    color: #555;
    margin-top: 2px;
  }
  .print-meta {
    font-size: 10px;
    color: #666;
    text-align: right;
  }

  /* ── Document header ── */
  .doc-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    background: #f4f4f4;
    border: 1px solid #ccc;
    border-radius: 4px;
    padding: 12px 16px;
    margin-bottom: 14px;
  }
  .doc-type {
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.08em;
    color: #555;
    text-transform: uppercase;
    margin-bottom: 4px;
  }
  .doc-number {
    font-size: 20px;
    font-weight: 700;
    color: #111;
    letter-spacing: 0.02em;
  }
  .doc-meta-block { text-align: right; }
  .doc-date { font-size: 10px; color: #666; margin-top: 6px; }

  /* ── Status badge ── */
  .doc-status {
    display: inline-block;
    padding: 3px 10px;
    border-radius: 3px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .status-open    { background: #e8f4fd; color: #1565c0; border: 1px solid #90caf9; }
  .status-step4   { background: #e3f2fd; color: #0277bd; border: 1px solid #4fc3f7; }
  .status-closed  { background: #e8f5e9; color: #2e7d32; border: 1px solid #a5d6a7; }
  .status-superseded { background: #fff3e0; color: #e65100; border: 1px solid #ffcc80; }

  /* ── Supersede banners ── */
  .supersede-banner {
    background: #fff3e0;
    border: 1px solid #ffcc80;
    border-radius: 3px;
    padding: 6px 12px;
    font-size: 11px;
    color: #bf360c;
    margin-bottom: 10px;
  }
  .supersedes-banner {
    background: #f3e5f5;
    border: 1px solid #ce93d8;
    border-radius: 3px;
    padding: 6px 12px;
    font-size: 11px;
    color: #6a1b9a;
    margin-bottom: 10px;
  }

  /* ── Form sections ── */
  .form-section {
    margin-bottom: 14px;
    border: 1px solid #ddd;
    border-radius: 3px;
    overflow: hidden;
    page-break-inside: avoid;
  }
  .section-title {
    background: #222;
    color: #fff;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    padding: 5px 10px;
  }

  /* ── Field table ── */
  .field-table {
    width: 100%;
    border-collapse: collapse;
  }
  .field-table tr:nth-child(even) { background: #fafafa; }
  .field-label {
    width: 180px;
    padding: 5px 10px;
    font-weight: 600;
    color: #444;
    font-size: 10px;
    border-right: 1px solid #e0e0e0;
    vertical-align: top;
    white-space: nowrap;
  }
  .field-value {
    padding: 5px 10px;
    color: #111;
    font-size: 11px;
    vertical-align: top;
  }
  .field-wide {
    white-space: pre-wrap;
    word-break: break-word;
  }

  /* ── Step table ── */
  .step-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 10px;
  }
  .step-table thead tr {
    background: #444;
    color: #fff;
  }
  .step-table th {
    padding: 5px 8px;
    text-align: left;
    font-weight: 600;
    letter-spacing: 0.04em;
    font-size: 9px;
    text-transform: uppercase;
  }
  .step-table td { padding: 5px 8px; border-bottom: 1px solid #e8e8e8; }
  .step-num   { font-weight: 700; white-space: nowrap; width: 48px; }
  .step-label { color: #333; }
  .step-signer { font-weight: 600; }
  .step-stamp  { color: #555; }
  .step-date  { white-space: nowrap; color: #555; }
  .step-signed  { background: #f1f8f1; }
  .step-pending { background: #fff; color: #888; }

  /* ── Badges ── */
  .badge {
    display: inline-block;
    padding: 2px 6px;
    border-radius: 2px;
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }
  .badge-signed  { background: #c8e6c9; color: #1b5e20; }
  .badge-pending { background: #f5f5f5; color: #9e9e9e; border: 1px solid #e0e0e0; }

  /* ── Footer ── */
  .page-footer {
    margin-top: 20px;
    border-top: 1px solid #ccc;
    padding-top: 8px;
    display: flex;
    justify-content: space-between;
    font-size: 9px;
    color: #999;
  }

  /* ── Print overrides ── */
  @media print {
    body { padding: 12px 16px; }
    .no-print { display: none !important; }
    .form-section { page-break-inside: avoid; }
    @page { margin: 0.6in 0.5in; size: letter portrait; }
  }

  /* ── Screen-only print button ── */
  .print-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    background: #111;
    color: #fff;
    border: none;
    border-radius: 4px;
    padding: 8px 18px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    margin-bottom: 16px;
  }
  .print-btn:hover { background: #333; }
  @media print { .print-btn { display: none; } }
`;

export default async function handler(req: Request, res: Response) {
  try {
    const ncrNumber = (req.query.ncrNumber as string | undefined)?.trim();
    const source    = ((req.query.source as string | undefined) ?? 'shop').toLowerCase();

    if (!ncrNumber) {
      return res.status(400).send('<p>Missing required query param: ncrNumber</p>');
    }

    let bodyHtml = '';
    let docTitle = ncrNumber;

    if (source === 'rec') {
      const rows = await db
        .select()
        .from(recNcrForms)
        .where(eq(recNcrForms.recNcrNumber, ncrNumber))
        .limit(1);

      if (!rows.length) {
        return res.status(404).send(`<p>Rec-NCR not found: ${ncrNumber}</p>`);
      }
      bodyHtml = buildRecHtml(rows[0]);
      docTitle = rows[0].recNcrNumber;
    } else {
      const rows = await db
        .select()
        .from(ncrWorkflow)
        .where(eq(ncrWorkflow.ncrNumber, ncrNumber))
        .limit(1);

      if (!rows.length) {
        return res.status(404).send(`<p>NCR not found: ${ncrNumber}</p>`);
      }
      bodyHtml = buildShopHtml(rows[0]);
      docTitle = rows[0].ncrNumber;
    }

    const printedAt = new Date().toLocaleString('en-US', {
      year: 'numeric', month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>NCR Print — ${docTitle}</title>
  <style>${CSS}</style>
</head>
<body>
  <div class="page-header">
    <div>
      <div class="company-name">ShopTrack 360</div>
      <div class="company-sub">Quality Management System</div>
    </div>
    <div class="print-meta">
      <div>Printed: ${printedAt}</div>
      <div style="margin-top:2px;font-size:9px;">CONTROLLED COPY — VERIFY CURRENCY BEFORE USE</div>
    </div>
  </div>

  <button class="print-btn no-print" onclick="window.print()">
    &#128438; Print / Save as PDF
  </button>

  ${bodyHtml}

  <div class="page-footer">
    <span>ShopTrack 360 — Non-Conformance Report</span>
    <span>${docTitle}</span>
    <span>Printed: ${printedAt}</span>
  </div>
</body>
</html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (err) {
    res.status(500).send(`<p>Error generating print view: ${String(err)}</p>`);
  }
}
