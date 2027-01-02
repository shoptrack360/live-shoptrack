import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import {
  qaTaskApprovals,
  ncrWorkflow,
  recNcrForms,
  receivingInspection,
  aircraft,
} from '../../../db/schema.js';
import { and, eq, gte, lt, sql, SQL } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { sendEmail } from '../../../email.js';

function escapeCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const s = value instanceof Date ? value.toISOString() : String(value);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

function toCSV(rows: Record<string, unknown>[]): string {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const lines = [headers.join(',')];
  for (const r of rows) {
    // eslint-disable-next-line security/detect-object-injection
    lines.push(headers.map(h => escapeCell(r[h])).join(','));
  }
  return lines.join('\n');
}

// Format a UTC timestamp for display in America/Phoenix (MST, UTC-7, no DST).
// Used in CSV columns so dates match the Arizona calendar day, not UTC.
const PHX_TZ = 'America/Phoenix';
function fmtPhxDateTime(d: Date | string | null | undefined): string {
  if (!d) return '';
  const dt = typeof d === 'string' ? new Date(d) : d;
  if (isNaN(dt.getTime())) return '';
  return dt.toLocaleString('en-US', { timeZone: PHX_TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
}
function fmtPhxDate(d: Date | string | null | undefined): string {
  if (!d) return '';
  const dt = typeof d === 'string' ? new Date(d) : d;
  if (isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('en-CA', { timeZone: PHX_TZ }); // YYYY-MM-DD
}

export interface PlanningReportResult {
  csv: string;
  filename: string;
  taskCount: number;
  ncrCount: number;
  rncrCount: number;
  recInspCount: number;
  recInspCount: number;
  recInspCount: number;
  dateLabel: string;
  taskRows: Record<string, unknown>[];
  shopNcrRows: Record<string, unknown>[];
  recNcrRows: Record<string, unknown>[];
  recInspRows: Record<string, unknown>[];
  recInspRows: Record<string, unknown>[];
}

/**
 * Build the daily QA Approval Record.
 * Three sections filtered to items approved/closed on the target date:
 *   1. Task Approvals  — qa_task_approvals (dateTime window)
 *   2. Shop NCRs       — ncr_workflow CLOSED (step6SignedAt window)
 *   3. Receiving NCRs  — rec_ncr_forms CLOSED (step6SignedAt window)
 *
 * Defaults to yesterday (America/Los_Angeles midnight-to-midnight).
 */
export async function buildPlanningCSV(
  tenantId: number,
  targetDate?: string,
): Promise<PlanningReportResult> {

  // Phoenix is UTC-7 year-round (no DST)
  const PHX_OFFSET_MS = 7 * 60 * 60 * 1000;
  const nowUtc = Date.now();
  const nowPhx = nowUtc - PHX_OFFSET_MS;

  let dateLabel: string;
  let windowStart: Date;
  let windowEnd: Date;

  if (targetDate) {
    dateLabel   = targetDate;
    windowStart = new Date(targetDate + 'T00:00:00-07:00');
    windowEnd   = new Date(targetDate + 'T23:59:59.999-07:00');
  } else {
    const yesterdayPhx = new Date(nowPhx - 24 * 60 * 60 * 1000);
    dateLabel   = yesterdayPhx.toISOString().slice(0, 10);
    windowStart = new Date(dateLabel + 'T00:00:00-07:00');
    windowEnd   = new Date(dateLabel + 'T23:59:59.999-07:00');
  }

  // ── 1. Task Approvals ─────────────────────────────────────────────────────
  const taskRows = await db
    .select({
      approvalDateTime: qaTaskApprovals.dateTime,
      productLine:      aircraft.productLine,
      model:            aircraft.model,
      aircraftSN:       qaTaskApprovals.aircraftNumber,
      taskNumber:       qaTaskApprovals.taskNumber,
      ncrNumber:        qaTaskApprovals.ncrNumber,
      qaStamp:          qaTaskApprovals.stampNumber,
      qaName:           qaTaskApprovals.name,
      status:           qaTaskApprovals.status,
    })
    .from(qaTaskApprovals)
    .leftJoin(
      aircraft,
      sql`TRIM(REPLACE(${qaTaskApprovals.aircraftNumber}, 'S/N ', '')) = ${aircraft.serialNumber}
          AND ${aircraft.tenantId} = ${tenantId}` as unknown as SQL,
    )
    .where(and(
      eq(qaTaskApprovals.tenantId, tenantId),
      gte(qaTaskApprovals.dateTime, windowStart) as SQL,
      lt(qaTaskApprovals.dateTime, windowEnd) as SQL,
    ))
    .orderBy(aircraft.productLine, aircraft.model, qaTaskApprovals.aircraftNumber, qaTaskApprovals.taskNumber);

  const taskCsvRows = taskRows.map(r => ({
    'Report Date':          dateLabel,
    'Approval Date/Time':   fmtPhxDateTime(r.approvalDateTime),
    'Product Line':         r.productLine ?? '',
    'Model':                r.model ?? '',
    'S/N':                  r.aircraftSN,
    'Task #':               r.taskNumber,
    'WO #':                 '',
    'NCR #':                r.ncrNumber ?? '',
    'RNCR #':               '',
    'Tech Stamp #':         '',
    'Task Completion Date': fmtPhxDate(r.approvalDateTime),
    'QA Stamp #':           r.qaStamp,
    'QA Inspector':         r.qaName,
    'QA Approval Date':     fmtPhxDate(r.approvalDateTime),
    'Record Type':          'Task Approval',
    'Status':               r.status,
  }));

  // ── 2. Shop NCRs (CLOSED in window) ──────────────────────────────────────
  const shopNcrRows = await db
    .select({
      step6SignedAt:   ncrWorkflow.step6SignedAt,
      aircraftSN:      ncrWorkflow.aircraftSN,
      taskNumber:      ncrWorkflow.taskNumber,
      workOrder:       ncrWorkflow.workOrder,
      ncrNumber:       ncrWorkflow.ncrNumber,
      techStamp:       ncrWorkflow.techStamp,
      qaApprovalStamp: ncrWorkflow.qaApprovalStamp,
      step6SignedBy:   ncrWorkflow.step6SignedBy,
      productLine:     aircraft.productLine,
      model:           aircraft.model,
    })
    .from(ncrWorkflow)
    .leftJoin(
      aircraft,
      sql`${ncrWorkflow.aircraftSN} = ${aircraft.serialNumber}
          AND ${aircraft.tenantId} = ${tenantId}` as unknown as SQL,
    )
    .where(and(
      eq(ncrWorkflow.tenantId, tenantId),
      eq(ncrWorkflow.ncrStatus, 'CLOSED'),
      gte(ncrWorkflow.step6SignedAt, windowStart) as SQL,
      lt(ncrWorkflow.step6SignedAt, windowEnd) as SQL,
    ))
    .orderBy(aircraft.productLine, ncrWorkflow.aircraftSN, ncrWorkflow.ncrNumber);

  const shopNcrCsvRows = shopNcrRows.map(r => ({
    'Report Date':          dateLabel,
    'Approval Date/Time':   fmtPhxDateTime(r.step6SignedAt),
    'Product Line':         r.productLine ?? '',
    'Model':                r.model ?? '',
    'S/N':                  r.aircraftSN,
    'Task #':               r.taskNumber ?? '',
    'WO #':                 r.workOrder ?? '',
    'NCR #':                r.ncrNumber,
    'RNCR #':               '',
    'Tech Stamp #':         r.techStamp ?? '',
    'Task Completion Date': fmtPhxDate(r.step6SignedAt),
    'QA Stamp #':           r.qaApprovalStamp ?? '',
    'QA Inspector':         r.step6SignedBy ?? '',
    'QA Approval Date':     fmtPhxDate(r.step6SignedAt),
    'Record Type':          'Shop NCR',
    'Status':               'CLOSED',
  }));

  // ── 3. Receiving NCRs (CLOSED in window) ─────────────────────────────────
  const recNcrRows = await db
    .select({
      step6SignedAt:   recNcrForms.step6SignedAt,
      recNcrNumber:    recNcrForms.recNcrNumber,
      poNumber:        recNcrForms.poNumber,
      kitNumber:       recNcrForms.kitNumber,
      partNumber:      recNcrForms.partNumber,
      techStamp:       recNcrForms.techStamp,
      qaApprovalStamp: recNcrForms.qaApprovalStamp,
      step6SignedBy:   recNcrForms.step6SignedBy,
    })
    .from(recNcrForms)
    .where(and(
      eq(recNcrForms.tenantId, tenantId),
      eq(recNcrForms.ncrStatus, 'CLOSED'),
      gte(recNcrForms.step6SignedAt, windowStart) as SQL,
      lt(recNcrForms.step6SignedAt, windowEnd) as SQL,
    ))
    .orderBy(recNcrForms.recNcrNumber);

  const recNcrCsvRows = recNcrRows.map(r => ({
    'Report Date':          dateLabel,
    'Approval Date/Time':   fmtPhxDateTime(r.step6SignedAt),
    'Product Line':         '',
    'Model':                '',
    'S/N':                  '',
    'Task #':               '',
    'WO #':                 '',
    'NCR #':                '',
    'RNCR #':               r.recNcrNumber,
    'Tech Stamp #':         r.techStamp ?? '',
    'Task Completion Date': fmtPhxDate(r.step6SignedAt),
    'QA Stamp #':           r.qaApprovalStamp ?? '',
    'QA Inspector':         r.step6SignedBy ?? '',
    'QA Approval Date':     fmtPhxDate(r.step6SignedAt),
    'Record Type':          'Receiving NCR',
    'Status':               'CLOSED',
  }));

  // ── 4. Receiving Inspections ─────────────────────────────────────────────
  const recInspDbRows = await db
    .select({
      createdAt:       receivingInspection.createdAt,
      poNumber:        receivingInspection.poNumber,
      kitNumber:       receivingInspection.kitNumber,
      quantity:        receivingInspection.quantity,
      name:            receivingInspection.name,
      stampNumber:     receivingInspection.stampNumber,
      status:          receivingInspection.status,
    })
    .from(receivingInspection)
    .where(and(
      eq(receivingInspection.tenantId, tenantId),
      gte(receivingInspection.createdAt, windowStart) as SQL,
      lt(receivingInspection.createdAt, windowEnd) as SQL,
    ))
    .orderBy(receivingInspection.id);

  const recInspCsvRows = recInspDbRows.map(r => ({
    'Report Date':          dateLabel,
    'Approval Date/Time':   fmtPhxDateTime(r.createdAt),
    'Product Line':         '',
    'Model':                '',
    'S/N':                  '',
    'Task #':               '',
    'WO #':                 '',
    'NCR #':                '',
    'RNCR #':               '',
    'Tech Stamp #':         '',
    'Task Completion Date': fmtPhxDate(r.createdAt),
    'QA Stamp #':           r.stampNumber ?? '',
    'QA Inspector':         r.name ?? '',
    'QA Approval Date':     fmtPhxDate(r.createdAt),
    'Record Type':          'Receiving Inspection',
    'Status':               r.status ?? 'APPROVED',
  }));

  const allRows  = [...taskCsvRows, ...shopNcrCsvRows, ...recNcrCsvRows, ...recInspCsvRows];
  const csv      = toCSV(allRows);
  const filename = 'ShopTrack-QA-Approval-Record-' + dateLabel + '.csv';

  return {
    csv,
    filename,
    taskCount:  taskCsvRows.length,
    ncrCount:   shopNcrCsvRows.length,
    rncrCount:  recNcrCsvRows.length,
    recInspCount: recInspCsvRows.length,
    dateLabel,
    taskRows:     taskCsvRows,
    shopNcrRows:  shopNcrCsvRows,
    recNcrRows:   recNcrCsvRows,
    recInspRows:  recInspCsvRows,
  };
}

// ── Email body builder ──────────────────────────────────────────────────────
export function buildEmailBody(opts: {
  dateLabel: string;
  tenantName: string;
  taskCount: number;
  ncrCount: number;
  rncrCount: number;
  total: number;
  htmlFilename: string;
}): string {
  const { dateLabel, tenantName, taskCount, ncrCount, rncrCount, recInspCount, total, htmlFilename } = opts;
  // Company name — swap 'ShopTrack 360' for the client name when ready
  const COMPANY = 'ShopTrack 360';
  const genTime = new Date().toLocaleString('en-US', { timeZone: 'America/Phoenix', hour12: true });

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f6f9;font-family:Arial,Helvetica,sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f9;padding:32px 0">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.10)">

        <!-- Header band -->
        <tr>
          <td style="background:#0c1a2e;padding:24px 32px">
            <table width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td>
                  <div style="color:#38bdf8;font-size:20px;font-weight:700;letter-spacing:0.5px">${COMPANY}</div>
                  <div style="color:#94a3b8;font-size:12px;margin-top:2px">Quality Assurance Compliance System</div>
                </td>
                <td align="right">
                  <div style="color:#e2e8f0;font-size:13px;font-weight:600">QA Approval Record</div>
                  <div style="color:#64748b;font-size:11px;margin-top:2px">${dateLabel}</div>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- Tenant + date strip -->
        <tr>
          <td style="background:#1e3a5f;padding:10px 32px">
            <table width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td style="color:#93c5fd;font-size:12px">Tenant: <strong style="color:#e0f2fe">${tenantName}</strong></td>
                <td align="right" style="color:#93c5fd;font-size:12px">Report Date: <strong style="color:#e0f2fe">${dateLabel}</strong></td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- Body -->
        <tr>
          <td style="padding:32px">

            <p style="margin:0 0 20px;color:#1e293b;font-size:14px;line-height:1.6">
              The daily QA Approval Record for <strong>${dateLabel}</strong> has been generated.
              The formal report is attached as <strong>${htmlFilename}</strong> (open in any browser to print or save as PDF).
              The raw data CSV is also attached for archiving.
            </p>

            <!-- Summary table -->
            <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-bottom:24px">
              <tr style="background:#0c1a2e">
                <th style="padding:10px 16px;text-align:left;color:#38bdf8;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px">Section</th>
                <th style="padding:10px 16px;text-align:center;color:#38bdf8;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px">Records</th>
              </tr>
              <tr style="background:#f8fafc">
                <td style="padding:10px 16px;color:#334155;font-size:13px;border-bottom:1px solid #e2e8f0">Task Approvals</td>
                <td style="padding:10px 16px;text-align:center;color:#0f172a;font-size:13px;font-weight:600;border-bottom:1px solid #e2e8f0">${taskCount}</td>
              </tr>
              <tr style="background:#ffffff">
                <td style="padding:10px 16px;color:#334155;font-size:13px;border-bottom:1px solid #e2e8f0">Shop NCRs Closed</td>
                <td style="padding:10px 16px;text-align:center;color:#0f172a;font-size:13px;font-weight:600;border-bottom:1px solid #e2e8f0">${ncrCount}</td>
              </tr>
              <tr style="background:#f8fafc">
                <td style="padding:10px 16px;color:#334155;font-size:13px;border-bottom:1px solid #e2e8f0">Receiving NCRs Closed</td>
                <td style="padding:10px 16px;text-align:center;color:#0f172a;font-size:13px;font-weight:600;border-bottom:1px solid #e2e8f0">${rncrCount}</td>
              </tr>
              <tr style="background:#0c1a2e">
                <td style="padding:10px 16px;color:#e2e8f0;font-size:13px;font-weight:700">Total Records</td>
                <td style="padding:10px 16px;text-align:center;color:#38bdf8;font-size:15px;font-weight:700">${total}</td>
              </tr>
            </table>

            <p style="margin:0;color:#64748b;font-size:11px;font-style:italic;border-top:1px solid #e2e8f0;padding-top:16px">
              CONFIDENTIAL — FOR INTERNAL USE ONLY<br>
              Generated: ${genTime} MST &nbsp;|&nbsp; ${COMPANY} Compliance System
            </p>
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// ── Formal HTML report builder ───────────────────────────────────────────────
export function buildHtmlReport(opts: {
  dateLabel: string;
  tenantName: string;
  taskCount: number;
  ncrCount: number;
  rncrCount: number;
  total: number;
  taskRows: Record<string, unknown>[];
  shopNcrRows: Record<string, unknown>[];
  recNcrRows: Record<string, unknown>[];
}): string {
  const { dateLabel, tenantName, taskCount, ncrCount, rncrCount, total, taskRows, shopNcrRows, recNcrRows } = opts;
  const COMPANY = 'ShopTrack 360';
  const genTime = new Date().toLocaleString('en-US', { timeZone: 'America/Phoenix', hour12: true });

  const COLS = [
    'Report Date','Approval Date/Time','Product Line','Model','S/N',
    'Task #','WO #','NCR #','RNCR #','Tech Stamp #',
    'Task Completion Date','QA Stamp #','QA Inspector','QA Approval Date',
    'Record Type','Status',
  ];

  function badge(status: unknown): string {
    const s = String(status ?? '').toUpperCase();
    const color = s === 'CLOSED' || s === 'APPROVED' ? '#16a34a' : s === 'OPEN' ? '#d97706' : '#475569';
    return `<span style="display:inline-block;padding:2px 8px;border-radius:4px;background:${color};color:#fff;font-size:10px;font-weight:700;letter-spacing:0.5px">${s || '—'}</span>`;
  }

  function tableRows(rows: Record<string, unknown>[]): string {
    if (!rows.length) {
      return `<tr><td colspan="${COLS.length}" style="padding:16px;text-align:center;color:#94a3b8;font-style:italic;font-size:11px">No records for this period.</td></tr>`;
    }
    return rows.map((r, i) => {
      const bg = i % 2 === 0 ? '#ffffff' : '#f8fafc';
      const cells = COLS.map(col => {
        // eslint-disable-next-line security/detect-object-injection
        const val = r[col];
        if (col === 'Status' || col === 'Record Type') {
          return `<td style="padding:5px 8px;border-bottom:1px solid #e2e8f0;white-space:nowrap">${badge(val)}</td>`;
        }
        return `<td style="padding:5px 8px;border-bottom:1px solid #e2e8f0;color:#1e293b;font-size:10px;white-space:nowrap">${val !== null && val !== undefined && val !== '' ? String(val) : '<span style=\"color:#cbd5e1\">—</span>'}</td>`;
      }).join('');
      return `<tr style="background:${bg}">${cells}</tr>`;
    }).join('');
  }

  function section(title: string, count: number, rows: Record<string, unknown>[], accentColor: string): string {
    const headerCells = COLS.map(c =>
      `<th style="padding:7px 8px;text-align:left;background:#0c1a2e;color:${accentColor};font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.4px;white-space:nowrap">${c}</th>`
    ).join('');
    return `
      <div style="margin-bottom:32px">
        <div style="background:${accentColor};color:#fff;padding:8px 16px;border-radius:4px 4px 0 0;display:flex;justify-content:space-between;align-items:center">
          <span style="font-size:13px;font-weight:700;letter-spacing:0.3px">${title}</span>
          <span style="font-size:11px;background:rgba(255,255,255,0.2);padding:2px 10px;border-radius:12px">${count} record${count !== 1 ? 's' : ''}</span>
        </div>
        <div style="overflow-x:auto">
          <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;min-width:900px">
            <thead><tr>${headerCells}</tr></thead>
            <tbody>${tableRows(rows)}</tbody>
          </table>
        </div>
      </div>`;
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=1400,initial-scale=1">
  <title>QA Approval Record — ${dateLabel}</title>
  <style>
    @page { size: landscape; margin: 12mm 10mm; }
    @media print {
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .no-print { display: none !important; }
      .page-break { page-break-before: always; }
    }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 0; font-family: Arial, Helvetica, sans-serif; background: #f4f6f9; color: #1e293b; min-width: 1400px; }
    .page { max-width: 1400px; margin: 0 auto; padding: 24px; }
    .print-btn { display:inline-flex;align-items:center;gap:8px;background:#0c1a2e;color:#38bdf8;border:1px solid #38bdf8;padding:8px 20px;border-radius:5px;font-size:13px;font-weight:600;cursor:pointer;font-family:Arial,Helvetica,sans-serif;letter-spacing:0.3px; }
    .print-btn:hover { background:#1e3a5f; }
  </style>
</head>
<body>
<div class="page">

  <!-- Print bar -->
  <div class="no-print" style="margin-bottom:16px;display:flex;align-items:center;gap:16px">
    <button class="print-btn" onclick="window.print()">&#128438; Print / Save as PDF</button>
    <span style="font-size:11px;color:#64748b">Use your browser&rsquo;s print dialog &rarr; select <strong>Landscape</strong> orientation &rarr; Save as PDF for the QA book.</span>
  </div>

  <!-- Document header -->
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#0c1a2e;border-radius:6px;margin-bottom:4px;overflow:hidden">
    <tr>
      <td style="padding:20px 28px">
        <div style="color:#38bdf8;font-size:22px;font-weight:700;letter-spacing:0.5px">${COMPANY}</div>
        <div style="color:#94a3b8;font-size:12px;margin-top:3px">Quality Assurance Compliance System</div>
      </td>
      <td align="center" style="padding:20px">
        <div style="color:#e2e8f0;font-size:16px;font-weight:700">QA APPROVAL RECORD</div>
        <div style="color:#64748b;font-size:11px;margin-top:3px">CONFIDENTIAL — INTERNAL USE ONLY</div>
      </td>
      <td align="right" style="padding:20px 28px">
        <div style="color:#94a3b8;font-size:11px">Report Date</div>
        <div style="color:#e2e8f0;font-size:15px;font-weight:700">${dateLabel}</div>
        <div style="color:#64748b;font-size:10px;margin-top:4px">Tenant: ${tenantName}</div>
      </td>
    </tr>
  </table>

  <!-- Summary bar -->
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#1e3a5f;border-radius:0 0 6px 6px;margin-bottom:24px">
    <tr>
      <td style="padding:10px 28px">
        <table cellpadding="0" cellspacing="0">
          <tr>
            <td style="padding-right:32px">
              <div style="color:#93c5fd;font-size:10px;text-transform:uppercase;letter-spacing:0.5px">Task Approvals</div>
              <div style="color:#e0f2fe;font-size:18px;font-weight:700">${taskCount}</div>
            </td>
            <td style="padding-right:32px">
              <div style="color:#93c5fd;font-size:10px;text-transform:uppercase;letter-spacing:0.5px">Shop NCRs Closed</div>
              <div style="color:#e0f2fe;font-size:18px;font-weight:700">${ncrCount}</div>
            </td>
            <td style="padding-right:32px">
              <div style="color:#93c5fd;font-size:10px;text-transform:uppercase;letter-spacing:0.5px">Receiving NCRs Closed</div>
              <div style="color:#e0f2fe;font-size:18px;font-weight:700">${rncrCount}</div>
            </td>
            <td>
              <div style="color:#38bdf8;font-size:10px;text-transform:uppercase;letter-spacing:0.5px;font-weight:700">Total Records</div>
              <div style="color:#38bdf8;font-size:22px;font-weight:700">${total}</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>

  <!-- Section 1 -->
  ${section('Section 1 — Task Approvals', taskCount, taskRows, '#0ea5e9')}

  <!-- Section 2 -->
  ${section('Section 2 — Shop NCRs Closed', ncrCount, shopNcrRows, '#16a34a')}

  <!-- Section 3 -->
  ${section('Section 3 — Receiving NCRs Closed', rncrCount, recNcrRows, '#7c3aed')}

  <!-- Section 4 -->
  ${section('Section 4 — Receiving Inspections', recInspCount, recInspRows, '#f43f5e')}

  <!-- Footer -->
  <table width="100%" cellpadding="0" cellspacing="0" style="border-top:2px solid #0c1a2e;margin-top:8px">
    <tr>
      <td style="padding:12px 0;color:#64748b;font-size:10px">
        Generated: ${genTime} MST &nbsp;|&nbsp; ${COMPANY} Compliance System &nbsp;|&nbsp; Tenant: ${tenantName}
      </td>
      <td align="right" style="padding:12px 0;color:#64748b;font-size:10px">
        CONFIDENTIAL — FOR INTERNAL USE ONLY
      </td>
    </tr>
  </table>

</div>
</body>
</html>`;
}

// POST /api/admin/planning-report — manual trigger v3 (CSV download or email via ?email=)
export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const targetDate = typeof req.query['date'] === 'string' ? req.query['date'] : undefined;
    const overrideTo  = typeof req.query['email'] === 'string' ? req.query['email'] : undefined;

    const result = await buildPlanningCSV(tenant.id, targetDate);
      const { csv, filename, taskCount, ncrCount, rncrCount, dateLabel, taskRows, shopNcrRows, recNcrRows } = result;

    console.log(
      '[planning-report] Manual trigger | tasks: ' + taskCount +
      ' | NCRs: ' + ncrCount + ' | RNCRs: ' + rncrCount + ' | Inspections: ' + recInspCount +
      (overrideTo ? ' | email override: ' + overrideTo : ''),
    );

    if (overrideTo) {
      const subject = 'ShopTrack QA Approval Record \u2014 ' + dateLabel + ' [' + tenant.name + ']';
      const total = taskCount + ncrCount + rncrCount + recInspCount;

      // ── Branded summary email body ────────────────────────────────────────
      const emailHtml = buildEmailBody({ dateLabel, tenantName: tenant.name, taskCount, ncrCount, rncrCount, total, htmlFilename: filename.replace('.csv', '.html') });

      // ── Formal HTML report attachment ─────────────────────────────────────
      const reportHtml = buildHtmlReport({ dateLabel, tenantName: tenant.name, taskCount, ncrCount, rncrCount, total, taskRows, shopNcrRows, recNcrRows });

      const htmlFilename = filename.replace('.csv', '.html');

      await sendEmail({
        fromName: 'ShopTrack 360',
        to: overrideTo,
        subject,
        html: reportHtml,
        attachments: [
          {
            filename: htmlFilename,
            content: Buffer.from(reportHtml, 'utf-8'),
            contentType: 'application/octet-stream',
          },
        ],
      });

      return res.json({
        ok: true,
        message: 'Report emailed to ' + overrideTo,
        taskCount,
        ncrCount,
        rncrCount,
        total,
        dateLabel,
      });
    }

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="' + filename + '"');
    res.send(csv);
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate QA approval report', message: String(err) });
  }
}
