/**
 * WoTemplatePrintView — opens a new browser tab with a print-optimised layout
 * for the Work Order Template.
 *
 * Four print modes:
 *   'step3'  — after Parts & Materials sign-off  (Sections 1–3 filled, 4–7 blank wet-sig for shop floor)
 *   'step5'  — after QA Inspection #1 sign-off  (Sections 1–5, wet-sig for 6 & 7)
 *   'step6'  — after QA Final Sign-Off           (Sections 1–6, wet-sig for 7)
 *   'step7'  — after Supervisor Close-Out        (Full document, all 7 sections)
 *
 * Logo layout mirrors NCR print view:
 *   Left  = ShopTrack 360 logo
 *   Right = Client logo slot  (/airo-assets/images/ncr-template/client-logo)
 */
import type { WoTemplate } from './types';

const ORIGIN      = typeof window !== 'undefined' ? window.location.origin : '';
const LST_LOGO    = `${ORIGIN}/airo-assets/images/logo/horizontal`;
const CLIENT_LOGO = `${ORIGIN}/airo-assets/images/ncr-template/client-logo`;

// ─────────────────────────────────────────────────────────────────────────────
// Shared CSS  (same design language as NcrPrintView)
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

.action-bar {
  display: flex; justify-content: space-between; align-items: center;
  margin-bottom: 16px;
}
.btn { padding: 7px 20px; border-radius: 4px; cursor: pointer; font-size: 12px; font-weight: 600; }
.btn-close  { background: #f3f4f6; color: #374151; border: 1px solid #d1d5db; }
.btn-print  { background: #0ea5e9; color: #fff; border: none; }

.doc-header {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  border: 2px solid #111;
  margin-bottom: 0;
}
.logo-cell { padding: 8px 12px; border-right: 1px solid #555; }
.logo-cell img { height: 44px; object-fit: contain; display: block; }
.title-cell { text-align: center; padding: 8px 16px; }
.title-cell .doc-title { font-size: 15px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; }
.title-cell .doc-subtitle { font-size: 10px; color: #555; margin-top: 2px; }
.client-cell {
  padding: 8px 12px; border-left: 1px solid #555;
  text-align: right; display: flex; flex-direction: column;
  align-items: flex-end; justify-content: center; gap: 4px;
}
.client-logo-img { height: 44px; object-fit: contain; max-width: 140px; }
.client-logo-placeholder {
  width: 120px; height: 44px; border: 1px dashed #bbb;
  display: flex; align-items: center; justify-content: center;
  font-size: 9px; color: #bbb; letter-spacing: 0.05em;
}

.meta-row {
  display: grid; grid-template-columns: 1fr 1fr 1fr 1fr;
  border: 2px solid #111; border-top: none; margin-bottom: 0;
}
.meta-cell { padding: 4px 10px; font-size: 10px; border-right: 1px solid #555; }
.meta-cell:last-child { border-right: none; }
.meta-label { font-weight: 700; text-transform: uppercase; font-size: 9px; color: #555; }
.meta-value { font-size: 12px; font-weight: 700; color: #0ea5e9; }

table {
  width: 100%; border-collapse: collapse;
  border: 2px solid #111; border-top: none;
  margin-bottom: 0; font-size: 10.5px;
}
table + table { border-top: none; }

.sec-hdr td {
  font-weight: 700; font-size: 11px; text-transform: uppercase;
  letter-spacing: 0.05em; padding: 5px 10px; color: #fff; border: none;
}
.band-blue   .sec-hdr td { background: #0ea5e9; }
.band-indigo .sec-hdr td { background: #4f46e5; }
.band-yellow .sec-hdr td { background: #d97706; }
.band-teal   .sec-hdr td { background: #0d9488; }
.band-cyan   .sec-hdr td { background: #0891b2; }
.band-green  .sec-hdr td { background: #059669; }
.band-slate  .sec-hdr td { background: #475569; }

td { border: 1px solid #bbb; padding: 4px 8px; vertical-align: top; }
td.lbl {
  font-weight: 700; font-size: 9.5px; text-transform: uppercase;
  color: #444; white-space: nowrap; width: 130px; background: #f7f7f7;
}
td.val { background: #fff; }
td.val-wide { background: #fff; }

.text-area {
  min-height: 48px; padding: 6px 8px; background: #fff;
  white-space: pre-wrap; word-break: break-word; font-size: 10.5px;
}

.sig-hdr td {
  background: #e5e7eb; font-weight: 700; font-size: 9.5px;
  text-transform: uppercase; letter-spacing: 0.04em;
  color: #333; padding: 3px 8px; border: 1px solid #bbb;
}
.sig-data td { padding: 5px 8px; font-size: 10px; border: 1px solid #bbb; background: #fff; }
.sig-data .sig-name-line { border-bottom: 1px solid #555; min-height: 22px; margin-bottom: 2px; }
.sig-data .sig-sub { font-size: 9px; color: #666; }

.wet-sig-section { border: 2px solid #111; border-top: none; padding: 12px 16px 16px; }
.wet-sig-title {
  font-size: 9.5px; font-weight: 700; text-transform: uppercase;
  color: #555; letter-spacing: 0.05em; margin-bottom: 10px;
}
.wet-sig-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 20px; }
.wet-sig-col .line { border-bottom: 1px solid #333; height: 26px; margin-bottom: 3px; }
.wet-sig-col .label { font-size: 9px; font-weight: 700; text-transform: uppercase; color: #555; }
.wet-sig-col .sub { font-size: 9px; color: #888; }

.doc-footer {
  border: 2px solid #111; border-top: 1px solid #bbb;
  display: flex; justify-content: space-between; align-items: center;
  padding: 4px 10px; font-size: 9px; color: #888;
}

@media print {
  .action-bar { display: none !important; }
  body { padding: 10px 14px; }
}
`;

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
function fmt(v: string | null | undefined): string {
  return v ?? '—';
}

function kv(label: string, value: string | null | undefined): string {
  return `<td class="lbl">${label}</td><td class="val">${fmt(value)}</td>`;
}

function textRow(content: string | null | undefined, minH = 48): string {
  return `<tr><td colspan="4" class="text-area" style="min-height:${minH}px;">${content ?? ''}</td></tr>`;
}

function formatDT(v: string | null | undefined): string {
  if (!v) return '—';
  // Plain YYYY-MM-DD — parse as local to avoid UTC day shift, output MM/DD/YYYY
  const plain = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (plain) {
    const [, y, m, d] = plain;
    return `${m}/${d}/${y}`;
  }
  try {
    const dt = new Date(v);
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return `${mm}/${dd}/${dt.getFullYear()}`;
  } catch { return v; }
}

function sigBlock(
  role: string,
  name: string | null | undefined,
  stamp: string | null | undefined,
  date: string | null | undefined,
  blank = false,
): string {
  const nameVal  = blank ? '' : fmt(name);
  const stampVal = blank ? '' : fmt(stamp);
  const dateVal  = blank ? '' : (date ? formatDT(date) : '—');
  return `
    <tr class="sig-hdr"><td colspan="4">${role}</td></tr>
    <tr class="sig-data">
      <td style="width:33%;"><div class="sig-name-line">${nameVal}</div><div class="sig-sub">Name / Signature</div></td>
      <td style="width:22%;"><div class="sig-name-line">${stampVal}</div><div class="sig-sub">Stamp #</div></td>
      <td style="width:22%;"><div class="sig-name-line">${dateVal}</div><div class="sig-sub">Date</div></td>
      <td style="width:23%;border-left:1px solid #bbb;"><div class="sig-name-line"></div><div class="sig-sub">Initials</div></td>
    </tr>`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Build HTML
// ─────────────────────────────────────────────────────────────────────────────
function buildHtml(w: WoTemplate, mode: 'step3' | 'step5' | 'step6' | 'step7'): string {
  const today = new Date().toLocaleDateString('en-US');
  const isMfg = w.woType === 'mfg';
  const docSubtitle = isMfg ? 'Manufacturing / Production' : 'MRO / Maintenance';

  const header = `
    <div class="doc-header">
      <div class="logo-cell"><img src="${LST_LOGO}" alt="ShopTrack 360" /></div>
      <div class="title-cell">
        <div class="doc-title">Work Order Planning</div>
        <div class="doc-subtitle">${docSubtitle}</div>
      </div>
      <div class="client-cell">
        <img class="client-logo-img" src="${CLIENT_LOGO}" alt="Client Logo"
          onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" />
        <div class="client-logo-placeholder" style="display:none;">CLIENT LOGO</div>
      </div>
    </div>
    <div class="meta-row">
      <div class="meta-cell"><div class="meta-label">WO Planning #</div><div class="meta-value">${w.woNumber}</div></div>
      <div class="meta-cell"><div class="meta-label">Aircraft S/N</div><div class="meta-value" style="color:#111;">${fmt(w.aircraftSN)}</div></div>
      <div class="meta-cell"><div class="meta-label">Print Date</div><div class="meta-value" style="color:#111;">${today}</div></div>
    </div>`;

  // Section 1 — WO Initiation
  const sec1 = `
    <table class="band-blue">
      <tr class="sec-hdr"><td colspan="4">Section 1 — WO Initiation &nbsp;<span style="font-weight:400;font-size:10px;">(Inspector / Admin)</span></td></tr>
      <tr>${kv('Task #', w.taskNumber)}${kv('Rev Level', w.revLevel)}</tr>
      <tr>${kv('Initiated By', w.initiatedBy)}${kv('Date Initiated', formatDT(w.createdAt))}</tr>
      <tr><td colspan="4" class="lbl" style="border-bottom:none;">Work Order Description</td></tr>
      ${textRow(w.woDescription, 60)}
      ${sigBlock('Inspector / Admin Sign-Off', w.step1SignedBy, null, w.step1SignedAt)}
    </table>`;

  // Section 2 — Planning Review
  let plannedStepsHtml = '—';
  if (w.plannedSteps) {
    try {
      const steps = JSON.parse(w.plannedSteps) as Array<{ seq: number; description: string }>;
      plannedStepsHtml = steps.map(s => `${s.seq}. ${s.description}`).join('<br/>');
    } catch { plannedStepsHtml = w.plannedSteps; }
  }

  const sec2 = `
    <table class="band-indigo">
      <tr class="sec-hdr"><td colspan="4">Section 2 — Planning Review &nbsp;<span style="font-weight:400;font-size:10px;">(Manufacturing Engineer / Admin)</span></td></tr>
      <tr>${kv('Estimated Hours', w.estimatedHours)}${kv('Material Certs Required', w.materialCertsRequired)}</tr>
      <tr><td colspan="4" class="lbl" style="border-bottom:none;">Scope Notes</td></tr>
      ${textRow(w.scopeNotes, 52)}
      <tr><td colspan="4" class="lbl" style="border-bottom:none;">Special Tooling Required</td></tr>
      ${textRow(w.specialTooling, 40)}
      <tr><td colspan="4" class="lbl" style="border-bottom:none;">Planned Steps (max 10)</td></tr>
      <tr><td colspan="4" class="text-area" style="min-height:60px;">${plannedStepsHtml}</td></tr>
      ${sigBlock('Manufacturing Engineer Sign-Off', w.step2SignedBy, null, w.step2SignedAt)}
    </table>`;

  // Section 3 — Parts & Materials
  const sec3 = `
    <table class="band-yellow">
      <tr class="sec-hdr"><td colspan="4">Section 3 — Parts &amp; Materials &nbsp;<span style="font-weight:400;font-size:10px;">(Manufacturing Engineer / Admin)</span></td></tr>
      <tr><td colspan="4" class="lbl" style="border-bottom:none;">Parts List</td></tr>
      ${textRow(w.partsNotes, 72)}
      ${sigBlock('Manufacturing Engineer Sign-Off', w.step3SignedBy, null, w.step3SignedAt)}
    </table>`;

  // Section 4 — Tech Execution
  const sec4 = `
    <table class="band-teal">
      <tr class="sec-hdr"><td colspan="4">Section 4 — Tech Execution &nbsp;<span style="font-weight:400;font-size:10px;">(Technician / Admin)</span></td></tr>
      <tr>${kv('Actual Hours', w.actualHours)}${kv('Tech Stamp #', w.techStamp)}</tr>
      <tr><td colspan="4" class="lbl" style="border-bottom:none;">Completion Notes</td></tr>
      ${textRow(w.completionNotes, 60)}
      ${sigBlock('Technician Sign-Off', w.step4SignedBy, w.techStamp, w.step4SignedAt)}
    </table>`;

  // Section 5 — QA Inspection #1
  const sec5 = `
    <table class="band-cyan">
      <tr class="sec-hdr"><td colspan="4">Section 5 — QA Inspection #1 &nbsp;<span style="font-weight:400;font-size:10px;">(QA / Admin)</span></td></tr>
      <tr>${kv('Result', w.qa1Result ?? '—')}${kv('QA Stamp #', w.qa1Stamp)}</tr>
      <tr><td colspan="4" class="lbl" style="border-bottom:none;">Inspection Notes</td></tr>
      ${textRow(w.qa1Notes, 52)}
      ${sigBlock('QA Inspector Sign-Off', w.step5SignedBy, w.qa1Stamp, w.step5SignedAt)}
    </table>`;

  // Section 6 — QA Final Sign-Off (step6 + step7 only)
  const sec6 = (mode === 'step6' || mode === 'step7') ? `
    <table class="band-green">
      <tr class="sec-hdr"><td colspan="4">Section 6 — QA Final Sign-Off &nbsp;<span style="font-weight:400;font-size:10px;">(QA / Admin)</span></td></tr>
      <tr>${kv('Final Result', w.qaFinalResult ?? '—')}${kv('QA Final Stamp #', w.qaFinalStamp)}</tr>
      <tr><td colspan="4" class="lbl" style="border-bottom:none;">Final QA Notes</td></tr>
      ${textRow(w.qaFinalNotes, 52)}
      ${sigBlock('QA Final Sign-Off', w.step6SignedBy, w.qaFinalStamp, w.step6SignedAt, mode === 'step6' && !w.step6SignedBy)}
    </table>` : '';

  // Section 7 — Supervisor Close-Out (step7 only)
  const sec7 = mode === 'step7' ? `
    <table class="band-slate">
      <tr class="sec-hdr"><td colspan="4">Section 7 — Supervisor Close-Out &nbsp;<span style="font-weight:400;font-size:10px;">(Admin)</span></td></tr>
      <tr>${kv('Supervisor Stamp #', w.supervisorStamp)}<td colspan="2"></td></tr>
      <tr><td colspan="4" class="lbl" style="border-bottom:none;">Close-Out Notes</td></tr>
      ${textRow(w.closeOutNotes, 40)}
      ${sigBlock('Supervisor Sign-Off', w.step7SignedBy, w.supervisorStamp, w.step7SignedAt)}
    </table>` : '';

  // Wet-sig blocks for pending steps

  // step3 — planning complete, shop floor sections blank
  const wetSig3 = mode === 'step3' ? `
    <div class="wet-sig-section">
      <div class="wet-sig-title">To be completed on the shop floor — Tech Execution, QA Inspection &amp; Close-Out (Sections 4\u2013${isMfg ? '6' : '7'}):</div>
      <div class="wet-sig-grid">
        <div class="wet-sig-col"><div class="line"></div><div class="label">Technician Sign-Off</div><div class="sub">Tech Stamp # / Date</div></div>
        <div class="wet-sig-col"><div class="line"></div><div class="label">QA Inspection #1</div><div class="sub">QA Stamp # / Date</div></div>
        <div class="wet-sig-col"><div class="line"></div><div class="label">QA Final Sign-Off</div><div class="sub">QA Stamp # / Date</div></div>
      </div>
      ${!isMfg ? `<div class="wet-sig-grid" style="margin-top:16px;">
        <div class="wet-sig-col"><div class="line"></div><div class="label">Supervisor Close-Out</div><div class="sub">Supervisor Stamp # / Date</div></div>
        <div class="wet-sig-col"></div>
        <div class="wet-sig-col"></div>
      </div>` : ''}
    </div>` : '';

  // step5 wet-sig: MFG has no Step 7 — only Step 6 (QA Final) is pending
  const wetSig5 = mode === 'step5' ? `
    <div class="wet-sig-section">
      <div class="wet-sig-title">To be completed — QA Final Sign-Off${isMfg ? ' (Step 6 only)' : ' &amp; Supervisor Close-Out (Steps 6 &amp; 7)'}:</div>
      <div class="wet-sig-grid">
        <div class="wet-sig-col"><div class="line"></div><div class="label">QA Final Approval</div><div class="sub">QA Stamp #</div></div>
        <div class="wet-sig-col"><div class="line"></div><div class="label">${isMfg ? 'Date Closed' : 'Supervisor Sign-Off'}</div><div class="sub">${isMfg ? 'MM / DD / YYYY' : 'Supervisor Stamp #'}</div></div>
        <div class="wet-sig-col"><div class="line"></div><div class="label">${isMfg ? 'Remarks' : 'Date Closed'}</div><div class="sub">${isMfg ? 'Optional' : 'MM / DD / YYYY'}</div></div>
      </div>
    </div>` : '';

  // step6 wet-sig: MFG — step 6 IS closure, nothing pending; suppress entirely
  const wetSig6 = (mode === 'step6' && !isMfg) ? `
    <div class="wet-sig-section">
      <div class="wet-sig-title">To be completed — Supervisor Close-Out (Section 7):</div>
      <div class="wet-sig-grid">
        <div class="wet-sig-col"><div class="line"></div><div class="label">Supervisor Sign-Off</div><div class="sub">Supervisor Stamp #</div></div>
        <div class="wet-sig-col"><div class="line"></div><div class="label">Date Closed</div><div class="sub">MM / DD / YYYY</div></div>
        <div class="wet-sig-col"><div class="line"></div><div class="label">Remarks</div><div class="sub">Optional</div></div>
      </div>
    </div>` : '';

  const footer = `
    <div class="doc-footer">
      <span>ShopTrack 360 &nbsp;·&nbsp; Work Order Planning &nbsp;·&nbsp; ${docSubtitle}</span>
      <span>${w.woNumber} &nbsp;·&nbsp; ${w.woStatus} &nbsp;·&nbsp; ${today}</span>
    </div>`;

  // step3 mode: only print sections 1–3, skip 4–7 data tables
  const body = mode === 'step3'
    ? `${header}${sec1}${sec2}${sec3}${wetSig3}${footer}`
    : `${header}${sec1}${sec2}${sec3}${sec4}${sec5}${sec6}${sec7}${wetSig5}${wetSig6}${footer}`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${w.woNumber} — WO Planning Print</title>
  <style>${CSS}</style>
</head>
<body>
  <div class="page">
    <div class="action-bar">
      <button id="pv-close" class="btn btn-close">← Back to WO Log</button>
      <button id="pv-print" class="btn btn-print">🖨&nbsp; Print / Save as PDF</button>
    </div>
    ${body}
  </div>
<script>
  document.getElementById("pv-close").addEventListener("click", function() {
    if (window.opener) { window.close(); } else { window.location.href = '/wo-template'; }
  });
  document.getElementById("pv-print").addEventListener("click", function() { window.print(); });
</script>
</body>
</html>`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Public entry point
// ─────────────────────────────────────────────────────────────────────────────
export function openWoPrintView(wo: WoTemplate, mode: 'step3' | 'step5' | 'step6' | 'step7'): void {
  const html = buildHtml(wo, mode);
  // Use Blob URL — works in sandboxed iframes (builder preview) and normal tabs alike.
  // document.write on a blank window is blocked inside sandboxed iframes.
  const blob = new Blob([html], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  if (!win) { alert('Pop-up blocked. Please allow pop-ups for this site.'); }
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
