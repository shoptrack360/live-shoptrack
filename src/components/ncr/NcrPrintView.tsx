/**
 * NcrPrintView — opens a new browser tab with a print-optimized layout
 * that matches the official Non-Conformance Report paper template.
 *
 * Two templates:
 *   • Shop NCR  (ncrType === 'shop') — NCR-XXXX series
 *   • Receiving NCR (ncrType === 'rec') — RNCR-XXXX series
 *
 * Step 4 print : Sections 1–4 filled + blank wet-sig lines for Steps 5 & 6
 * Step 6 print : Full NCR — all 6 sections with signed data
 *
 * Logo swap:
 *   • Left  = ShopTrack 360 logo  (always)
 *   • Right = Client logo slot     (/airo-assets/images/ncr-template/client-logo)
 *             Falls back to a dashed placeholder box when the slot is empty.
 *
 * Usage: openPrintView(ncr, 'step4' | 'step6', ncrType)
 */
import type { ShopNcr, RecNcr, AnyNcr, NcrType } from './types';
import { formatDT } from './types';

const ORIGIN      = typeof window !== 'undefined' ? window.location.origin : '';
const LST_LOGO    = `${ORIGIN}/airo-assets/images/logo/horizontal`;
const CLIENT_LOGO = `${ORIGIN}/airo-assets/images/ncr-template/client-logo`;

// ─────────────────────────────────────────────────────────────────────────────
// Shared CSS
// ─────────────────────────────────────────────────────────────────────────────
const CSS = `
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  font-family: Arial, sans-serif;
  font-size: 10.5px;
  color: #111;
  background: #fff;
  padding: 28px 32px;
}
.page { max-width: 800px; margin: 0 auto; }

/* action bar */
.action-bar {
  display: flex; justify-content: space-between; align-items: center;
  margin-bottom: 16px;
}
.btn { padding: 7px 20px; border-radius: 4px; cursor: pointer; font-size: 12px; font-weight: 600; }
.btn-close  { background: #f3f4f6; color: #374151; border: 1px solid #d1d5db; }
.btn-print  { background: #0ea5e9; color: #fff; border: none; }

/* document header */
.doc-header {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  border: 2px solid #111;
  margin-bottom: 0;
}
.logo-cell {
  padding: 8px 12px;
  border-right: 1px solid #555;
}
.logo-cell img { height: 44px; object-fit: contain; display: block; }
.title-cell {
  text-align: center;
  padding: 8px 16px;
}
.title-cell .doc-title {
  font-size: 15px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase;
}
.title-cell .doc-subtitle {
  font-size: 10px; color: #555; margin-top: 2px;
}
.client-cell {
  padding: 8px 12px;
  border-left: 1px solid #555;
  text-align: right;
  display: flex; flex-direction: column; align-items: flex-end; justify-content: center;
  gap: 4px;
}
.client-logo-img { height: 44px; object-fit: contain; max-width: 140px; }
.client-logo-placeholder {
  width: 120px; height: 44px;
  border: 1px dashed #bbb;
  display: flex; align-items: center; justify-content: center;
  font-size: 9px; color: #bbb; letter-spacing: 0.05em;
}

/* meta row (NCR #, Rev, Date) */
.meta-row {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  border: 2px solid #111;
  border-top: none;
  margin-bottom: 0;
}
.meta-cell {
  padding: 4px 10px;
  font-size: 10px;
  border-right: 1px solid #555;
}
.meta-cell:last-child { border-right: none; }
.meta-label { font-weight: 700; text-transform: uppercase; font-size: 9px; color: #555; }
.meta-value { font-size: 12px; font-weight: 700; color: #0ea5e9; }

/* section tables */
table {
  width: 100%;
  border-collapse: collapse;
  border: 2px solid #111;
  border-top: none;
  margin-bottom: 0;
  font-size: 10.5px;
}
table + table { border-top: none; }

/* section header row */
.sec-hdr td {
  font-weight: 700;
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 5px 10px;
  color: #fff;
  border: none;
}
.band-blue   .sec-hdr td { background: #0ea5e9; }
.band-yellow .sec-hdr td { background: #d97706; }
.band-cyan   .sec-hdr td { background: #0891b2; }
.band-green  .sec-hdr td { background: #059669; }

/* field rows */
td {
  border: 1px solid #bbb;
  padding: 4px 8px;
  vertical-align: top;
}
td.lbl {
  font-weight: 700;
  font-size: 9.5px;
  text-transform: uppercase;
  color: #444;
  white-space: nowrap;
  width: 110px;
  background: #f7f7f7;
}
td.val { background: #fff; }
td.val-wide { background: #fff; }

/* text area rows */
.text-area {
  min-height: 48px;
  padding: 6px 8px;
  background: #fff;
  white-space: pre-wrap;
  word-break: break-word;
  font-size: 10.5px;
}

/* signature rows */
.sig-hdr td {
  background: #e5e7eb;
  font-weight: 700;
  font-size: 9.5px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: #333;
  padding: 3px 8px;
  border: 1px solid #bbb;
}
.sig-data td {
  padding: 5px 8px;
  font-size: 10px;
  border: 1px solid #bbb;
  background: #fff;
}
.sig-data .sig-name-line {
  border-bottom: 1px solid #555;
  min-height: 22px;
  margin-bottom: 2px;
}
.sig-data .sig-sub { font-size: 9px; color: #666; }

/* blank wet-sig block */
.wet-sig-section {
  border: 2px solid #111;
  border-top: none;
  padding: 12px 16px 16px;
}
.wet-sig-title {
  font-size: 9.5px; font-weight: 700; text-transform: uppercase;
  color: #555; letter-spacing: 0.05em; margin-bottom: 10px;
}
.wet-sig-grid {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 20px;
}
.wet-sig-col .line {
  border-bottom: 1px solid #333;
  height: 26px;
  margin-bottom: 3px;
}
.wet-sig-col .label {
  font-size: 9px; font-weight: 700; text-transform: uppercase; color: #555;
}
.wet-sig-col .sub {
  font-size: 9px; color: #888;
}

/* supersedes notice */
.supersedes-bar {
  border: 2px solid #111;
  border-top: none;
  background: #fef3c7;
  padding: 3px 10px;
  font-size: 9.5px;
  color: #92400e;
  font-weight: 600;
}

/* footer */
.doc-footer {
  border: 2px solid #111;
  border-top: 1px solid #bbb;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 4px 10px;
  font-size: 9px;
  color: #888;
}

@page {
  size: letter portrait;
  margin: 0.5in;
}

@media print {
  .action-bar { display: none !important; }
  body { padding: 0; background: #fff; }
  .page { max-width: 100%; }
}
`;

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

