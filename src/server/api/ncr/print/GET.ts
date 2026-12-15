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
      year: 'numeric', month: 'numeric', day: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  }
  return String(val);
}

// Step header color palette — matches the reference form's color progression
const STEP_COLORS: Record<number, { bg: string; text: string }> = {
  1: { bg: '#c0392b', text: '#fff' },   // red
  2: { bg: '#e67e22', text: '#fff' },   // orange
  3: { bg: '#8e44ad', text: '#fff' },   // purple
  4: { bg: '#2980b9', text: '#fff' },   // blue
  5: { bg: '#16a085', text: '#fff' },   // teal
  6: { bg: '#27ae60', text: '#fff' },   // green
};

function signedRow(signedBy: unknown, signedAt: unknown, stamp?: unknown): string {
  const signed = signedBy && String(signedBy).trim() !== '';
  if (!signed) return '';
  const stampStr = stamp && String(stamp).trim() !== '' ? ` (Stamp #${stamp})` : '';
  return `
    <div class="signed-row">
      ✓ Signed by <strong>${fmt(signedBy)}${stampStr}</strong> &nbsp;·&nbsp; ${fmtDateTime(signedAt)}
    </div>`;
}

function pendingRow(): string {
  return `<div class="pending-row">Awaiting signature</div>`;
}

function twoCol(label1: string, val1: unknown, label2: string, val2: unknown): string {
  return `
    <div class="two-col">
      <div class="field-block">
        <div class="field-label">${label1}</div>
        <div class="field-value">${fmt(val1)}</div>
      </div>
      <div class="field-block">
        <div class="field-label">${label2}</div>
        <div class="field-value">${fmt(val2)}</div>
      </div>
    </div>`;
}

function oneCol(label: string, val: unknown): string {
  return `
    <div class="field-block full-width">
      <div class="field-label">${label}</div>
      <div class="field-value field-multiline">${fmt(val)}</div>
    </div>`;
}

function stepCard(
  stepNum: number,
  title: string,
  role: string,
  body: string,
  signedBy: unknown,
  signedAt: unknown,
  stamp?: unknown,
): string {
  // eslint-disable-next-line security/detect-object-injection
  const color = STEP_COLORS[stepNum] ?? { bg: '#555', text: '#fff' };
  const signed = signedBy && String(signedBy).trim() !== '';
  return `
    <div class="step-card">
      <div class="step-header" style="background:${color.bg};color:${color.text};">
        <span class="step-title">Step ${stepNum} — ${title}</span>
        <span class="step-role">${role}</span>
      </div>
      <div class="step-body">
        ${body}
        ${signed ? signedRow(signedBy, signedAt, stamp) : pendingRow()}
      </div>
    </div>`;
}

