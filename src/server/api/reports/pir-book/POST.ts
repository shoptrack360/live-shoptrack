/**
 * POST /api/reports/pir-book
 * Tenant-session-gated. Returns the full PIR E-Book data for a given S/N.
 * Body: { sn: string }
 * Response: { aircraft, productionSummary, laborRecords, woLog, ncrLog, qaApprovals, complianceSummary }
 */
import type { Request, Response } from 'express';
import { db } from '../../../db/index.js';
import { sql } from 'drizzle-orm';
import { getTenant } from '../../../middleware/tenant.js';

function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return '—';
  const dt = typeof d === 'string' ? new Date(d) : d;
  if (isNaN(dt.getTime())) return String(d);
  return dt.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

function fmtDateTime(d: Date | string | null | undefined): string {
  if (!d) return '—';
  const dt = typeof d === 'string' ? new Date(d) : d;
  if (isNaN(dt.getTime())) return String(d);
  return dt.toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export default async function handler(req: Request, res: Response) {
  try {
    const tenant = getTenant(res);
    const { sn } = req.body as { sn?: string };
    if (!sn || !sn.trim()) {
      return res.status(400).json({ error: 'Serial number (sn) is required.' });
    }
    const snClean = sn.trim().toUpperCase();
    const tenantId = tenant.id;

    // ── 1. Aircraft Identity ───────────────────────────────────────────────────
    const aircraftRows = await db.execute(sql`
      SELECT serial_number, model, product_line, promise_delivery_date, delivery_date, active, created_at
      FROM aircraft
      WHERE tenant_id = ${tenantId} AND serial_number = ${snClean}
      LIMIT 1
    `);
    const rawAircraft = ((aircraftRows as unknown as { rows?: unknown[] })[0] ?? []) as Array<Record<string, unknown>>;
    if (!rawAircraft.length) {
      return res.status(404).json({ error: `Serial number ${snClean} not found.` });
    }
    const ac = rawAircraft[0];

    // ── 2. Task Timesheets (labor records) ────────────────────────────────────
    const tsRows = await db.execute(sql`
      SELECT name, stamp_number, aircraft_number, task_number, work_order,
             task_rev_level, rework, date_time_in, date_time_out, total_hours, status, qa_status, ncr_number
      FROM task_timesheets
      WHERE tenant_id = ${tenantId}
        AND TRIM(REPLACE(aircraft_number, 'S/N ', '')) = ${snClean}
      ORDER BY date_time_in ASC
    `);
    const laborRows = ((tsRows as unknown as { rows?: unknown[] })[0] ?? []) as Array<Record<string, unknown>>;

    // ── 3. WO Tracker ─────────────────────────────────────────────────────────
    const woRows = await db.execute(sql`
      SELECT name, stamp_number, work_order_number, aircraft_sn, step_number,
             rework, date_time_in, date_time_out, total_hours, status, qa_status
      FROM wo_tracker
      WHERE tenant_id = ${tenantId} AND aircraft_sn = ${snClean}
      ORDER BY date_time_in ASC
    `);
    const woLog = ((woRows as unknown as { rows?: unknown[] })[0] ?? []) as Array<Record<string, unknown>>;

    // ── 4. NCR Workflow (closed only) ─────────────────────────────────────────
    const ncrRows = await db.execute(sql`
      SELECT ncr_number, ncr_origin, task_number, work_order, nc_description, nc_type, severity,
             initiated_by, step1_signed_by, step1_signed_at,
             step2_signed_by, step2_signed_at, disposition, disposition_notes,
             root_cause_category, root_cause_description,
             step3_signed_by, step3_signed_at, corrective_action, responsible_party, due_date,
             step4_signed_by, step4_signed_at, tech_stamp,
             step5_signed_by, step5_signed_at, qa_approval_stamp,
             step6_signed_by, step6_signed_at, ncr_status, current_step, created_at
      FROM ncr_workflow
      WHERE tenant_id = ${tenantId}
        AND aircraft_sn = ${snClean}
        AND step6_signed_at IS NOT NULL
      ORDER BY created_at ASC
    `);
    const ncrLog = ((ncrRows as unknown as { rows?: unknown[] })[0] ?? []) as Array<Record<string, unknown>>;

    // ── 5. QA Task Approvals ──────────────────────────────────────────────────
    const qaRows = await db.execute(sql`
      SELECT name, stamp_number, aircraft_number, task_number, ncr_number, status, date_time
      FROM qa_task_approvals
      WHERE tenant_id = ${tenantId}
        AND TRIM(REPLACE(aircraft_number, 'S/N ', '')) = ${snClean}
      ORDER BY date_time ASC
    `);
    const qaApprovals = ((qaRows as unknown as { rows?: unknown[] })[0] ?? []) as Array<Record<string, unknown>>;

    // ── 6. Production Summary ─────────────────────────────────────────────────
    const totalHours = laborRows.reduce((sum, r) => sum + (parseFloat(String(r.total_hours ?? 0)) || 0), 0);
    const reworkHours = laborRows.filter(r => r.rework).reduce((sum, r) => sum + (parseFloat(String(r.total_hours ?? 0)) || 0), 0);
    const reworkCount = laborRows.filter(r => r.rework).length;
    const completedTasks = laborRows.filter(r => r.status === 'COMPLETE').length;
    const totalEntries = laborRows.length;
    const uniqueTasks = new Set(laborRows.map(r => String(r.task_number))).size;
    const uniqueTechs = new Set(laborRows.map(r => String(r.name))).size;
    const qaApproved = qaApprovals.filter(r => r.status === 'Approved').length;
    const qaRework = qaApprovals.filter(r => r.status === 'Rework').length;
    const firstPassYield = qaApprovals.length > 0 ? Math.round((qaApproved / qaApprovals.length) * 100) : null;
    const openNcrs = ncrLog.filter(r => r.ncr_status !== 'CLOSED').length;

    // ── 7. Format for response ────────────────────────────────────────────────
    const formattedLabor = laborRows.map(r => ({
      name: r.name,
      stampNumber: r.stamp_number,
      taskNumber: r.task_number,
      workOrder: r.work_order ?? '—',
      rework: !!r.rework,
      dateTimeIn: fmtDateTime(r.date_time_in as string),
      dateTimeOut: fmtDateTime(r.date_time_out as string),
      totalHours: r.total_hours ? parseFloat(String(r.total_hours)).toFixed(2) : '—',
      status: r.status,
      qaStatus: r.qa_status,
      ncrNumber: r.ncr_number ?? null,
    }));

    const formattedWo = woLog.map(r => ({
      name: r.name,
      stampNumber: r.stamp_number,
      workOrderNumber: r.work_order_number,
      stepNumber: r.step_number,
      rework: !!r.rework,
      dateTimeIn: fmtDateTime(r.date_time_in as string),
      dateTimeOut: fmtDateTime(r.date_time_out as string),
      totalHours: r.total_hours ? parseFloat(String(r.total_hours)).toFixed(4) : '—',
      status: r.status,
      qaStatus: r.qa_status,
    }));

    const formattedNcr = ncrLog.map(r => ({
      ncrNumber: r.ncr_number,
      ncrOrigin: r.ncr_origin ?? 'aircraft_work',
      taskNumber: r.task_number ?? '—',
      workOrder: r.work_order ?? '—',
      ncDescription: r.nc_description ?? '—',
      ncType: r.nc_type ?? '—',
      severity: r.severity ?? '—',
      initiatedBy: r.initiated_by,
      step1SignedBy: r.step1_signed_by ?? '—',
      step1SignedAt: fmtDateTime(r.step1_signed_at as string),
      step2SignedBy: r.step2_signed_by ?? '—',
      step2SignedAt: fmtDateTime(r.step2_signed_at as string),
      disposition: r.disposition ?? '—',
      dispositionNotes: r.disposition_notes ?? '—',
      rootCauseCategory: r.root_cause_category ?? '—',
      rootCauseDescription: r.root_cause_description ?? '—',
      step3SignedBy: r.step3_signed_by ?? '—',
      step3SignedAt: fmtDateTime(r.step3_signed_at as string),
      correctiveAction: r.corrective_action ?? '—',
      responsibleParty: r.responsible_party ?? '—',
      dueDate: r.due_date ?? '—',
      step4SignedBy: r.step4_signed_by ?? '—',
      step4SignedAt: fmtDateTime(r.step4_signed_at as string),
      techStamp: r.tech_stamp ?? '—',
      step5SignedBy: r.step5_signed_by ?? '—',
      step5SignedAt: fmtDateTime(r.step5_signed_at as string),
      qaApprovalStamp: r.qa_approval_stamp ?? '—',
      step6SignedBy: r.step6_signed_by ?? '—',
      step6SignedAt: fmtDateTime(r.step6_signed_at as string),
      ncrStatus: r.ncr_status,
      createdAt: fmtDate(r.created_at as string),
    }));

    const formattedQa = qaApprovals.map(r => ({
      name: r.name,
      stampNumber: r.stamp_number,
      taskNumber: r.task_number,
      ncrNumber: r.ncr_number ?? null,
      status: r.status,
      dateTime: fmtDateTime(r.date_time as string),
    }));

    return res.json({
      generatedAt: new Date().toISOString(),
      aircraft: {
        serialNumber: ac.serial_number,
        model: ac.model ?? '—',
        productLine: ac.product_line ?? '—',
        promiseDeliveryDate: fmtDate(ac.promise_delivery_date as string),
        deliveryDate: fmtDate(ac.delivery_date as string),
        active: !!ac.active,
        createdAt: fmtDate(ac.created_at as string),
      },
      productionSummary: {
        totalLaborEntries: totalEntries,
        completedEntries: completedTasks,
        uniqueTasks,
        uniqueTechs,
        totalHours: totalHours.toFixed(2),
        reworkHours: reworkHours.toFixed(2),
        reworkCount,
        woEntries: woLog.length,
        ncrCount: ncrLog.length,
        openNcrs,
        qaApprovals: qaApprovals.length,
        qaApproved,
        qaRework,
        firstPassYield,
      },
      laborRecords: formattedLabor,
      woLog: formattedWo,
      ncrLog: formattedNcr,
      qaApprovals: formattedQa,
      complianceSummary: {
        totalHours: totalHours.toFixed(2),
        reworkHours: reworkHours.toFixed(2),
        reworkPct: totalHours > 0 ? ((reworkHours / totalHours) * 100).toFixed(1) : '0.0',
        openNcrs,
        closedNcrs: ncrLog.length,
        firstPassYield: firstPassYield !== null ? `${firstPassYield}%` : 'N/A',
        qaApproved,
        qaRework,
      },
    });
  } catch (err) {
    console.error('[POST /api/reports/pir-book]', err);
    return res.status(500).json({ error: 'Failed to generate PIR E-Book.', detail: String(err) });
  }
}
