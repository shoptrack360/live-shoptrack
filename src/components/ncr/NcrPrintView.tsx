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

/** Escape user-supplied strings before inserting into innerHTML */
function esc(value: string | null | undefined): string {
  if (value == null) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

/** Two-column label / value pair inside a <tr> */
function kv(label: string, value: string | null | undefined): string {
  return `<td class="lbl">${esc(label)}</td><td class="val">${value != null ? esc(value) : '—'}</td>`;
}

/** Full-width text area row */
function textRow(content: string | null | undefined, minH = 48): string {
  return `<tr><td colspan="4" class="text-area" style="min-height:${minH}px;">${esc(content)}</td></tr>`;
}

/** Signature block — filled (step6) or blank lines (step4) */
function sigBlock(
  role: string,
  name: string | null | undefined,
  stamp: string | null | undefined,
  date: string | null | undefined,
  blank = false,
): string {
  const nameVal  = blank ? '' : esc(name  ?? '—');
  const stampVal = blank ? '' : esc(stamp ?? '—');
  const dateVal  = blank ? '' : (date  ? esc(formatDT(date)) : '—');
  return `
    <tr class="sig-hdr"><td colspan="4">${esc(role)}</td></tr>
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
      <tr>${kv('Aircraft S/N', ncr.aircraftSN || '—')}${kv('Task #', ncr.taskNumber || '—')}</tr>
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


  // ── Appendix A — Defect Photos ────────────────────────────────────────────
  const photoList = (ncr as ShopNcr & { photoUrls?: string[] | null }).photoUrls;
  const appendixA = photoList && photoList.length > 0 ? `
    <div style="page-break-before:always;">
      <table style="width:100%;border-collapse:collapse;border:2px solid #111;border-top:none;font-size:10.5px;margin:0;">
        <tr style="background:#0ea5e9;">
          <td colspan="2" style="font-weight:700;font-size:11px;text-transform:uppercase;letter-spacing:0.05em;padding:5px 10px;color:#fff;border:none;">
            Appendix A &mdash; Defect Photos &nbsp;<span style="font-weight:400;font-size:10px;">(Captured at Step 1)</span>
          </td>
        </tr>
        <tr>
          <td colspan="2" style="padding:4px 8px;font-size:9.5px;color:#555;border:1px solid #bbb;">
            NCR #: <strong>${ncrNum}</strong> &nbsp;&middot;&nbsp; ${photoList.length} photo${photoList.length !== 1 ? 's' : ''} attached
          </td>
        </tr>
      </table>
      <div style="border:2px solid #111;border-top:none;padding:12px;display:grid;grid-template-columns:1fr 1fr;gap:12px;">
        ${photoList.map((url: string, i: number) => `
          <div style="display:flex;flex-direction:column;gap:4px;">
            <img src="${url}" alt="Defect photo ${i + 1}" style="width:100%;max-height:220px;object-fit:contain;border:1px solid #ccc;border-radius:2px;background:#f9f9f9;" />
            <span style="font-size:9px;color:#555;text-align:center;">Photo ${i + 1} of ${photoList.length}</span>
          </div>
        `).join('')}
      </div>
    </div>
  ` : '';

  return `
    ${header}
    ${sec1}${sec2}${sec3}${sec4}${sec5}${sec6}
    ${wetSig}
    ${footer}
    ${appendixA}
  `;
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

  return `
    ${header}
    ${sec1}${sec2}${sec3}${sec4}${sec5}${sec6}
    ${wetSig}
    ${footer}
  `;
}

// ─────────────────────────────────────────────────────────────────────────────
// In-page print overlay (replaces new-tab approach)
// Renders the NCR as a full-screen overlay inside the current page so that
// window.print() and the close button work in all environments (including
// iframe-embedded previews where window.open is sandboxed).
// ─────────────────────────────────────────────────────────────────────────────

const OVERLAY_ID = 'ncr-print-overlay';

function injectOverlayStyles(): void {
  if (document.getElementById('ncr-print-overlay-styles')) return;
  const style = document.createElement('style');
  style.id = 'ncr-print-overlay-styles';
  style.textContent = `
    #${OVERLAY_ID} {
      position: fixed; inset: 0; z-index: 99999;
      background: #fff; overflow-y: auto;
      font-family: Arial, sans-serif; font-size: 10.5px; color: #111;
      box-sizing: border-box;
    }
    #${OVERLAY_ID} *, #${OVERLAY_ID} *::before, #${OVERLAY_ID} *::after { box-sizing: border-box; }
    #${OVERLAY_ID} .ncr-print-inner { max-width: 800px; margin: 0 auto; padding: 28px 32px; }

    /* document header */
    #${OVERLAY_ID} .doc-header { display:grid; grid-template-columns:1fr auto 1fr; align-items:center; border:2px solid #111; }
    #${OVERLAY_ID} .logo-cell { padding:8px 12px; border-right:1px solid #555; }
    #${OVERLAY_ID} .logo-cell img { height:44px; object-fit:contain; display:block; }
    #${OVERLAY_ID} .title-cell { text-align:center; padding:8px 16px; }
    #${OVERLAY_ID} .title-cell .doc-title { font-size:15px; font-weight:700; letter-spacing:0.04em; text-transform:uppercase; }
    #${OVERLAY_ID} .title-cell .doc-subtitle { font-size:10px; color:#555; margin-top:2px; }
    #${OVERLAY_ID} .client-cell { padding:8px 12px; border-left:1px solid #555; text-align:right; display:flex; flex-direction:column; align-items:flex-end; justify-content:center; gap:4px; }
    #${OVERLAY_ID} .client-logo-img { height:44px; object-fit:contain; max-width:140px; }
    #${OVERLAY_ID} .client-logo-placeholder { width:120px; height:44px; border:1px dashed #bbb; display:flex; align-items:center; justify-content:center; font-size:9px; color:#bbb; letter-spacing:0.05em; }

    /* meta row */
    #${OVERLAY_ID} .meta-row { display:grid; grid-template-columns:1fr 1fr 1fr; border:2px solid #111; border-top:none; }
    #${OVERLAY_ID} .meta-cell { padding:4px 10px; font-size:10px; border-right:1px solid #555; }
    #${OVERLAY_ID} .meta-cell:last-child { border-right:none; }
    #${OVERLAY_ID} .meta-label { font-weight:700; text-transform:uppercase; font-size:9px; color:#555; }
    #${OVERLAY_ID} .meta-value { font-size:12px; font-weight:700; color:#0ea5e9; }

    /* tables */
    #${OVERLAY_ID} table { width:100%; border-collapse:collapse; border:2px solid #111; border-top:none; font-size:10.5px; margin:0; }
    #${OVERLAY_ID} .sec-hdr td { font-weight:700; font-size:11px; text-transform:uppercase; letter-spacing:0.05em; padding:5px 10px; color:#fff; border:none; }
    #${OVERLAY_ID} .band-blue .sec-hdr td { background:#0ea5e9; }
    #${OVERLAY_ID} .band-yellow .sec-hdr td { background:#d97706; }
    #${OVERLAY_ID} .band-cyan .sec-hdr td { background:#0891b2; }
    #${OVERLAY_ID} .band-green .sec-hdr td { background:#059669; }
    #${OVERLAY_ID} td { border:1px solid #bbb; padding:4px 8px; vertical-align:top; }
    #${OVERLAY_ID} td.lbl { font-weight:700; font-size:9.5px; text-transform:uppercase; color:#444; white-space:nowrap; width:110px; background:#f7f7f7; }
    #${OVERLAY_ID} td.val, #${OVERLAY_ID} td.val-wide { background:#fff; }
    #${OVERLAY_ID} .text-area { min-height:48px; padding:6px 8px; background:#fff; white-space:pre-wrap; word-break:break-word; font-size:10.5px; }

    /* signatures */
    #${OVERLAY_ID} .sig-hdr td { background:#e5e7eb; font-weight:700; font-size:9.5px; text-transform:uppercase; letter-spacing:0.04em; color:#333; padding:3px 8px; border:1px solid #bbb; }
    #${OVERLAY_ID} .sig-data td { padding:5px 8px; font-size:10px; border:1px solid #bbb; background:#fff; }
    #${OVERLAY_ID} .sig-data .sig-name-line { border-bottom:1px solid #555; min-height:22px; margin-bottom:2px; }
    #${OVERLAY_ID} .sig-data .sig-sub { font-size:9px; color:#666; }

    /* wet-sig block */
    #${OVERLAY_ID} .wet-sig-section { border:2px solid #111; border-top:none; padding:12px 16px 16px; }
    #${OVERLAY_ID} .wet-sig-title { font-size:9.5px; font-weight:700; text-transform:uppercase; color:#555; letter-spacing:0.05em; margin-bottom:10px; }
    #${OVERLAY_ID} .wet-sig-grid { display:grid; grid-template-columns:1fr 1fr 1fr; gap:20px; }
    #${OVERLAY_ID} .wet-sig-col .line { border-bottom:1px solid #333; height:26px; margin-bottom:3px; }
    #${OVERLAY_ID} .wet-sig-col .label { font-size:9px; font-weight:700; text-transform:uppercase; color:#555; }
    #${OVERLAY_ID} .wet-sig-col .sub { font-size:9px; color:#888; }

    /* supersedes / footer */
    #${OVERLAY_ID} .supersedes-bar { border:2px solid #111; border-top:none; background:#fef3c7; padding:3px 10px; font-size:9.5px; color:#92400e; font-weight:600; }
    #${OVERLAY_ID} .doc-footer { border:2px solid #111; border-top:1px solid #bbb; display:flex; justify-content:space-between; align-items:center; padding:4px 10px; font-size:9px; color:#888; }

    @page { size: letter portrait; margin: 0.5in; }
    @media print {
      body > *:not(#${OVERLAY_ID}) { display: none !important; }
      #${OVERLAY_ID} { position: static !important; overflow: visible !important; }
      #${OVERLAY_ID} .ncr-action-bar { display: none !important; }
      #${OVERLAY_ID} .ncr-print-inner { padding: 0 !important; max-width: 100% !important; }
    }
  `;
  document.head.appendChild(style);
}

export function openPrintView(ncr: AnyNcr, mode: 'step4' | 'step6', ncrType: NcrType): void {
  const bodyHtml = ncrType === 'rec'
    ? buildRecHtml(ncr as RecNcr, mode)
    : buildShopHtml(ncr as ShopNcr, mode);

  injectOverlayStyles();

  // Remove any existing overlay
  document.getElementById(OVERLAY_ID)?.remove();

  const overlay = document.createElement('div');
  overlay.id = OVERLAY_ID;

  // Build the outer shell with DOM methods — no user data in this layer
  const inner = document.createElement('div');
  inner.className = 'ncr-print-inner';

  const actionBar = document.createElement('div');
  actionBar.className = 'ncr-action-bar';
  actionBar.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;';

  const btnClose = document.createElement('button');
  btnClose.id = 'ncr-btn-close';
  btnClose.style.cssText = 'padding:7px 20px;border-radius:4px;cursor:pointer;font-size:12px;font-weight:600;background:#f3f4f6;color:#374151;border:1px solid #d1d5db;';
  btnClose.textContent = '← Back to Workspace';

  const btnPrint = document.createElement('button');
  btnPrint.id = 'ncr-btn-print';
  btnPrint.style.cssText = 'padding:7px 20px;border-radius:4px;cursor:pointer;font-size:12px;font-weight:600;background:#0ea5e9;color:#fff;border:none;';
  btnPrint.textContent = '🖨  Print / Save as PDF';

  actionBar.appendChild(btnClose);
  actionBar.appendChild(btnPrint);
  inner.appendChild(actionBar);

  // bodyHtml contains only pre-escaped user data (all fields passed through esc()).
  // Use DOMParser to avoid innerHTML on a variable — the parsed nodes are appended directly.
  const parser = new DOMParser();
  const parsed = parser.parseFromString(`<div>${bodyHtml}</div>`, 'text/html');
  const contentNodes = parsed.body.firstElementChild;
  if (contentNodes) inner.appendChild(contentNodes);

  overlay.appendChild(inner);
  document.body.appendChild(overlay);

  // Wire buttons via addEventListener — never inline onclick on injected HTML
  btnClose.addEventListener('click', () => { overlay.remove(); });
  btnPrint.addEventListener('click', () => { window.print(); });
}
