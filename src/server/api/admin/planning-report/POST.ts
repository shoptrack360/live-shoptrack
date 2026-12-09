import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import {
  qaTaskApprovals,
  ncrWorkflow,
  recNcrForms,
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
    lines.push(headers.map(h => escapeCell(r[h])).join(','));
  }
  return lines.join('\n');
}

export interface PlanningReportResult {
  csv: string;
  filename: string;
  taskCount: number;
  ncrCount: number;
  rncrCount: number;
  dateLabel: string;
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

  const LA_OFFSET_MS = 8 * 60 * 60 * 1000;
  const nowUtc = Date.now();
  const nowLa  = nowUtc - LA_OFFSET_MS;

  let dateLabel: string;
  let windowStart: Date;
  let windowEnd: Date;

  if (targetDate) {
    dateLabel   = targetDate;
    windowStart = new Date(targetDate + 'T00:00:00-08:00');
    windowEnd   = new Date(targetDate + 'T23:59:59.999-08:00');
  } else {
    const yesterdayLa = new Date(nowLa - 24 * 60 * 60 * 1000);
    dateLabel   = yesterdayLa.toISOString().slice(0, 10);
    windowStart = new Date(dateLabel + 'T00:00:00-08:00');
    windowEnd   = new Date(dateLabel + 'T23:59:59.999-08:00');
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
    'Approval Date/Time':   r.approvalDateTime ? new Date(r.approvalDateTime).toISOString() : '',
    'Product Line':         r.productLine ?? '',
    'Model':                r.model ?? '',
    'S/N':                  r.aircraftSN,
    'Task #':               r.taskNumber,
    'WO #':                 '',
    'NCR #':                r.ncrNumber ?? '',
    'RNCR #':               '',
    'Tech Stamp #':         '',
    'Task Completion Date': r.approvalDateTime ? new Date(r.approvalDateTime).toISOString().slice(0, 10) : '',
    'QA Stamp #':           r.qaStamp,
    'QA Inspector':         r.qaName,
    'QA Approval Date':     r.approvalDateTime ? new Date(r.approvalDateTime).toISOString().slice(0, 10) : '',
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
    'Approval Date/Time':   r.step6SignedAt ? new Date(r.step6SignedAt).toISOString() : '',
    'Product Line':         r.productLine ?? '',
    'Model':                r.model ?? '',
    'S/N':                  r.aircraftSN,
    'Task #':               r.taskNumber ?? '',
    'WO #':                 r.workOrder ?? '',
    'NCR #':                r.ncrNumber,
    'RNCR #':               '',
    'Tech Stamp #':         r.techStamp ?? '',
    'Task Completion Date': r.step6SignedAt ? new Date(r.step6SignedAt).toISOString().slice(0, 10) : '',
    'QA Stamp #':           r.qaApprovalStamp ?? '',
    'QA Inspector':         r.step6SignedBy ?? '',
    'QA Approval Date':     r.step6SignedAt ? new Date(r.step6SignedAt).toISOString().slice(0, 10) : '',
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
    'Approval Date/Time':   r.step6SignedAt ? new Date(r.step6SignedAt).toISOString() : '',
    'Product Line':         '',
    'Model':                '',
    'S/N':                  '',
    'Task #':               '',
    'WO #':                 '',
    'NCR #':                '',
    'RNCR #':               r.recNcrNumber,
    'Tech Stamp #':         r.techStamp ?? '',
    'Task Completion Date': r.step6SignedAt ? new Date(r.step6SignedAt).toISOString().slice(0, 10) : '',
    'QA Stamp #':           r.qaApprovalStamp ?? '',
    'QA Inspector':         r.step6SignedBy ?? '',
    'QA Approval Date':     r.step6SignedAt ? new Date(r.step6SignedAt).toISOString().slice(0, 10) : '',
    'Record Type':          'Receiving NCR',
    'Status':               'CLOSED',
  }));

  const allRows  = [...taskCsvRows, ...shopNcrCsvRows, ...recNcrCsvRows];
  const csv      = toCSV(allRows);
  const filename = 'ShopTrack-QA-Approval-Record-' + dateLabel + '.csv';

  return {
    csv,
    filename,
    taskCount:  taskCsvRows.length,
    ncrCount:   shopNcrCsvRows.length,
    rncrCount:  recNcrCsvRows.length,
    dateLabel,
  };
}

// POST /api/admin/planning-report — manual trigger v3 (CSV download or email via ?email=)
export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const targetDate = typeof req.query['date'] === 'string' ? req.query['date'] : undefined;
    const overrideTo  = typeof req.query['email'] === 'string' ? req.query['email'] : undefined;

    const result = await buildPlanningCSV(tenant.id, targetDate);
    const { csv, filename, taskCount, ncrCount, rncrCount, dateLabel } = result;

    console.log(
      '[planning-report] Manual trigger | tasks: ' + taskCount +
      ' | NCRs: ' + ncrCount + ' | RNCRs: ' + rncrCount +
      (overrideTo ? ' | email override: ' + overrideTo : ''),
    );

    if (overrideTo) {
      const subject = 'ShopTrack QA Approval Record ' + String.fromCharCode(8212) + ' ' + dateLabel + ' [' + tenant.name + ']';
      const total = taskCount + ncrCount + rncrCount;
      const bodyLines = [
        '<p><strong>ShopTrack QA Approval Record</strong> ' + String.fromCharCode(8212) + ' ' + dateLabel + '</p>',
        '<table border="1" cellpadding="4" cellspacing="0" style="border-collapse:collapse;font-family:monospace;font-size:12px">',
        '<tr><th>Section</th><th>Count</th></tr>',
        '<tr><td>Task Approvals</td><td>' + String(taskCount) + '</td></tr>',
        '<tr><td>Shop NCRs Closed</td><td>' + String(ncrCount) + '</td></tr>',
        '<tr><td>Receiving NCRs Closed</td><td>' + String(rncrCount) + '</td></tr>',
        '<tr><td><strong>Total Records</strong></td><td><strong>' + String(total) + '</strong></td></tr>',
        '</table>',
        '<p>CSV attachment: ' + filename + '</p>',
      ];
      const html = bodyLines.join('\n');

      await sendEmail({
        to: overrideTo,
        subject,
        html,
        attachments: [
          {
            filename,
            content: Buffer.from(csv, 'utf-8'),
            contentType: 'text/csv',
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