/** Two-column label / value pair inside a <tr> */
function kv(label: string, value: string | null | undefined): string {
  return `<td class="lbl">${label}</td><td class="val">${value ?? '—'}</td>`;
}

/** Full-width text area row */
function textRow(content: string | null | undefined, minH = 48): string {
  return `<tr><td colspan="4" class="text-area" style="min-height:${minH}px;">${content ?? ''}</td></tr>`;
}

/** Signature block — filled (step6) or blank lines (step4) */
function sigBlock(
  role: string,
  name: string | null | undefined,
  stamp: string | null | undefined,
  date: string | null | undefined,
  blank = false,
): string {
  const nameVal  = blank ? '' : (name  ?? '—');
  const stampVal = blank ? '' : (stamp ?? '—');
  const dateVal  = blank ? '' : (date  ? formatDT(date) : '—');
  return `
    <tr class="sig-hdr"><td colspan="4">${role}</td></tr>
    <tr class="sig-data">
      <td style="width:33%;">
        <div class="sig-name-line">${nameVal}</div>
        <div class="sig-sub">Name / Signature</div>
      </td>
      <td style="width:22%;">
        <div class="sig-name-line">${stampVal}</div>
        <div class="sig-sub">Stamp #</div>
      </td>
      <td style="width:22%;">
        <div class="sig-name-line">${dateVal}</div>
        <div class="sig-sub">Date</div>
      </td>
      <td style="width:23%;border-left:1px solid #bbb;">
        <div class="sig-name-line"></div>
        <div class="sig-sub">Initials</div>
      </td>
    </tr>`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Shop NCR template
// ─────────────────────────────────────────────────────────────────────────────
function buildShopHtml(ncr: ShopNcr, mode: 'step4' | 'step6'): string {
  const ncrNum = ncr.ncrNumber;
  const today  = new Date().toLocaleDateString('en-US');

  const header = `
    <div class="doc-header">
      <div class="logo-cell">
        <img src="${LST_LOGO}" alt="ShopTrack 360" />
      </div>
      <div class="title-cell">
        <div class="doc-title">Non-Conformance Report</div>
        <div class="doc-subtitle">Shop / Manufacturing</div>
      </div>
      <div class="client-cell">
        <img class="client-logo-img" src="${CLIENT_LOGO}"
          alt="Client Logo"
          onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" />
        <div class="client-logo-placeholder" style="display:none;">CLIENT LOGO</div>
      </div>
    </div>
    <div class="meta-row">
      <div class="meta-cell">
        <div class="meta-label">NCR Number</div>
        <div class="meta-value">${ncrNum}</div>
      </div>
      <div class="meta-cell">
        <div class="meta-label">Revision</div>
        <div class="meta-value">Rev 1</div>
      </div>
      <div class="meta-cell">
        <div class="meta-label">Print Date</div>
        <div class="meta-value" style="color:#111;">${today}</div>
      </div>
    </div>
    ${ncr.supersedes ? `<div class="supersedes-bar">⚠ Supersedes: ${ncr.supersedes}</div>` : ''}`;

  // Section 1 — Condition Report
  const sec1 = `
    <table class="band-blue">
      <tr class="sec-hdr"><td colspan="4">Section 1 — Condition Report &nbsp;<span style="font-weight:400;font-size:10px;">(Inspector)</span></td></tr>
      <tr>${kv('Aircraft S/N', ncr.aircraftSN)}${kv('Task #', ncr.taskNumber)}</tr>
      <tr>${kv('Work Order #', ncr.workOrder)}${kv('Reported By', ncr.initiatedBy)}</tr>
      <tr>${kv('NC Type', ncr.ncType)}${kv('Severity', ncr.severity)}</tr>
      <tr>${kv('Date Initiated', formatDT(ncr.createdAt))}${kv('NCR #', ncrNum)}</tr>
      <tr><td colspan="4" class="lbl" style="border-bottom:none;">Non-Conformance Description</td></tr>
      ${textRow(ncr.ncDescription, 60)}
      ${sigBlock('Inspector Sign-Off', ncr.step1SignedBy, null, ncr.step1SignedAt)}
    </table>`;

  // Section 2 — Mfg Engineer Investigation
  const sec2 = `
    <table class="band-yellow">
      <tr class="sec-hdr"><td colspan="4">Section 2 — Mfg Engineer Investigation &nbsp;<span style="font-weight:400;font-size:10px;">(Manufacturing Engineer)</span></td></tr>
      <tr><td colspan="4" class="lbl" style="border-bottom:none;">Detailed Non-Conformance Description</td></tr>
      ${textRow(ncr.ncDetailedDesc, 72)}
      ${sigBlock('Manufacturing Engineer Sign-Off', ncr.step2SignedBy, null, ncr.step2SignedAt)}
    </table>`;

  // Section 3 — MRB Disposition
  const sec3 = `
    <table class="band-yellow">
      <tr class="sec-hdr"><td colspan="4">Section 3 — MRB Disposition &nbsp;<span style="font-weight:400;font-size:10px;">(MRB Engineer)</span></td></tr>
      <tr>${kv('Disposition', ncr.disposition)}${kv('Root Cause Category', ncr.rootCauseCategory)}</tr>
      <tr><td colspan="4" class="lbl" style="border-bottom:none;">Disposition Notes</td></tr>
      ${textRow(ncr.dispositionNotes, 52)}
      <tr><td colspan="4" class="lbl" style="border-bottom:none;">Root Cause Description</td></tr>
      ${textRow(ncr.rootCauseDescription, 52)}
      ${sigBlock('MRB Engineer Sign-Off', ncr.step3SignedBy, null, ncr.step3SignedAt)}
    </table>`;

  // Section 4 — Corrective Action
  const step4Sig = mode === 'step4'
    ? sigBlock('Manufacturing Engineer Sign-Off', null, null, null, true)
    : sigBlock('Manufacturing Engineer Sign-Off', ncr.step4SignedBy, null, ncr.step4SignedAt);

  const sec4 = `
    <table class="band-yellow">
      <tr class="sec-hdr"><td colspan="4">Section 4 — Corrective / Preventive Action &nbsp;<span style="font-weight:400;font-size:10px;">(Manufacturing Engineer)</span></td></tr>
      <tr>${kv('Responsible Party', ncr.responsibleParty)}${kv('Due Date', ncr.dueDate)}</tr>
      <tr><td colspan="4" class="lbl" style="border-bottom:none;">Corrective Action Detail</td></tr>
      ${textRow(ncr.correctiveAction, 72)}
      ${step4Sig}
    </table>`;

  // Section 5 — Tech Sign-Off (step6 only)
  const sec5 = mode === 'step6' ? `
    <table class="band-cyan">
      <tr class="sec-hdr"><td colspan="4">Section 5 — Correction Made By &nbsp;<span style="font-weight:400;font-size:10px;">(Technician)</span></td></tr>
      <tr>${kv('Tech Stamp #', ncr.techStamp)}${kv('Responsible Party', ncr.responsibleParty)}</tr>
      ${sigBlock('Technician Sign-Off', ncr.step5SignedBy, ncr.techStamp, ncr.step5SignedAt)}
    </table>` : '';

  // Section 6 — QA Approval (step6 only)
  const sec6 = mode === 'step6' ? `
    <table class="band-green">
      <tr class="sec-hdr"><td colspan="4">Section 6 — QA Approval &nbsp;<span style="font-weight:400;font-size:10px;">(Quality Assurance)</span></td></tr>
      <tr>${kv('QA Approval Stamp #', ncr.qaApprovalStamp)}<td colspan="2"></td></tr>
      ${sigBlock('QA Sign-Off', ncr.step6SignedBy, ncr.qaApprovalStamp, ncr.step6SignedAt)}
    </table>` : '';

  // Wet-sig block for step4
  const wetSig = mode === 'step4' ? `
    <div class="wet-sig-section">
      <div class="wet-sig-title">To be completed after corrective action is performed (Steps 5 &amp; 6):</div>
      <div class="wet-sig-grid">
        <div class="wet-sig-col">
          <div class="line"></div>
          <div class="label">Correction Made By</div>
          <div class="sub">Tech Stamp #</div>
        </div>
        <div class="wet-sig-col">
          <div class="line"></div>
          <div class="label">QA Approval</div>
          <div class="sub">QA Stamp #</div>
        </div>
        <div class="wet-sig-col">
          <div class="line"></div>
          <div class="label">Date Closed</div>
          <div class="sub">MM / DD / YYYY</div>
        </div>
      </div>
    </div>` : '';

  const footer = `
    <div class="doc-footer">
      <span>ShopTrack 360 &nbsp;·&nbsp; Non-Conformance Report &nbsp;·&nbsp; Shop / Manufacturing</span>
      <span>${ncrNum} &nbsp;·&nbsp; Rev 1 &nbsp;·&nbsp; ${today}</span>
    </div>`;

  return page(ncrNum, 'NCR Print', CSS, `
    ${header}
    ${sec1}${sec2}${sec3}${sec4}${sec5}${sec6}
    ${wetSig}
    ${footer}
  `);
}

// ─────────────────────────────────────────────────────────────────────────────
// Receiving NCR template
// ─────────────────────────────────────────────────────────────────────────────
function buildRecHtml(ncr: RecNcr, mode: 'step4' | 'step6'): string {
  const ncrNum = ncr.recNcrNumber;
  const today  = new Date().toLocaleDateString('en-US');

  const header = `
    <div class="doc-header">
      <div class="logo-cell">
        <img src="${LST_LOGO}" alt="ShopTrack 360" />
      </div>
      <div class="title-cell">
        <div class="doc-title">Non-Conformance Report</div>
        <div class="doc-subtitle">Receiving Inspection</div>
      </div>
      <div class="client-cell">
        <img class="client-logo-img" src="${CLIENT_LOGO}"
          alt="Client Logo"
          onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" />
        <div class="client-logo-placeholder" style="display:none;">CLIENT LOGO</div>
      </div>
    </div>
    <div class="meta-row">
      <div class="meta-cell">
        <div class="meta-label">RNCR Number</div>
        <div class="meta-value">${ncrNum}</div>
      </div>
      <div class="meta-cell">
        <div class="meta-label">Revision</div>
        <div class="meta-value">Rev 1</div>
      </div>
      <div class="meta-cell">
        <div class="meta-label">Print Date</div>
        <div class="meta-value" style="color:#111;">${today}</div>
      </div>
    </div>
    ${ncr.supersedes ? `<div class="supersedes-bar">⚠ Supersedes: ${ncr.supersedes}</div>` : ''}`;

  // Section 1 — Receiving Condition Report
  const sec1 = `
    <table class="band-blue">
      <tr class="sec-hdr"><td colspan="4">Section 1 — Receiving Condition Report &nbsp;<span style="font-weight:400;font-size:10px;">(Inspector)</span></td></tr>
      <tr>${kv('RNCR #', ncr.recNcrNumber)}${kv('PO #', ncr.poNumber)}</tr>
      <tr>${kv('Kit #', ncr.kitNumber)}${kv('Part #', ncr.partNumber)}</tr>
      <tr><td class="lbl">Part Description</td><td class="val-wide" colspan="3">${ncr.partDescription ?? '—'}</td></tr>
      <tr>${kv('Lot #', ncr.lotNumber)}${kv('Serial #', ncr.serialNumber)}</tr>
      <tr>${kv('Quantity', String(ncr.quantity ?? '—'))}${kv('Reported By', ncr.initiatedBy)}</tr>
      <tr>${kv('NC Type', ncr.ncType)}${kv('Severity', ncr.severity)}</tr>
      <tr>${kv('Date Initiated', formatDT(ncr.createdAt))}${kv('RNCR #', ncrNum)}</tr>
      <tr><td colspan="4" class="lbl" style="border-bottom:none;">Non-Conformance Description</td></tr>
      ${textRow(ncr.ncDescription, 60)}
      ${sigBlock('Inspector Sign-Off', ncr.step1SignedBy, null, ncr.step1SignedAt)}
    </table>`;

  // Section 2 — Mfg Engineer Investigation
  const sec2 = `
    <table class="band-yellow">
      <tr class="sec-hdr"><td colspan="4">Section 2 — Mfg Engineer Investigation &nbsp;<span style="font-weight:400;font-size:10px;">(Manufacturing Engineer)</span></td></tr>
      <tr><td colspan="4" class="lbl" style="border-bottom:none;">Detailed Non-Conformance Description</td></tr>
      ${textRow(ncr.ncDetailedDesc, 72)}
      ${sigBlock('Manufacturing Engineer Sign-Off', ncr.step2SignedBy, null, ncr.step2SignedAt)}
    </table>`;

  // Section 3 — MRB Disposition
  const sec3 = `
    <table class="band-yellow">
      <tr class="sec-hdr"><td colspan="4">Section 3 — MRB Disposition &nbsp;<span style="font-weight:400;font-size:10px;">(MRB Engineer)</span></td></tr>
      <tr>${kv('Disposition', ncr.disposition)}${kv('Root Cause Category', ncr.rootCauseCategory)}</tr>
      <tr><td colspan="4" class="lbl" style="border-bottom:none;">Disposition Notes</td></tr>
      ${textRow(ncr.dispositionNotes, 52)}
      <tr><td colspan="4" class="lbl" style="border-bottom:none;">Root Cause Description</td></tr>
      ${textRow(ncr.rootCauseDescription, 52)}
      ${sigBlock('MRB Engineer Sign-Off', ncr.step3SignedBy, null, ncr.step3SignedAt)}
    </table>`;

  // Section 4 — Corrective Action
  const step4Sig = mode === 'step4'
    ? sigBlock('Manufacturing Engineer Sign-Off', null, null, null, true)
    : sigBlock('Manufacturing Engineer Sign-Off', ncr.step4SignedBy, null, ncr.step4SignedAt);

  const sec4 = `
    <table class="band-yellow">
      <tr class="sec-hdr"><td colspan="4">Section 4 — Corrective / Preventive Action &nbsp;<span style="font-weight:400;font-size:10px;">(Manufacturing Engineer)</span></td></tr>
      <tr>${kv('Responsible Party', ncr.responsibleParty)}${kv('Due Date', ncr.dueDate)}</tr>
      <tr><td colspan="4" class="lbl" style="border-bottom:none;">Corrective Action Detail</td></tr>
      ${textRow(ncr.correctiveAction, 72)}
      ${step4Sig}
    </table>`;

  // Section 5 — Tech Sign-Off (step6 only)
  const sec5 = mode === 'step6' ? `
    <table class="band-cyan">
      <tr class="sec-hdr"><td colspan="4">Section 5 — Correction Made By &nbsp;<span style="font-weight:400;font-size:10px;">(Technician)</span></td></tr>
      <tr>${kv('Tech Stamp #', ncr.techStamp)}${kv('Responsible Party', ncr.responsibleParty)}</tr>
      ${sigBlock('Technician Sign-Off', ncr.step5SignedBy, ncr.techStamp, ncr.step5SignedAt)}
    </table>` : '';

  // Section 6 — QA Approval (step6 only)
  const sec6 = mode === 'step6' ? `
    <table class="band-green">
      <tr class="sec-hdr"><td colspan="4">Section 6 — QA Approval &nbsp;<span style="font-weight:400;font-size:10px;">(Quality Assurance)</span></td></tr>
      <tr>${kv('QA Approval Stamp #', ncr.qaApprovalStamp)}<td colspan="2"></td></tr>
      ${sigBlock('QA Sign-Off', ncr.step6SignedBy, ncr.qaApprovalStamp, ncr.step6SignedAt)}
    </table>` : '';

  // Wet-sig block for step4
  const wetSig = mode === 'step4' ? `
    <div class="wet-sig-section">
      <div class="wet-sig-title">To be completed after corrective action is performed (Steps 5 &amp; 6):</div>
      <div class="wet-sig-grid">
        <div class="wet-sig-col">
          <div class="line"></div>
          <div class="label">Correction Made By</div>
          <div class="sub">Tech Stamp #</div>
        </div>
        <div class="wet-sig-col">
          <div class="line"></div>
          <div class="label">QA Approval</div>
          <div class="sub">QA Stamp #</div>
        </div>
        <div class="wet-sig-col">
          <div class="line"></div>
          <div class="label">Date Closed</div>
          <div class="sub">MM / DD / YYYY</div>
        </div>
      </div>
    </div>` : '';

  const footer = `
    <div class="doc-footer">
      <span>ShopTrack 360 &nbsp;·&nbsp; Non-Conformance Report &nbsp;·&nbsp; Receiving Inspection</span>
      <span>${ncrNum} &nbsp;·&nbsp; Rev 1 &nbsp;·&nbsp; ${today}</span>
    </div>`;

  return page(ncrNum, 'RNCR Print', CSS, `
    ${header}
    ${sec1}${sec2}${sec3}${sec4}${sec5}${sec6}
    ${wetSig}
    ${footer}
  `);
}

// ─────────────────────────────────────────────────────────────────────────────
// HTML page wrapper
// ─────────────────────────────────────────────────────────────────────────────
function page(ncrNum: string, titleSuffix: string, css: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${ncrNum} — ${titleSuffix}</title>
  <style>${css}</style>
</head>
<body>
  <div class="page">
    <div class="action-bar">
      <button class="btn btn-close" onclick="if(window.opener&&!window.opener.closed){window.close();}else{window.location.href='/ncr';}">← Back to Workspace</button>
      <button class="btn btn-print" onclick="window.print();">🖨&nbsp; Print / Save as PDF</button>
    </div>
    ${body}
  </div>
</body>
</html>`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Public entry point
// ─────────────────────────────────────────────────────────────────────────────
export function openPrintView(ncr: AnyNcr, mode: 'step4' | 'step6', ncrType: NcrType): void {
  const html = ncrType === 'rec'
    ? buildRecHtml(ncr as RecNcr, mode)
    : buildShopHtml(ncr as ShopNcr, mode);

  // Open a blank window first, then write HTML directly into it.
  // This keeps window.opener intact so the "← Back" button and
  // window.print() both work correctly across all browsers.
  const win = window.open('', '_blank');
  if (!win) return;
  win.document.open();
  win.document.write(html);
  win.document.close();
}
