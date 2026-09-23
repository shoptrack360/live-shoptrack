/**
 * NcrPrintView — opens a new browser tab with a print-optimized layout
 * that matches the official Non-Conformance Report template.
 *
 * Step 4 print: Sections 1–4 + blank wet-sig lines for Steps 5 & 6
 * Step 6 print: Full NCR with all signed sections
 *
 * Usage: openPrintView(ncr, 'step4' | 'step6', ncrType)
 */
import type { ShopNcr, RecNcr, AnyNcr, NcrType } from './types';
import { formatDT } from './types';

// ── Logo: absolute URL so the new tab can resolve it ─────────────────────────
const LOGO_URL = `${window.location.origin}/airo-assets/images/logo/horizontal`;

// ── Shared CSS ────────────────────────────────────────────────────────────────
const CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: Arial, sans-serif;
    font-size: 11px;
    color: #111;
    background: #fff;
    padding: 28px 32px;
  }
  .page { max-width: 780px; margin: 0 auto; }

  /* ── top action bar (hidden on print) ── */
  .action-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 18px;
  }
  .btn-close {
    background: #f3f4f6; color: #374151;
    border: 1px solid #d1d5db;
    padding: 7px 18px; border-radius: 4px;
    cursor: pointer; font-size: 12px; font-weight: 600;
  }
  .btn-print {
    background: #0ea5e9; color: #fff;
    border: none;
    padding: 7px 18px; border-radius: 4px;
    cursor: pointer; font-size: 12px; font-weight: 600;
  }

  /* ── document header ── */
  .doc-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 14px;
  }
  .doc-header img { height: 48px; object-fit: contain; }
  .doc-title {
    font-size: 17px; font-weight: 700; text-align: center; flex: 1;
    letter-spacing: 0.02em;
  }
  .doc-ncr-num {
    font-size: 13px; font-weight: 700; color: #0ea5e9;
    text-align: right; min-width: 120px;
  }
  .doc-ncr-sub { font-size: 10px; color: #666; text-align: right; }
  .supersedes { font-size: 10px; color: #888; text-align: right; margin-top: 2px; }

  /* ── section tables ── */
  table {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 10px;
    font-size: 11px;
  }
  th.section-header {
    text-align: left;
    padding: 5px 8px;
    font-size: 11px;
    font-weight: 700;
    border: 1px solid #bbb;
  }
  td {
    border: 1px solid #bbb;
    padding: 4px 7px;
    vertical-align: top;
  }
  td.label { font-weight: 600; color: #444; width: 90px; }
  td.value { background: #fff; }
  td.field-label { font-weight: 600; font-size: 10px; color: #555; padding-bottom: 2px; }

  .text-area-cell {
    border: 1px solid #bbb;
    min-height: 52px;
    padding: 6px 8px;
    background: #fff;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .sig-row td { height: 28px; }
  .sig-label { font-size: 10px; color: #555; font-weight: 600; }

  /* step colour bands */
  .band-blue   { background: #0ea5e9; color: #fff; }
  .band-yellow { background: #f59e0b; color: #fff; }
  .band-cyan   { background: #06b6d4; color: #fff; }
  .band-green  { background: #10b981; color: #fff; }

  /* blank sig lines for step4 wet-sig block */
  .wet-sig-table td { border: none; padding: 6px 10px; }
  .sig-line { border-bottom: 1px solid #333; height: 28px; margin-bottom: 3px; }

  /* page number */
  .page-num { text-align: right; font-size: 10px; color: #aaa; margin-top: 18px; }

  @media print {
    .action-bar { display: none !important; }
    body { padding: 10px 14px; }
  }
`;

// ── Helper: single key/value cell pair ───────────────────────────────────────
function kv(label: string, value: string | null | undefined, wide = false): string {
  const w = wide ? ' colspan="3"' : '';
  return `<td class="label">${label}</td><td class="value"${w}>${value ?? '—'}</td>`;
}

// ── Helper: full-width text area row ─────────────────────────────────────────
function textRow(content: string | null | undefined): string {
  return `<tr><td colspan="4" class="text-area-cell">${content ?? ''}</td></tr>`;
}

// ── Helper: signed-by footer row ─────────────────────────────────────────────
function signedRow(by: string | null | undefined, at: string | null | undefined): string {
  return `<tr class="sig-row">
    <td colspan="2" style="border-top:1px solid #ddd;font-size:10px;color:#555;">
      Date: <strong>${at ? formatDT(at) : '_______________'}</strong>
    </td>
    <td colspan="2" style="border-top:1px solid #ddd;font-size:10px;color:#555;">
      Completed by: <strong>${by ?? '_______________'}</strong>
    </td>
  </tr>`;
}

// ── Helper: blank wet-sig line ────────────────────────────────────────────────
function wetSig(label: string): string {
  return `<td style="padding:6px 12px;border:none;">
    <div class="sig-line"></div>
    <div class="sig-label">${label}</div>
  </td>`;
}

// ── Main HTML builder ─────────────────────────────────────────────────────────
function buildHtml(ncr: AnyNcr, mode: 'step4' | 'step6', ncrType: NcrType): string {
  const isRec  = ncrType === 'rec';
  const ncrNum = isRec ? (ncr as RecNcr).recNcrNumber : (ncr as ShopNcr).ncrNumber;
  const title  = isRec ? 'Non-Conformance Report — Receiving' : 'Non-Conformance Report';

  // ── Document header ──────────────────────────────────────────────────────────
  const header = `
    <div class="doc-header">
      <img src="${LOGO_URL}" alt="Live-ShopTrack" />
      <div class="doc-title">${title}</div>
      <div>
        <div class="doc-ncr-num">${ncrNum}</div>
        <div class="doc-ncr-sub">${isRec ? 'Receiving NCR' : 'Shop NCR'}</div>
        ${ncr.supersedes ? `<div class="supersedes">Supersedes: ${ncr.supersedes}</div>` : ''}
      </div>
    </div>`;

  // ── Section 1 — Establishment of the Non-Conformance ────────────────────────
  let sec1Rows = '';
  if (isRec) {
    const r = ncr as RecNcr;
    sec1Rows = `
      <tr>${kv('RNCR #', r.recNcrNumber)}${kv('PO #', r.poNumber)}</tr>
      <tr>${kv('Kit #', r.kitNumber)}${kv('Part #', r.partNumber)}</tr>
      <tr>${kv('Part Desc.', r.partDescription, true)}</tr>
      <tr>${kv('Lot #', r.lotNumber)}${kv('Serial #', r.serialNumber)}</tr>
      <tr>${kv('Quantity', String(r.quantity ?? '—'))}${kv('Initiated By', ncr.initiatedBy)}</tr>`;
  } else {
    const s = ncr as ShopNcr;
    sec1Rows = `
      <tr>${kv('A/C Serial #', s.aircraftSN)}${kv('Task #', s.taskNumber)}</tr>
      <tr>${kv('Work Order #', s.workOrder)}${kv('Reported By', ncr.initiatedBy)}</tr>`;
  }
  sec1Rows += `
    <tr>${kv('NC Type', ncr.ncType)}${kv('Severity', ncr.severity)}</tr>
    <tr>${kv('Date', formatDT(ncr.createdAt))}${kv('NCR #', ncrNum)}</tr>`;

  const sec1 = `
    <table>
      <tr><th class="section-header band-blue" colspan="4">Establishment of the Non-Conformance</th></tr>
      ${sec1Rows}
      <tr><td colspan="4" class="field-label" style="padding-top:6px;">Non-Conformance Description</td></tr>
      ${textRow(ncr.ncDescription)}
      ${signedRow(ncr.step1SignedBy, ncr.step1SignedAt)}
    </table>`;

  // ── Section 2 — Mfg Engineer Investigation ───────────────────────────────────
  const sec2 = `
    <table>
      <tr><th class="section-header band-yellow" colspan="4">Mfg Engineer Investigation</th></tr>
      ${textRow(ncr.ncDetailedDesc)}
      ${signedRow(ncr.step2SignedBy, ncr.step2SignedAt)}
    </table>`;

  // ── Section 3 — MRB Disposition ──────────────────────────────────────────────
  const sec3 = `
    <table>
      <tr><th class="section-header band-yellow" colspan="4">MRB Disposition</th></tr>
      <tr>${kv('Disposition', ncr.disposition)}${kv('Root Cause', ncr.rootCauseCategory)}</tr>
      <tr><td colspan="4" class="field-label" style="padding-top:6px;">Disposition Notes</td></tr>
      ${textRow(ncr.dispositionNotes)}
      <tr><td colspan="4" class="field-label" style="padding-top:6px;">Root Cause Description</td></tr>
      ${textRow(ncr.rootCauseDescription)}
      ${signedRow(ncr.step3SignedBy, ncr.step3SignedAt)}
    </table>`;

  // ── Section 4 — Written Plan + Corrective Action ─────────────────────────────
  const step4SigOrLine = mode === 'step4'
    ? signedRow(null, null)   // blank lines for wet signature
    : signedRow(ncr.step4SignedBy, ncr.step4SignedAt);

  const sec4 = `
    <table>
      <tr><th class="section-header band-yellow" colspan="4">Written Plan</th></tr>
      <tr>
        <td class="label">ME Written Instruction</td>
        <td>Yes ☐ &nbsp; Ref: ___________</td>
        <td class="label" style="width:40px;">No</td>
        <td>☐</td>
      </tr>
      ${signedRow(mode === 'step4' ? null : ncr.step4SignedBy, mode === 'step4' ? null : ncr.step4SignedAt)}
    </table>
    <table>
      <tr><th class="section-header band-yellow" colspan="4">Corrective Action / Preventive Action</th></tr>
      <tr>
        <td class="label">ME Action Plan</td>
        <td>Yes ☐ &nbsp; Ref: ___________</td>
        <td class="label" style="width:40px;">No</td>
        <td>☐</td>
      </tr>
      <tr><td colspan="4" class="field-label" style="padding-top:6px;">Corrective Action Detail</td></tr>
      ${textRow(ncr.correctiveAction)}
      ${step4SigOrLine}
    </table>`;

  // ── Section 5 — Correction Made By (step6 only) ──────────────────────────────
  const sec5 = mode === 'step6' ? `
    <table>
      <tr><th class="section-header band-cyan" colspan="4">Correction Made by:</th></tr>
      <tr>${kv('Tech Stamp #', ncr.techStamp)}${kv('Responsible Party', ncr.responsibleParty)}</tr>
      ${signedRow(ncr.step5SignedBy, ncr.step5SignedAt)}
    </table>` : '';

  // ── Section 6 — QA Approval (step6 only) ─────────────────────────────────────
  const sec6 = mode === 'step6' ? `
    <table>
      <tr><th class="section-header band-green" colspan="4">QA Approval:</th></tr>
      <tr>${kv('QA Approval Stamp #', ncr.qaApprovalStamp)}<td colspan="2"></td></tr>
      ${signedRow(ncr.step6SignedBy, ncr.step6SignedAt)}
    </table>` : '';

  // ── Wet-sig block for step4 (Steps 5 & 6 to be signed on paper) ──────────────
  const wetSigBlock = mode === 'step4' ? `
    <table class="wet-sig-table" style="margin-top:20px;">
      <tr>
        <th colspan="3" style="text-align:left;font-size:10px;color:#888;border:none;padding:0 10px 6px;font-weight:400;">
          To be completed after corrective action is performed:
        </th>
      </tr>
      <tr>
        ${wetSig('Correction Made By (Tech Stamp)')}
        ${wetSig('QA Approval Stamp')}
        ${wetSig('Date Closed')}
      </tr>
    </table>` : '';

  // ── Assemble full document ────────────────────────────────────────────────────
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${ncrNum} — ${mode === 'step4' ? 'NCR Print (Steps 1–4)' : 'Full NCR'}</title>
  <style>${CSS}</style>
</head>
<body>
  <div class="page">
    <div class="action-bar">
      <button class="btn-close" onclick="window.close()">← Close &amp; Return</button>
      <button class="btn-print" onclick="window.print()">🖨 Print / Save as PDF</button>
    </div>
    ${header}
    ${sec1}
    ${sec2}
    ${sec3}
    ${sec4}
    ${sec5}
    ${sec6}
    ${wetSigBlock}
    <div class="page-num">1</div>
  </div>
</body>
</html>`;
}

export function openPrintView(ncr: AnyNcr, mode: 'step4' | 'step6', ncrType: NcrType): void {
  const html = buildHtml(ncr, mode, ncrType);
  const win = window.open('', '_blank');
  if (!win) return;
  win.document.write(html);
  win.document.close();
}
