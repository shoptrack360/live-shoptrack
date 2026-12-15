/**
 * POST /api/admin/records-request
 * Owner-only. Returns a per-S/N build records .xlsx workbook with 4 sheets:
 *   1. Task Timesheets    — task_timesheets filtered by aircraft_number = "S/N {sn}"
 *   2. WO Tracker         — wo_tracker filtered by aircraft_sn = {sn}
 *   3. QA Task Approvals  — qa_task_approvals filtered by aircraft_number = "S/N {sn}"
 *   4. NCR Workflow       — ncr_workflow filtered by aircraft_sn = {sn}, closed only (step6_signed_at IS NOT NULL)
 *
 * Body: { serialNumber: string }
 * No date range — S/N only. Aircraft is delivered; all records are complete.
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { taskTimesheets, woTracker, qaTaskApprovals, ncrWorkflow } from '../../../db/schema.js';
import { eq, and, isNotNull } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';
import { validatePortalTokenAsync } from '../../../lib/portal-sessions.js';
import ExcelJS from 'exceljs';

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return '';
  const dt = d instanceof Date ? d : new Date(d);
  if (isNaN(dt.getTime())) return String(d);
  return dt.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

function addSheet(wb: ExcelJS.Workbook, name: string, headers: string[], rows: (string | number | null | undefined)[][]): void {
  const ws = wb.addWorksheet(name);
  ws.addRow(headers);
  for (const row of rows) ws.addRow(row);
}

// ── Handler ───────────────────────────────────────────────────────────────────

export default async function handler(req: Request, res: Response): Promise<void> {
  try {
    // Owner-only gate
    const session = await validatePortalTokenAsync(req.headers['x-portal-token']);
    if (!session || session.role.toLowerCase() !== 'owner') {
      res.status(403).json({ error: 'Owner access required.' });
      return;
    }

    const tenant = getTenant(res);
    const { serialNumber } = req.body as { serialNumber?: string };

    if (!serialNumber || !String(serialNumber).trim()) {
      res.status(400).json({ error: 'serialNumber is required.' });
      return;
    }

    const sn = String(serialNumber).trim();
    // task_timesheets and qa_task_approvals store "S/N QF-2001"
    const snPrefixed = `S/N ${sn}`;

    // ── Fetch all 4 tables in parallel ────────────────────────────────────────
    const [taskRows, woRows, qaRows, ncrRows] = await Promise.all([
      // 1. Task Timesheets
      db
        .select()
        .from(taskTimesheets)
        .where(and(eq(taskTimesheets.tenantId, tenant.id), eq(taskTimesheets.aircraftNumber, snPrefixed)))
        .orderBy(taskTimesheets.dateTimeIn),

      // 2. WO Tracker
      db
        .select()
        .from(woTracker)
        .where(and(eq(woTracker.tenantId, tenant.id), eq(woTracker.aircraftSN, sn)))
        .orderBy(woTracker.dateTimeIn),

      // 3. QA Task Approvals
      db
        .select()
        .from(qaTaskApprovals)
        .where(and(eq(qaTaskApprovals.tenantId, tenant.id), eq(qaTaskApprovals.aircraftNumber, snPrefixed)))
        .orderBy(qaTaskApprovals.dateTime),

      // 4. NCR Workflow — closed only (step6_signed_at IS NOT NULL)
      db
        .select()
        .from(ncrWorkflow)
        .where(
          and(
            eq(ncrWorkflow.tenantId, tenant.id),
            eq(ncrWorkflow.aircraftSN, sn),
            isNotNull(ncrWorkflow.step6SignedAt),
          ),
        )
        .orderBy(ncrWorkflow.step6SignedAt),
    ]);

    // ── Build sheets ──────────────────────────────────────────────────────────

    // Sheet 1: Task Timesheets
    const taskHeaders = [
      'Log ID', 'Name', 'Stamp #', 'Aircraft #', 'Task #', 'Work Order',
      'Product Line', 'Rework', 'NCR #', 'Date/Time In', 'Date/Time Out',
      'Total Hours', 'Status', 'QA Status',
    ];
    const taskData = taskRows.map(r => [
      r.logId, r.name, r.stampNumber, r.aircraftNumber, r.taskNumber,
      r.workOrder ?? '', r.productLine ?? '', r.rework ? 'Yes' : 'No',
      r.ncrNumber ?? '', fmtDate(r.dateTimeIn), fmtDate(r.dateTimeOut),
      r.totalHours ?? '', r.status, r.qaStatus,
    ]);

    // Sheet 2: WO Tracker
    const woHeaders = [
      'Log ID', 'Name', 'Stamp #', 'Work Order #', 'Aircraft S/N', 'Step #',
      'Rework', 'Date/Time In', 'Date/Time Out', 'Total Hours', 'Status', 'QA Status',
    ];
    const woData = woRows.map(r => [
      r.logId, r.name, r.stampNumber, r.workOrderNumber, r.aircraftSN ?? '',
      r.stepNumber, r.rework ? 'Yes' : 'No', fmtDate(r.dateTimeIn),
      fmtDate(r.dateTimeOut), r.totalHours ?? '', r.status, r.qaStatus,
    ]);

    // Sheet 3: QA Task Approvals
    const qaHeaders = [
      'Log ID', 'Name', 'Stamp #', 'Aircraft #', 'Task #', 'NCR #', 'Status', 'Date/Time',
    ];
    const qaData = qaRows.map(r => [
      r.logId, r.name, r.stampNumber, r.aircraftNumber, r.taskNumber,
      r.ncrNumber ?? '', r.status, fmtDate(r.dateTime),
    ]);

    // Sheet 4: NCR Workflow
    const ncrHeaders = [
      'NCR #', 'Aircraft S/N', 'Task #', 'Work Order', 'NC Type', 'Severity',
      'Status', 'Initiated By', 'Step 1 Signed By', 'Step 1 Signed At',
      'Step 2 Signed By', 'Step 2 Signed At', 'Step 3 Signed By', 'Step 3 Signed At',
      'Step 4 Signed By', 'Step 4 Signed At', 'Tech Stamp',
      'Step 5 Signed By', 'Step 5 Signed At', 'QA Approval Stamp',
      'Step 6 Signed By', 'Step 6 Signed At', 'Linked RI ID', 'Created At',
    ];
    const ncrData = ncrRows.map(r => [
      r.ncrNumber, r.aircraftSN, r.taskNumber ?? '', r.workOrder ?? '',
      r.ncType ?? '', r.severity ?? '', r.ncrStatus, r.initiatedBy,
      r.step1SignedBy ?? '', fmtDate(r.step1SignedAt),
      r.step2SignedBy ?? '', fmtDate(r.step2SignedAt),
      r.step3SignedBy ?? '', fmtDate(r.step3SignedAt),
      r.step4SignedBy ?? '', fmtDate(r.step4SignedAt),
      r.techStamp ?? '',
      r.step5SignedBy ?? '', fmtDate(r.step5SignedAt),
      r.qaApprovalStamp ?? '',
      r.step6SignedBy ?? '', fmtDate(r.step6SignedAt),
      r.linkedRiId ?? '', fmtDate(r.createdAt),
    ]);

    // ── Assemble workbook ─────────────────────────────────────────────────────
    const wb = new ExcelJS.Workbook();
    addSheet(wb, 'Task Timesheets', taskHeaders, taskData as (string | number | null | undefined)[][]);
    addSheet(wb, 'WO Tracker', woHeaders, woData as (string | number | null | undefined)[][]);
    addSheet(wb, 'QA Task Approvals', qaHeaders, qaData as (string | number | null | undefined)[][]);
    addSheet(wb, 'NCR Workflow', ncrHeaders, ncrData as (string | number | null | undefined)[][]);

    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const filename = `Records-Request-${sn}.xlsx`;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buf);
  } catch (err) {
    console.error('[records-request] error:', err);
    res.status(500).json({ error: 'Failed to generate records request export.' });
  }
}
