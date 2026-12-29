/**
 * WO Tracker Hours — print view
 * Opens a new tab with a print-optimised pivot table matching the
 * WoTemplatePrintView design language.
 */

const ORIGIN   = typeof window !== 'undefined' ? window.location.origin : '';
const LST_LOGO = `${ORIGIN}/airo-assets/images/logo/horizontal`;

const CSS = `
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  font-family: Arial, sans-serif;
  font-size: 10.5px;
  color: #111;
  background: #fff;
  padding: 28px 32px;
}
.page { max-width: 860px; margin: 0 auto; }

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
.right-cell {
  padding: 8px 12px; border-left: 1px solid #555;
  text-align: right; display: flex; flex-direction: column;
  align-items: flex-end; justify-content: center; gap: 4px;
}
.right-cell .meta-label { font-size: 9px; font-weight: 700; text-transform: uppercase; color: #888; }
.right-cell .meta-value { font-size: 12px; font-weight: 700; color: #111; }

.meta-row {
  display: grid; grid-template-columns: 1fr 1fr 1fr;
  border: 2px solid #111; border-top: none; margin-bottom: 0;
}
.meta-cell { padding: 4px 10px; font-size: 10px; border-right: 1px solid #555; }
.meta-cell:last-child { border-right: none; }
.meta-label { font-weight: 700; text-transform: uppercase; font-size: 9px; color: #555; }
.meta-value { font-size: 12px; font-weight: 700; color: #0ea5e9; }

table {
  width: 100%; border-collapse: collapse;
  border: 2px solid #111; border-top: none;
  font-size: 10.5px; font-family: 'Courier New', monospace;
}

.sec-hdr td {
  font-weight: 700; font-size: 11px; text-transform: uppercase;
  letter-spacing: 0.05em; padding: 5px 10px; color: #fff;
  background: #0ea5e9; border: none; font-family: Arial, sans-serif;
}

.col-hdr td {
  font-weight: 700; font-size: 9.5px; text-transform: uppercase;
  letter-spacing: 0.04em; padding: 4px 8px;
  background: #e5e7eb; color: #333;
  border: 1px solid #bbb;
}
.col-sub td {
  font-weight: 600; font-size: 9px; text-transform: uppercase;
  letter-spacing: 0.04em; padding: 3px 8px;
  background: #f3f4f6; color: #555;
  border: 1px solid #bbb;
}

td { border: 1px solid #bbb; padding: 4px 8px; vertical-align: middle; }
td.wo-cell { font-weight: 700; color: #111; white-space: nowrap; }
td.step-cell { color: #555; white-space: nowrap; }
td.num-cell { text-align: right; font-variant-numeric: tabular-nums; }
td.green { color: #059669; font-weight: 600; }
td.amber { color: #d97706; font-weight: 600; }
td.dash  { color: #bbb; text-align: right; }

tr.wo-subtotal td {
  background: #eff6ff; font-weight: 700;
  border-top: 1.5px solid #93c5fd;
  border-bottom: 1.5px solid #93c5fd;
}
tr.wo-subtotal td.lbl { color: #1d4ed8; text-transform: uppercase; font-size: 9.5px; letter-spacing: 0.04em; }

tr.grand-total td {
  background: #dbeafe; font-weight: 700;
  border-top: 2px solid #3b82f6;
}
tr.grand-total td.lbl { color: #1e40af; text-transform: uppercase; font-size: 9.5px; letter-spacing: 0.05em; }

tr.even { background: #fff; }
tr.odd  { background: #f9fafb; }

.doc-footer {
  border: 2px solid #111; border-top: 1px solid #bbb;
  display: flex; justify-content: space-between; align-items: center;
  padding: 4px 10px; font-size: 9px; color: #888;
  font-family: Arial, sans-serif;
}

@media print {
  .action-bar { display: none !important; }
  body { padding: 10px 14px; }
}
`;

