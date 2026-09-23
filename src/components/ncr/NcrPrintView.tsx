/**
 * NcrPrintView — opens a new browser tab with a print-optimized layout.
 * Called from Step 4 (sections 1-4 + blank sig lines) and Step 6 (full NCR).
 *
 * Usage: NcrPrintView.open(ncr, 'step4' | 'step6', ncrType)
 */
import type { ShopNcr, RecNcr, AnyNcr, NcrType } from './types';
import { formatDT } from './types';

function buildHtml(ncr: AnyNcr, mode: 'step4' | 'step6', ncrType: NcrType): string {
  const isRec = ncrType === 'rec';
  const ncrNum = isRec ? (ncr as RecNcr).recNcrNumber : (ncr as ShopNcr).ncrNumber;
  const supersedes = ncr.supersedes ? `<p style="font-size:11px;color:#888;">Supersedes: ${ncr.supersedes}</p>` : '';

  // ── Header block ─────────────────────────────────────────────────────────────
  const headerBlock = `
    <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #0ea5e9;padding-bottom:12px;margin-bottom:16px;">
      <div>
        <img src="/airo-assets/images/logo/horizontal" alt="Live-ShopTrack" style="height:40px;object-fit:contain;" />
      </div>
      <div style="text-align:right;">
        <div style="font-size:20px;font-weight:700;color:#0ea5e9;">${ncrNum}</div>
        <div style="font-size:11px;color:#555;">${isRec ? 'Receiving Non-Conformance Report' : 'Non-Conformance Report'}</div>
        ${supersedes}
      </div>
    </div>
  `;

  // ── Section 1 ────────────────────────────────────────────────────────────────
  let sec1 = `<div style="margin-bottom:16px;border:1px solid #ddd;border-radius:6px;overflow:hidden;">
    <div style="background:#0ea5e9;color:#fff;padding:6px 12px;font-weight:700;font-size:12px;">
      SECTION 1 — CONDITION REPORT (Inspector)
    </div>
    <div style="padding:12px;display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:12px;">`;

  if (isRec) {
    const r = ncr as RecNcr;
    sec1 += field('RNCR #', r.recNcrNumber);
    sec1 += field('PO #', r.poNumber);
    sec1 += field('Kit #', r.kitNumber);
    sec1 += field('Part #', r.partNumber);
    sec1 += field('Part Description', r.partDescription);
    sec1 += field('Lot #', r.lotNumber);
    sec1 += field('Serial #', r.serialNumber);
    sec1 += field('Quantity', String(r.quantity));
  } else {
    const s = ncr as ShopNcr;
    sec1 += field('NCR #', s.ncrNumber);
    sec1 += field('Aircraft S/N', s.aircraftSN);
    sec1 += field('Task #', s.taskNumber);
    sec1 += field('Work Order #', s.workOrder);
  }
  sec1 += field('Initiated By', ncr.initiatedBy);
  sec1 += field('NC Type', ncr.ncType);
  sec1 += field('Severity', ncr.severity);
  sec1 += field('Date Initiated', formatDT(ncr.createdAt));
  sec1 += `</div>
    <div style="padding:0 12px 12px;font-size:12px;">
      <div style="font-weight:600;margin-bottom:4px;color:#555;">Non-Conformance Description</div>
      <div style="border:1px solid #ddd;border-radius:4px;padding:8px;min-height:60px;">${ncr.ncDescription ?? ''}</div>
    </div>
    <div style="padding:0 12px 12px;font-size:11px;color:#555;">
      Signed by: <strong>${ncr.step1SignedBy ?? '—'}</strong> &nbsp;|&nbsp; ${formatDT(ncr.step1SignedAt)}
    </div>
  </div>`;

  // ── Section 2 ────────────────────────────────────────────────────────────────
  const sec2 = `<div style="margin-bottom:16px;border:1px solid #ddd;border-radius:6px;overflow:hidden;">
    <div style="background:#f59e0b;color:#fff;padding:6px 12px;font-weight:700;font-size:12px;">
      SECTION 2 — NON-CONFORMANCE DESCRIPTION (Manufacturing Engineer)
    </div>
    <div style="padding:12px;font-size:12px;">
      <div style="font-weight:600;margin-bottom:4px;color:#555;">Detailed Description</div>
      <div style="border:1px solid #ddd;border-radius:4px;padding:8px;min-height:80px;">${ncr.ncDetailedDesc ?? ''}</div>
    </div>
    <div style="padding:0 12px 12px;font-size:11px;color:#555;">
      Signed by: <strong>${ncr.step2SignedBy ?? '—'}</strong> &nbsp;|&nbsp; ${formatDT(ncr.step2SignedAt)}
    </div>
  </div>`;

  // ── Section 3 ────────────────────────────────────────────────────────────────
  const sec3 = `<div style="margin-bottom:16px;border:1px solid #ddd;border-radius:6px;overflow:hidden;">
    <div style="background:#f59e0b;color:#fff;padding:6px 12px;font-weight:700;font-size:12px;">
      SECTION 3 — DISPOSITION &amp; ROOT CAUSE (MRB Engineer)
    </div>
    <div style="padding:12px;display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:12px;">
      ${field('Disposition', ncr.disposition)}
      ${field('Root Cause Category', ncr.rootCauseCategory)}
    </div>
    <div style="padding:0 12px 12px;font-size:12px;">
      <div style="font-weight:600;margin-bottom:4px;color:#555;">Disposition Notes</div>
      <div style="border:1px solid #ddd;border-radius:4px;padding:8px;min-height:50px;">${ncr.dispositionNotes ?? ''}</div>
    </div>
    <div style="padding:0 12px 12px;font-size:12px;">
      <div style="font-weight:600;margin-bottom:4px;color:#555;">Root Cause Description</div>
      <div style="border:1px solid #ddd;border-radius:4px;padding:8px;min-height:50px;">${ncr.rootCauseDescription ?? ''}</div>
    </div>
    <div style="padding:0 12px 12px;font-size:11px;color:#555;">
      Signed by: <strong>${ncr.step3SignedBy ?? '—'}</strong> &nbsp;|&nbsp; ${formatDT(ncr.step3SignedAt)}
    </div>
  </div>`;

  // ── Section 4 ────────────────────────────────────────────────────────────────
  const sec4 = `<div style="margin-bottom:16px;border:1px solid #ddd;border-radius:6px;overflow:hidden;">
    <div style="background:#f59e0b;color:#fff;padding:6px 12px;font-weight:700;font-size:12px;">
      SECTION 4 — CORRECTIVE ACTION (Manufacturing Engineer)
    </div>
    <div style="padding:12px;display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:12px;">
      ${field('Responsible Party', ncr.responsibleParty)}
      ${field('Due Date', ncr.dueDate)}
    </div>
    <div style="padding:0 12px 12px;font-size:12px;">
      <div style="font-weight:600;margin-bottom:4px;color:#555;">Corrective Action</div>
      <div style="border:1px solid #ddd;border-radius:4px;padding:8px;min-height:80px;">${ncr.correctiveAction ?? ''}</div>
    </div>
    ${mode === 'step4' ? sigLine('Manufacturing Engineer Signature', 'Date') : `
    <div style="padding:0 12px 12px;font-size:11px;color:#555;">
      Signed by: <strong>${ncr.step4SignedBy ?? '—'}</strong> &nbsp;|&nbsp; ${formatDT(ncr.step4SignedAt)}
    </div>`}
  </div>`;

  // ── Sections 5 + 6 (step6 only) ──────────────────────────────────────────────
  const sec5 = mode === 'step6' ? `<div style="margin-bottom:16px;border:1px solid #ddd;border-radius:6px;overflow:hidden;">
    <div style="background:#3b82f6;color:#fff;padding:6px 12px;font-weight:700;font-size:12px;">
      SECTION 5 — TECH SIGN-OFF
    </div>
    <div style="padding:12px;display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:12px;">
      ${field('Tech Stamp #', ncr.techStamp)}
    </div>
    <div style="padding:0 12px 12px;font-size:11px;color:#555;">
      Signed by: <strong>${ncr.step5SignedBy ?? '—'}</strong> &nbsp;|&nbsp; ${formatDT(ncr.step5SignedAt)}
    </div>
  </div>` : '';

  const sec6 = mode === 'step6' ? `<div style="margin-bottom:16px;border:1px solid #ddd;border-radius:6px;overflow:hidden;">
    <div style="background:#10b981;color:#fff;padding:6px 12px;font-weight:700;font-size:12px;">
      SECTION 6 — QA SIGN-OFF
    </div>
    <div style="padding:12px;display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:12px;">
      ${field('QA Approval Stamp #', ncr.qaApprovalStamp)}
    </div>
    <div style="padding:0 12px 12px;font-size:11px;color:#555;">
      Signed by: <strong>${ncr.step6SignedBy ?? '—'}</strong> &nbsp;|&nbsp; ${formatDT(ncr.step6SignedAt)}
    </div>
  </div>` : '';

  // ── Wet-sig lines for step4 print ────────────────────────────────────────────
  const wetSigBlock = mode === 'step4' ? `
    <div style="margin-top:32px;display:grid;grid-template-columns:1fr 1fr 1fr;gap:24px;font-size:11px;color:#555;">
      ${sigLine('Tech Signature', 'Stamp #')}
      ${sigLine('QA Signature', 'Stamp #')}
      ${sigLine('Date', '')}
    </div>` : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${ncrNum} — ${mode === 'step4' ? 'Corrective Action Print' : 'Full NCR'}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; font-size: 12px; color: #222; background: #fff; padding: 24px; }
    @media print {
      body { padding: 12px; }
      button { display: none !important; }
    }
  </style>
</head>
<body>
  <div style="max-width:800px;margin:0 auto;">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;">
      <button onclick="window.close()" style="background:#f3f4f6;color:#374151;border:1px solid #d1d5db;padding:8px 20px;border-radius:4px;cursor:pointer;font-size:13px;font-weight:600;">
        ← Close &amp; Return
      </button>
      <button onclick="window.print()" style="background:#0ea5e9;color:#fff;border:none;padding:8px 20px;border-radius:4px;cursor:pointer;font-size:13px;font-weight:600;">
        Print / Save as PDF
      </button>
    </div>
    ${headerBlock}
    ${sec1}
    ${sec2}
    ${sec3}
    ${sec4}
    ${sec5}
    ${sec6}
    ${wetSigBlock}
  </div>
</body>
</html>`;
}

function field(label: string, value: string | null | undefined): string {
  return `<div>
    <div style="font-weight:600;color:#555;margin-bottom:2px;">${label}</div>
    <div style="border:1px solid #ddd;border-radius:4px;padding:6px;background:#fafafa;">${value ?? '—'}</div>
  </div>`;
}

function sigLine(label: string, sub: string): string {
  return `<div>
    <div style="border-bottom:1px solid #333;height:32px;margin-bottom:4px;"></div>
    <div style="font-weight:600;">${label}</div>
    ${sub ? `<div style="color:#888;">${sub}</div>` : ''}
  </div>`;
}

export function openPrintView(ncr: AnyNcr, mode: 'step4' | 'step6', ncrType: NcrType): void {
  const html = buildHtml(ncr, mode, ncrType);
  const win = window.open('', '_blank');
  if (!win) return;
  win.document.write(html);
  win.document.close();
}