// ── Shop NCR ─────────────────────────────────────────────────────────────────
function buildShopHtml(r: typeof ncrWorkflow.$inferSelect, printedAt: string): string {
  const isShop = true; void isShop;
  const statusLabel = r.ncrStatus ?? 'OPEN';
  const stepLabel = `Step ${r.currentStep} of 6`;

  const supersededBanner = r.supersededBy
    ? `<div class="alert-banner alert-warn">⚠ This NCR has been superseded by <strong>${r.supersededBy}</strong></div>`
    : '';
  const supersedesBanner = r.supersedes
    ? `<div class="alert-banner alert-info">↩ This NCR supersedes <strong>${r.supersedes}</strong></div>`
    : '';

  return `
    <div class="itar-bar">ITAR CONTROLLED — AUTHORIZED PERSONNEL ONLY — EXPORT CONTROLLED DOCUMENT</div>

    ${supersededBanner}${supersedesBanner}

    <!-- Identity block -->
    <div class="identity-block">
      <div class="identity-left">
        <div class="ncr-number-row">
          <span class="ncr-number">${r.ncrNumber}</span>
          <span class="severity-badge severity-${(r.severity ?? '').toLowerCase().replace(/\s+/g, '-')}">${fmt(r.severity)}</span>
          <span class="type-tag">SHOP NCR</span>
        </div>
        <div class="identity-meta">
          Aircraft S/N: <strong>${fmt(r.aircraftSN)}</strong>
          &nbsp;·&nbsp; Task: <strong>${fmt(r.taskNumber ?? '—')}</strong>
          &nbsp;·&nbsp; WO: <strong>${fmt(r.workOrder)}</strong>
        </div>
        <div class="identity-meta">
          Initiated By: <strong>${fmt(r.initiatedBy)}</strong>
          &nbsp;·&nbsp; Type: <strong>${fmt(r.ncType)}</strong>
        </div>
      </div>
      <div class="identity-right">
        <div class="status-badge status-${statusLabel.toLowerCase().replace(/_/g, '-')}">${statusLabel}</div>
        <div class="step-indicator">${stepLabel}</div>
        <div class="print-time">Printed: ${printedAt}</div>
      </div>
    </div>

    <!-- Step 1 -->
    ${stepCard(1, 'NC Identification', 'Inspector / QA',
      twoCol('NCR NUMBER', r.ncrNumber, 'NC TYPE', r.ncType) +
      twoCol('SEVERITY', r.severity, 'AIRCRAFT S/N', r.aircraftSN) +
      twoCol('TASK NUMBER', r.taskNumber ?? '—', 'WORK ORDER', r.workOrder) +
      oneCol('NON-CONFORMANCE DESCRIPTION', r.ncDescription),
      r.step1SignedBy, r.step1SignedAt
    )}

    <!-- Step 2 -->
    ${stepCard(2, 'Detailed Investigation', 'Inspector / QA',
      oneCol('DETAILED DESCRIPTION', r.ncDetailedDesc),
      r.step2SignedBy, r.step2SignedAt
    )}

    <!-- Step 3 -->
    ${stepCard(3, 'Root Cause & Disposition', 'Engineering / QA',
      twoCol('ROOT CAUSE CATEGORY', r.rootCauseCategory, 'DISPOSITION', r.disposition) +
      oneCol('ROOT CAUSE DESCRIPTION', r.rootCauseDescription) +
      oneCol('DISPOSITION NOTES', r.dispositionNotes),
      r.step3SignedBy, r.step3SignedAt
    )}

    <!-- Step 4 -->
    ${stepCard(4, 'Corrective Action / Mfg Plan', 'Manufacturing Engineer',
      twoCol('RESPONSIBLE PARTY', r.responsibleParty, 'DUE DATE', r.dueDate) +
      oneCol('CORRECTIVE ACTION', r.correctiveAction),
      r.step4SignedBy, r.step4SignedAt
    )}

    <!-- Step 5 -->
    ${stepCard(5, 'Tech Execution', 'Technician',
      twoCol('TECH STAMP #', r.techStamp, '', ''),
      r.step5SignedBy, r.step5SignedAt, r.techStamp
    )}

    <!-- Step 6 -->
    ${stepCard(6, 'QA Final Approval', 'QA Inspector',
      twoCol('QA APPROVAL STAMP #', r.qaApprovalStamp, '', ''),
      r.step6SignedBy, r.step6SignedAt, r.qaApprovalStamp
    )}

    <div class="doc-footer">
      <span>ShopTrack 360 &nbsp;·&nbsp; ${r.ncrNumber} &nbsp;·&nbsp; SHOP Non-Conformance Report</span>
      <span>ITAR Controlled &nbsp;·&nbsp; AS9100 Compliant &nbsp;·&nbsp; Printed: ${printedAt}</span>
    </div>`;
}