/** Format decimal hours as H:MM:SS */
function fmtHms(h: number): string {
  const totalSec = Math.round(h * 3600);
  const hh = Math.floor(totalSec / 3600);
  const mm = Math.floor((totalSec % 3600) / 60);
  const ss = totalSec % 60;
  return `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export interface WoTrackerPivotStep {
  workOrderNumber: string;
  stepNumber: string;
  hoursNo: number;
  hoursYes: number;
  grandTotal: number;
}

export interface WoTrackerPivotWo {
  workOrderNumber: string;
  steps: WoTrackerPivotStep[];
  subtotalNo: number;
  subtotalYes: number;
  subtotal: number;
}

export interface WoTrackerPivotData {
  wos: WoTrackerPivotWo[];
  grandTotalNo: number;
  grandTotalYes: number;
  grandTotal: number;
  recordCount: number;
}

export function openWoTrackerPrint(data: WoTrackerPivotData, period: string): void {
  const today = new Date().toLocaleDateString('en-US');
  const periodLabel = period === 'daily' ? 'Today' : period === 'weekly' ? 'This Week' : period === 'monthly' ? 'This Month' : 'All Time';

  const header = `
    <div class="doc-header">
      <div class="logo-cell"><img src="${LST_LOGO}" alt="ShopTrack 360" /></div>
      <div class="title-cell">
        <div class="doc-title">WO Timesheet</div>
        <div class="doc-subtitle">Hours by Work Order &amp; Step — Rework Split</div>
      </div>
      <div class="right-cell">
        <div class="meta-label">Period</div>
        <div class="meta-value">${periodLabel}</div>
      </div>
    </div>
    <div class="meta-row">
      <div class="meta-cell"><div class="meta-label">Total Records</div><div class="meta-value" style="color:#111;">${data.recordCount}</div></div>
      <div class="meta-cell"><div class="meta-label">Work Orders</div><div class="meta-value" style="color:#111;">${data.wos.length}</div></div>
      <div class="meta-cell"><div class="meta-label">Print Date</div><div class="meta-value" style="color:#111;">${today}</div></div>
    </div>`;

  let rowsHtml = '';
  let rowIdx = 0;

  for (const wo of data.wos) {
    for (const step of wo.steps) {
      const cls = rowIdx % 2 === 0 ? 'even' : 'odd';
      const noCell  = step.hoursNo  > 0 ? `<td class="num-cell green">${fmtHms(step.hoursNo)}</td>`  : `<td class="dash">—</td>`;
      const yesCell = step.hoursYes > 0 ? `<td class="num-cell amber">${fmtHms(step.hoursYes)}</td>` : `<td class="dash">—</td>`;
      rowsHtml += `
        <tr class="${cls}">
          <td class="wo-cell">${step.workOrderNumber}</td>
          <td class="step-cell">${step.stepNumber}</td>
          ${noCell}
          ${yesCell}
          <td class="num-cell" style="font-weight:600;">${fmtHms(step.grandTotal)}</td>
        </tr>`;
      rowIdx++;
    }
    // WO subtotal
    const subNo  = wo.subtotalNo  > 0 ? `<td class="num-cell green">${fmtHms(wo.subtotalNo)}</td>`  : `<td class="dash">—</td>`;
    const subYes = wo.subtotalYes > 0 ? `<td class="num-cell amber">${fmtHms(wo.subtotalYes)}</td>` : `<td class="dash">—</td>`;
    rowsHtml += `
      <tr class="wo-subtotal">
        <td class="lbl" colspan="2">${wo.workOrderNumber} &nbsp;Total</td>
        ${subNo}
        ${subYes}
        <td class="num-cell">${fmtHms(wo.subtotal)}</td>
      </tr>`;
  }

  // Grand total
  const gtNo  = data.grandTotalNo  > 0 ? `<td class="num-cell green">${fmtHms(data.grandTotalNo)}</td>`  : `<td class="dash">—</td>`;
  const gtYes = data.grandTotalYes > 0 ? `<td class="num-cell amber">${fmtHms(data.grandTotalYes)}</td>` : `<td class="dash">—</td>`;
  const grandRow = `
    <tr class="grand-total">
      <td class="lbl" colspan="2">Grand Total</td>
      ${gtNo}
      ${gtYes}
      <td class="num-cell">${fmtHms(data.grandTotal)}</td>
    </tr>`;

  const table = `
    <table>
      <tr class="sec-hdr"><td colspan="5">Hours by Work Order &amp; Step</td></tr>
      <tr class="col-hdr">
        <td>Work Order #</td>
        <td>Step #</td>
        <td colspan="2" style="text-align:center;">Rework</td>
        <td style="text-align:right;">Grand Total</td>
      </tr>
      <tr class="col-sub">
        <td></td>
        <td></td>
        <td style="text-align:center;color:#059669;">No</td>
        <td style="text-align:center;color:#d97706;">Yes</td>
        <td></td>
      </tr>
      ${rowsHtml}
      ${grandRow}
    </table>`;

  const footer = `
    <div class="doc-footer">
      <span>ShopTrack 360 &nbsp;·&nbsp; WO Timesheet Report</span>
      <span>${periodLabel} &nbsp;·&nbsp; ${today}</span>
    </div>`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>WO Timesheet — ${periodLabel}</title>
  <style>${CSS}</style>
</head>
<body>
  <div class="page">
    <div class="action-bar">
      <button id="pv-close" class="btn btn-close">← Close</button>
      <button id="pv-print" class="btn btn-print">🖨&nbsp; Print / Save as PDF</button>
    </div>
    ${header}
    ${table}
    ${footer}
  </div>
<script>
  document.getElementById("pv-close").addEventListener("click", function() { window.close(); });
  document.getElementById("pv-print").addEventListener("click", function() { window.print(); });
</script>
</body>
</html>`;

  // Use a Blob URL instead of document.write to avoid unsafe DOM injection
  const blob = new Blob([html], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  if (win) {
    win.addEventListener('load', () => URL.revokeObjectURL(url), { once: true });
  } else {
    URL.revokeObjectURL(url);
  }
}