// ── Rec NCR ──────────────────────────────────────────────────────────────────
function buildRecHtml(r: typeof recNcrForms.$inferSelect, printedAt: string): string {
  const statusLabel = r.ncrStatus ?? 'OPEN';
  const stepLabel = `Step ${r.currentStep} of 6`;

  const supersededBanner = r.supersededBy
    ? `<div class="alert-banner alert-warn">⚠ This RNCR has been superseded by <strong>${r.supersededBy}</strong></div>`
    : '';
  const supersedesBanner = r.supersedes
    ? `<div class="alert-banner alert-info">↩ This RNCR supersedes <strong>${r.supersedes}</strong></div>`
    : '';

  return `
    <div class="itar-bar">ITAR CONTROLLED — AUTHORIZED PERSONNEL ONLY — EXPORT CONTROLLED DOCUMENT</div>

    ${supersededBanner}${supersedesBanner}

    <!-- Identity block -->
    <div class="identity-block">
      <div class="identity-left">
        <div class="ncr-number-row">
          <span class="ncr-number">${r.recNcrNumber}</span>
          <span class="severity-badge severity-${(r.severity ?? '').toLowerCase().replace(/\s+/g, '-')}">${fmt(r.severity)}</span>
          <span class="type-tag">RECEIVING NCR</span>
        </div>
        <div class="identity-meta">
          PO #: <strong>${fmt(r.poNumber)}</strong>
          &nbsp;·&nbsp; ${r.recPath === 'part' ? 'Part #' : 'Kit #'}: <strong>${fmt(r.recPath === 'part' ? r.partNumber : r.kitNumber)}</strong>
          ${r.recPath === 'part' && r.lotNumber ? `&nbsp;·&nbsp; Lot #: <strong>${fmt(r.lotNumber)}</strong>` : ''}
        </div>
        <div class="identity-meta">
          Initiated By: <strong>${fmt(r.initiatedBy)}</strong>
          &nbsp;·&nbsp; Type: <strong>${fmt(r.ncType)}</strong>
          &nbsp;·&nbsp; Qty: <strong>${fmt(String(r.quantity))}</strong>
          &nbsp;·&nbsp; <span style="font-size:9px;opacity:0.7;">${r.recPath === 'part' ? 'PART-BASED' : 'KIT-BASED'}</span>
        </div>
      </div>
      <div class="identity-right">
        <div class="status-badge status-${statusLabel.toLowerCase().replace(/_/g, '-')}">${statusLabel}</div>
        <div class="step-indicator">${stepLabel}</div>
        <div class="print-time">Printed: ${printedAt}</div>
      </div>
    </div>

    <!-- Step 1 -->
    ${stepCard(1, 'Receiving Identification', 'Inspector / QA',
      twoCol('RNCR NUMBER', r.recNcrNumber, 'NC TYPE', r.ncType) +
      twoCol('SEVERITY', r.severity, 'QUANTITY', String(r.quantity)) +
      twoCol('PO NUMBER', r.poNumber, r.recPath === 'part' ? 'PART NUMBER' : 'KIT NUMBER', r.recPath === 'part' ? r.partNumber : r.kitNumber) +
      twoCol('PART DESCRIPTION', r.partDescription, r.recPath === 'part' ? 'LOT NUMBER' : 'RECEIVING TYPE', r.recPath === 'part' ? (r.lotNumber ?? '—') : 'Kit-based') +
      twoCol('SERIAL NUMBER', r.serialNumber, 'RECEIVING TYPE', r.recPath === 'part' ? 'Part-based' : 'Kit-based') +
      oneCol('NON-CONFORMANCE DESCRIPTION', r.ncDescription),
      r.step1SignedBy, r.step1SignedAt
    )}

    <!-- Step 2 -->
    ${stepCard(2, 'Detailed Investigation', 'Inspector / QA',
      oneCol('DETAILED DESCRIPTION', r.ncDetailedDesc),
      r.step2SignedBy, r.step2SignedAt
    )}

    <!-- Step 3 -->
    ${stepCard(3, 'Root Cause & Disposition', 'Engineering / QA',
      twoCol('ROOT CAUSE CATEGORY', r.rootCauseCategory, 'DISPOSITION', r.disposition) +
      oneCol('ROOT CAUSE DESCRIPTION', r.rootCauseDescription) +
      oneCol('DISPOSITION NOTES', r.dispositionNotes),
      r.step3SignedBy, r.step3SignedAt
    )}

    <!-- Step 4 -->
    ${stepCard(4, 'Corrective Action / Mfg Plan', 'Manufacturing Engineer',
      twoCol('RESPONSIBLE PARTY', r.responsibleParty, 'DUE DATE', r.dueDate) +
      oneCol('CORRECTIVE ACTION', r.correctiveAction),
      r.step4SignedBy, r.step4SignedAt
    )}

    <!-- Step 5 -->
    ${stepCard(5, 'Tech Execution', 'Technician',
      twoCol('TECH STAMP #', r.techStamp, '', ''),
      r.step5SignedBy, r.step5SignedAt, r.techStamp
    )}

    <!-- Step 6 -->
    ${stepCard(6, 'QA Final Approval', 'QA Inspector',
      twoCol('QA APPROVAL STAMP #', r.qaApprovalStamp, '', ''),
      r.step6SignedBy, r.step6SignedAt, r.qaApprovalStamp
    )}

    <div class="doc-footer">
      <span>ShopTrack 360 &nbsp;·&nbsp; ${r.recNcrNumber} &nbsp;·&nbsp; RECEIVING Non-Conformance Report</span>
      <span>ITAR Controlled &nbsp;·&nbsp; AS9100 Compliant &nbsp;·&nbsp; Printed: ${printedAt}</span>
    </div>`;
}

// ── CSS ───────────────────────────────────────────────────────────────────────
const CSS = `
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  body {
    font-family: 'Segoe UI', Arial, sans-serif;
    font-size: 11px;
    color: #111;
    background: #f0f0f0;
    padding: 0;
  }

  .page-wrap {
    max-width: 960px;
    margin: 0 auto;
    background: #fff;
    padding: 0 0 32px 0;
  }

  /* ── ITAR bar ── */
  .itar-bar {
    background: #1a1a2e;
    color: #e0e0e0;
    text-align: center;
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.12em;
    padding: 5px 12px;
    text-transform: uppercase;
  }

  /* ── Alert banners ── */
  .alert-banner {
    padding: 6px 16px;
    font-size: 11px;
    font-weight: 600;
  }
  .alert-warn { background: #fff3cd; color: #856404; border-bottom: 1px solid #ffc107; }
  .alert-info { background: #e8f4fd; color: #0c5460; border-bottom: 1px solid #bee5eb; }

  /* ── Identity block ── */
  .identity-block {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    padding: 14px 20px 12px;
    border-bottom: 2px solid #222;
    background: #fff;
  }
  .identity-left { flex: 1; }
  .identity-right { text-align: right; flex-shrink: 0; margin-left: 16px; }

  .ncr-number-row {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 6px;
    flex-wrap: wrap;
  }
  .ncr-number {
    font-size: 22px;
    font-weight: 800;
    color: #111;
    letter-spacing: 0.01em;
  }
  .severity-badge {
    padding: 2px 8px;
    border-radius: 3px;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .severity-critical  { background: #c0392b; color: #fff; }
  .severity-major     { background: #e67e22; color: #fff; }
  .severity-minor     { background: #f1c40f; color: #333; }
  .severity-          { background: #ccc;    color: #555; }

  .type-tag {
    padding: 2px 8px;
    border-radius: 3px;
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    background: #2c3e50;
    color: #fff;
  }

  .identity-meta {
    font-size: 11px;
    color: #444;
    margin-bottom: 3px;
  }

  .status-badge {
    display: inline-block;
    padding: 3px 10px;
    border-radius: 3px;
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    margin-bottom: 4px;
  }
  .status-open         { background: #d6eaf8; color: #1a5276; }
  .status-step4-signed { background: #d4e6f1; color: #1f618d; }
  .status-closed       { background: #d5f5e3; color: #1e8449; }
  .status-rejected     { background: #fadbd8; color: #922b21; }

  .step-indicator {
    font-size: 10px;
    color: #777;
    margin-bottom: 2px;
  }
  .print-time {
    font-size: 9px;
    color: #999;
  }

  /* ── Step cards ── */
  .step-card {
    margin: 10px 16px 0;
    border: 1px solid #ddd;
    border-radius: 3px;
    overflow: hidden;
    page-break-inside: avoid;
  }

  .step-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 6px 12px;
  }
  .step-title {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.04em;
  }
  .step-role {
    font-size: 9px;
    opacity: 0.85;
    letter-spacing: 0.06em;
  }

  .step-body {
    padding: 10px 12px 0;
    background: #fff;
  }

  /* ── Field layout ── */
  .two-col {
    display: flex;
    gap: 0;
    margin-bottom: 8px;
  }
  .field-block {
    flex: 1;
    padding-right: 16px;
  }
  .field-block.full-width {
    flex: none;
    width: 100%;
    padding-right: 0;
    margin-bottom: 8px;
  }
  .field-label {
    font-size: 8px;
    font-weight: 700;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: #888;
    margin-bottom: 2px;
  }
  .field-value {
    font-size: 11px;
    color: #111;
    font-weight: 500;
  }
  .field-multiline {
    white-space: pre-wrap;
    word-break: break-word;
    line-height: 1.5;
    background: #fafafa;
    border: 1px solid #eee;
    border-radius: 2px;
    padding: 5px 8px;
    font-size: 11px;
  }

  /* ── Signed / pending rows ── */
  .signed-row {
    margin-top: 8px;
    padding: 6px 10px;
    background: #eafaf1;
    border-top: 1px solid #a9dfbf;
    font-size: 10px;
    color: #1e8449;
  }
  .pending-row {
    margin-top: 8px;
    padding: 6px 10px;
    background: #f9f9f9;
    border-top: 1px solid #e0e0e0;
    font-size: 10px;
    color: #aaa;
    font-style: italic;
  }

  /* ── Footer ── */
  .doc-footer {
    margin: 16px 16px 0;
    padding-top: 8px;
    border-top: 1px solid #ccc;
    display: flex;
    justify-content: space-between;
    font-size: 9px;
    color: #999;
  }

  /* ── Screen-only print button ── */
  .print-btn-bar {
    padding: 12px 16px 0;
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .print-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    background: #1a1a2e;
    color: #fff;
    border: none;
    border-radius: 4px;
    padding: 7px 16px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    letter-spacing: 0.02em;
  }
  .print-btn:hover { background: #2c3e50; }

  /* ── Print overrides ── */
  @media print {
    body { background: #fff; }
    .page-wrap { max-width: 100%; padding-bottom: 0; }
    .print-btn-bar { display: none !important; }
    .step-card { page-break-inside: avoid; margin: 6px 8px 0; }
    .identity-block { padding: 10px 12px; }
    @page { margin: 0.5in 0.4in; size: letter portrait; }
  }
`;

// ── Handler ───────────────────────────────────────────────────────────────────
export default async function handler(req: Request, res: Response) {
  try {
    const ncrNumber = (req.query.ncrNumber as string | undefined)?.trim();
    const source    = ((req.query.source as string | undefined) ?? 'shop').toLowerCase();

    if (!ncrNumber) {
      return res.status(400).send('<p>Missing required query param: ncrNumber</p>');
    }

    const printedAt = new Date().toLocaleString('en-US', {
      year: 'numeric', month: 'numeric', day: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });

    let bodyHtml = '';
    let docTitle = ncrNumber;

    if (source === 'rec') {
      const rows = await db
        .select()
        .from(recNcrForms)
        .where(eq(recNcrForms.recNcrNumber, ncrNumber))
        .limit(1);
      if (!rows.length) return res.status(404).send(`<p>Rec-NCR not found: ${ncrNumber}</p>`);
      bodyHtml = buildRecHtml(rows[0], printedAt);
      docTitle  = rows[0].recNcrNumber;
    } else {
      const rows = await db
        .select()
        .from(ncrWorkflow)
        .where(eq(ncrWorkflow.ncrNumber, ncrNumber))
        .limit(1);
      if (!rows.length) return res.status(404).send(`<p>NCR not found: ${ncrNumber}</p>`);
      bodyHtml = buildShopHtml(rows[0], printedAt);
      docTitle  = rows[0].ncrNumber;
    }

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>NCR — ${docTitle}</title>
  <style>${CSS}</style>
</head>
<body>
  <div class="page-wrap">
    <div class="print-btn-bar">
      <button class="print-btn" onclick="window.print()">&#128438; Print / Save as PDF</button>
    </div>
    ${bodyHtml}
  </div>
</body>
</html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (err) {
    res.status(500).send(`<p>Error generating print view: ${String(err)}</p>`);
  }
}
